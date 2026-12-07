import { AccountRepository } from '../AccountRepository';
import { AnalyticsRepository } from '../AnalyticsRepository';
import { BookmarkRepository } from '../BookmarkRepository';
import { CategoryRepository } from '../CategoryRepository';
import { CurrencyService } from '../CurrencyService';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import {
  computeNextRunDate,
  RecurrenceService,
  splitInstallmentAmount,
} from '../RecurrenceService';
import { seedDefaults } from '../seed';
import type { SqlDatabase } from '../types';
import { computeCreditCardCycleDates } from '../../lib/creditCard';
import { convertCents } from '../../lib/currency';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

function openTestDb(): SqlDatabase {
  const raw = new DatabaseSync(':memory:');
  return {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: unknown[] = []) {
      const result = raw.prepare(sql).run(...(params as never[]));
      return {
        lastInsertRowid: result.lastInsertRowid,
        changes: Number(result.changes),
      };
    },
    async getFirstAsync<T>(sql: string, params: unknown[] = []) {
      return (raw.prepare(sql).get(...(params as never[])) as T | undefined) ?? null;
    },
    async getAllAsync<T>(sql: string, params: unknown[] = []) {
      return raw.prepare(sql).all(...(params as never[])) as T[];
    },
  };
}

describe('Phase 6 Power-User Workflows', () => {
  it('separates Credit Card Payable vs Outstanding balances and handles Pay Bill settlement', async () => {
    expect(computeCreditCardCycleDates(15, 5, '2026-12-07')).toEqual({
      lastClosingDate: '2026-11-15',
      nextClosingDate: '2026-12-15',
      paymentDueDate: '2026-12-05',
    });
    expect(computeCreditCardCycleDates(15, 5, '2026-12-20')).toEqual({
      lastClosingDate: '2026-12-15',
      nextClosingDate: '2027-01-15',
      paymentDueDate: '2027-01-05',
    });

    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const ledger = new LedgerRepository(db);
    const groups = await accounts.listGroups();

    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'Salary Bank',
      initialBalanceCents: 100_000,
    });
    const card = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Credit Cards')!.id,
      name: 'Platinum Card',
      initialBalanceCents: 0,
      creditLimitCents: 50_000,
      statementDay: 15,
      paymentDay: 5,
      linkedAccountId: bank.id,
    });

    // Charge before Nov 15 closing -> goes into Payable (current bill)
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 10_000,
      accountId: card.id,
      dateIso: '2026-11-10T14:00:00',
      note: 'Closed cycle expense',
    });
    // Charge after Nov 15 closing -> goes into Outstanding (unbilled)
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 4_000,
      accountId: card.id,
      dateIso: '2026-11-20T18:00:00',
      note: 'Unbilled expense',
    });

    const beforePay = (await accounts.getCreditCardSummary(card.id, '2026-12-01'))!;
    expect(beforePay.totalOwedCents).toBe(14_000);
    expect(beforePay.payableCents).toBe(10_000);
    expect(beforePay.unbilledCents).toBe(4_000);
    expect(beforePay.availableCreditCents).toBe(36_000);

    // 1-tap Pay Bill transfer from linked bank for exact payable (10,000)
    await ledger.createTransaction({
      type: 'transfer',
      amountCents: beforePay.payableCents,
      accountId: beforePay.linkedAccountId!,
      toAccountId: card.id,
      dateIso: '2026-12-02T10:00:00',
      note: 'Card bill payment',
    });

    const afterPay = (await accounts.getCreditCardSummary(card.id, '2026-12-03'))!;
    expect(afterPay.payableCents).toBe(0);
    expect(afterPay.unbilledCents).toBe(4_000);
    expect(afterPay.totalOwedCents).toBe(4_000);
    expect(afterPay.availableCreditCents).toBe(46_000);
  });

  it('processes recurring schedules and EMI installments idempotently with [k/N] prefixes', async () => {
    expect(computeNextRunDate('2026-01-31', 'end_of_month')).toBe('2026-02-28');
    expect(computeNextRunDate('2026-02-28', 'end_of_month')).toBe('2026-03-31');
    expect(computeNextRunDate('2026-12-07', 'weekly')).toBe('2026-12-14');
    expect(splitInstallmentAmount(10_000, 3)).toEqual([3_334, 3_333, 3_333]);

    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const categories = new CategoryRepository(db);
    const recurrence = new RecurrenceService(db);
    const groups = await accounts.listGroups();

    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'Bank',
      initialBalanceCents: 50_000,
    });
    const shopping = (await categories.listCategories({ type: 'expense' })).find(
      (c) => c.name === 'Shopping',
    )!;

    await recurrence.createInstallmentPlan({
      template: {
        type: 'expense',
        accountId: bank.id,
        categoryId: shopping.id,
        note: 'Phone EMI',
      },
      totalAmountCents: 10_000,
      months: 3,
      firstDueDate: '2026-10-15',
    });

    // As of Dec 20, all 3 monthly installments (Oct 15, Nov 15, Dec 15) are due
    const firstRun = await recurrence.processDueRecurrences('2026-12-20');
    expect(firstRun.postedTransactions).toHaveLength(3);
    expect(firstRun.postedTransactions.map((t) => t.note)).toEqual([
      '[1/3] Phone EMI',
      '[2/3] Phone EMI',
      '[3/3] Phone EMI',
    ]);
    expect(firstRun.postedTransactions.map((t) => t.amountCents)).toEqual([
      3_334, 3_333, 3_333,
    ]);
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(40_000);

    // Re-running on same or later date posts 0 duplicates
    const secondRun = await recurrence.processDueRecurrences('2027-06-01');
    expect(secondRun.postedTransactions).toHaveLength(0);
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(40_000);
  });

  it('supports 1-tap Bookmarks and multi-currency conversion across Net Worth and Analytics', async () => {
    expect(convertCents(1_000, 'USD', 'INR', { USD: 84, INR: 1 })).toBe(84_000);

    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const categories = new CategoryRepository(db);
    const bookmarks = new BookmarkRepository(db);
    const currency = new CurrencyService(db);
    const analytics = new AnalyticsRepository(db);
    const groups = await accounts.listGroups();

    await currency.setBaseCurrency('INR');
    await currency.setExchangeRate('USD', 80);

    const inrBank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'INR Bank',
      currency: 'INR',
      initialBalanceCents: 10_000, // 100.00 INR
    });
    const usdBank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Savings')!.id,
      name: 'USD Savings',
      currency: 'USD',
      initialBalanceCents: 1_000, // 10.00 USD = 800.00 INR
    });

    expect(await accounts.getNetWorthSummary()).toEqual({
      assetsCents: 90_000,
      liabilitiesCents: 0,
      netWorthCents: 90_000,
    });

    const food = (await categories.listCategories({ type: 'expense' })).find(
      (c) => c.name === 'Food & Dining',
    )!;
    const bm = await bookmarks.createBookmark({
      label: 'US Coffee',
      template: {
        type: 'expense',
        amountCents: 500, // 5.00 USD = 400.00 INR
        accountId: usdBank.id,
        categoryId: food.id,
        note: 'Espresso',
      },
    });
    expect(await bookmarks.listBookmarks()).toHaveLength(1);

    await bookmarks.quickLogBookmark(bm.id, { dateIso: '2026-12-07T08:00:00' });
    expect((await accounts.getAccountById(usdBank.id))!.currentBalanceCents).toBe(500);
    expect((await accounts.getAccountById(inrBank.id))!.currentBalanceCents).toBe(10_000);

    // Analytics converts 5.00 USD -> 400.00 INR (40,000 cents)
    const breakdown = await analytics.getCategoryBreakdown(
      '2026-12-01',
      '2027-01-01',
      'expense',
    );
    expect(breakdown.totalCents).toBe(40_000);
    expect(breakdown.items[0].categoryName).toBe('Food & Dining');
  });
});
