import { AccountRepository } from '../AccountRepository';
import { BudgetRepository, classifyBudgetThreshold } from '../BudgetRepository';
import { CategoryRepository } from '../CategoryRepository';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import { SearchRepository } from '../SearchRepository';
import { seedDefaults } from '../seed';
import { TagRepository } from '../TagRepository';
import type { SqlDatabase } from '../types';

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

describe('BudgetRepository, TagRepository & SearchRepository (Phase 5)', () => {
  it('classifies budget thresholds cleanly and enforces single overall budget row', async () => {
    expect(classifyBudgetThreshold(7_999, 10_000)).toEqual({
      percentUsed: 79,
      threshold: 'ok',
    });
    expect(classifyBudgetThreshold(8_000, 10_000)).toEqual({
      percentUsed: 80,
      threshold: 'warning',
    });
    expect(classifyBudgetThreshold(9_999, 10_000)).toEqual({
      percentUsed: 99,
      threshold: 'warning',
    });
    expect(classifyBudgetThreshold(10_000, 10_000)).toEqual({
      percentUsed: 100,
      threshold: 'over',
    });

    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const categories = new CategoryRepository(db);
    const ledger = new LedgerRepository(db);
    const budgets = new BudgetRepository(db);

    const groups = await accounts.listGroups();
    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'Bank',
      initialBalanceCents: 100_000,
    });
    const food = (await categories.listCategories({ type: 'expense' })).find(
      (c) => c.name === 'Food & Dining',
    )!;

    // Upserting overall budget twice must update the single NULL row, not duplicate
    await budgets.upsertBudget({ categoryId: null, monthKey: '2026-12', limitCents: 50_000 });
    await budgets.upsertBudget({ categoryId: null, monthKey: '2026-12', limitCents: 60_000 });
    await budgets.upsertBudget({ categoryId: food.id, monthKey: '2026-12', limitCents: 10_000 });

    // Log 8,500 on Food -> crosses 80% warning on Food
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 8_500,
      accountId: bank.id,
      categoryId: food.id,
      dateIso: '2026-12-07T12:00:00',
    });

    const alerts80 = await budgets.evaluateExpenseCrossedAlerts({
      categoryId: food.id,
      amountCents: 8_500,
      dateIso: '2026-12-07T12:00:00',
    });
    expect(alerts80).toEqual([
      {
        categoryId: food.id,
        categoryName: 'Food & Dining',
        threshold: 'warning',
        percentUsed: 85,
      },
    ]);

    // Log another 2,000 -> crosses 100% over-budget
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 2_000,
      accountId: bank.id,
      categoryId: food.id,
      dateIso: '2026-12-08T12:00:00',
    });

    const alerts100 = await budgets.evaluateExpenseCrossedAlerts({
      categoryId: food.id,
      amountCents: 2_000,
      dateIso: '2026-12-08T12:00:00',
    });
    expect(alerts100[0].threshold).toBe('over');
    expect(alerts100[0].percentUsed).toBe(105);

    const overview = await budgets.getMonthlyBudgetsProgress('2026-12', {
      todayKey: '2026-12-12', // 20 days left in 31-day December (Dec 12..31)
    });
    expect(overview.remainingDays).toBe(20);
    expect(overview.overall?.limitCents).toBe(60_000);
    expect(overview.overall?.spentCents).toBe(10_500);
    expect(overview.overall?.remainingCents).toBe(49_500);
    expect(overview.overall?.recommendedDailyCents).toBe(2_475);
    expect(overview.categories).toHaveLength(1);
    expect(overview.categories[0].threshold).toBe('over');

    // Copy budgets forward to January 2027
    const copied = await budgets.copyFromPreviousMonth('2027-01');
    expect(copied.copiedCount).toBe(2);
    const janOverview = await budgets.getMonthlyBudgetsProgress('2027-01');
    expect(janOverview.overall?.limitCents).toBe(60_000);
    expect(janOverview.categories[0].limitCents).toBe(10_000);
  });

  it('supports multi-tag CRUD, deduplication, quick-filter queries, and multi-filter global search', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const categories = new CategoryRepository(db);
    const ledger = new LedgerRepository(db);
    const tags = new TagRepository(db);
    const search = new SearchRepository(db);

    const groups = await accounts.listGroups();
    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'HDFC Checking',
      initialBalanceCents: 100_000,
    });
    const cash = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Cash')!.id,
      name: 'Wallet',
      initialBalanceCents: 10_000,
    });

    const expCats = await categories.listCategories({ type: 'expense' });
    const incCats = await categories.listCategories({ type: 'income' });
    const food = expCats.find((c) => c.name === 'Food & Dining')!;
    const transport = expCats.find((c) => c.name === 'Transport')!;
    const salary = incCats.find((c) => c.name === 'Salary')!;

    const tx1 = await ledger.createTransaction({
      type: 'expense',
      amountCents: 4_500,
      accountId: bank.id,
      categoryId: food.id,
      dateIso: '2026-12-02T12:00:00',
      note: 'Client dinner',
      memo: 'Receipt #42',
      tagNames: ['#Work', 'trip', 'work'], // duplicate case-insensitive ignored
    });

    await ledger.createTransaction({
      type: 'expense',
      amountCents: 1_500,
      accountId: cash.id,
      categoryId: transport.id,
      dateIso: '2026-12-03T09:00:00',
      note: 'Airport cab',
      tagNames: ['trip', 'reimbursable'],
    });

    await ledger.createTransaction({
      type: 'income',
      amountCents: 50_000,
      accountId: bank.id,
      categoryId: salary.id,
      dateIso: '2026-12-01T08:00:00',
      note: 'December payroll',
      tagNames: ['work'],
    });

    const allTags = await tags.listTags();
    expect(allTags.map((t) => t.name).sort()).toEqual(['reimbursable', 'trip', 'Work'].sort());

    const tripTag = allTags.find((t) => t.name.toLowerCase() === 'trip')!;
    const workTag = allTags.find((t) => t.name.toLowerCase() === 'work')!;

    // Tag quick-filter on LedgerRepository
    const tripList = await ledger.listTransactionsInRange('2026-12-01', '2027-01-01', {
      tagId: tripTag.id,
    });
    expect(tripList).toHaveLength(2);
    expect(tripList[0].tags?.map((t) => t.name)).toEqual(
      expect.arrayContaining(['reimbursable', 'trip']),
    );
    expect(
      await ledger.getPeriodSummary('2026-12-01', '2027-01-01', { tagId: tripTag.id }),
    ).toEqual({
      incomeCents: 0,
      expenseCents: 6_000,
      netCents: -6_000,
    });

    // Duplicate preserves tags
    const dup = await ledger.duplicateTransaction(tx1.id);
    expect((await tags.getTransactionTags(dup.id)).map((t) => t.name).sort()).toEqual([
      'Work',
      'trip',
    ]);

    // Update removes tag
    await ledger.updateTransaction(dup.id, { tagNames: ['trip'] });
    expect((await tags.getTransactionTags(dup.id)).map((t) => t.name)).toEqual(['trip']);

    // Search by `#tag` query
    const byTagText = await search.searchTransactions({ query: '#reimbursable' });
    expect(byTagText.count).toBe(1);
    expect(byTagText.transactions[0].note).toBe('Airport cab');

    // Search by account name + combined filters
    const combined = await search.searchTransactions({
      query: 'HDFC',
      types: ['expense', 'income'],
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      minAmountCents: 4_000,
      maxAmountCents: 60_000,
      accountIds: [bank.id],
      tagIds: [workTag.id],
    });
    expect(combined.count).toBe(2);
    expect(combined.incomeCents).toBe(50_000);
    expect(combined.expenseCents).toBe(4_500);
    expect(combined.netCents).toBe(45_500);
  });
});
