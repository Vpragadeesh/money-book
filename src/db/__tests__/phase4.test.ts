import { AccountRepository } from '../AccountRepository';
import { AnalyticsRepository, allocateShareTenths } from '../AnalyticsRepository';
import { CategoryRepository } from '../CategoryRepository';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import { seedDefaults } from '../seed';
import type { SqlDatabase } from '../types';
import { buildDonutArcs, hitTestDonutArc } from '../../lib/donutGeometry';
import { getCustomDateRange, getWeekRange, getYearRange } from '../../lib/periods';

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

describe('AnalyticsRepository & Donut Geometry (Phase 4)', () => {
  it('allocates exact percentage shares summing to 100.0% and 360deg arcs', () => {
    const shares = allocateShareTenths([100, 100, 100]);
    expect(shares).toEqual([334, 333, 333]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1000);

    const arcs = buildDonutArcs([
      { id: 'a', value: 300, color: '#FF5E5B', label: 'A' },
      { id: 'b', value: 100, color: '#38DBFF', label: 'B' },
    ]);
    expect(arcs).toHaveLength(2);
    expect(arcs[0].startDeg).toBe(0);
    expect(arcs[0].sweepDeg).toBe(270);
    expect(arcs[1].startDeg).toBe(270);
    expect(arcs[1].sweepDeg).toBe(90);

    // Hit test at 3 o'clock (dx = +80, dy = 0 -> 90deg -> slice 0)
    expect(hitTestDonutArc(180, 100, 100, 40, 95, arcs)).toBe(0);
    // Hit test at 10:30 (dx = -60, dy = -60 -> 315deg -> slice 1)
    expect(hitTestDonutArc(40, 40, 100, 40, 95, arcs)).toBe(1);
    // Hit test in center hole -> -1
    expect(hitTestDonutArc(105, 105, 100, 40, 95, arcs)).toBe(-1);
    // Hit test outside ring -> -1
    expect(hitTestDonutArc(200, 200, 100, 40, 95, arcs)).toBe(-1);
  });

  it('computes category breakdown, net cashflow, 6-month trend, and filtered category transactions', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const categories = new CategoryRepository(db);
    const ledger = new LedgerRepository(db);
    const analytics = new AnalyticsRepository(db);

    const groups = await accounts.listGroups();
    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'Bank',
      initialBalanceCents: 200_000,
    });
    const cash = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Cash')!.id,
      name: 'Cash',
      initialBalanceCents: 0,
    });

    const expCats = await categories.listCategories({ type: 'expense' });
    const incCats = await categories.listCategories({ type: 'income' });
    const food = expCats.find((c) => c.name === 'Food & Dining')!;
    const transport = expCats.find((c) => c.name === 'Transport')!;
    const salary = incCats.find((c) => c.name === 'Salary')!;

    await ledger.createTransaction({
      type: 'expense',
      amountCents: 6_000,
      accountId: bank.id,
      categoryId: food.id,
      dateIso: '2026-12-03T12:00:00',
      note: 'Dinner',
    });
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 3_000,
      accountId: bank.id,
      categoryId: transport.id,
      dateIso: '2026-12-04T09:00:00',
      note: 'Train',
    });
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 1_000,
      accountId: bank.id,
      categoryId: null, // Uncategorized
      dateIso: '2026-12-05T15:00:00',
      note: 'Misc',
    });
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 4_000,
      accountId: bank.id,
      categoryId: food.id,
      dateIso: '2026-09-10T10:00:00',
      note: 'September meal',
    });
    await ledger.createTransaction({
      type: 'income',
      amountCents: 50_000,
      accountId: bank.id,
      categoryId: salary.id,
      dateIso: '2026-12-01T08:00:00',
      note: 'Paycheck',
    });
    // Transfer must not skew expense/income category breakdown
    await ledger.createTransaction({
      type: 'transfer',
      amountCents: 10_000,
      accountId: bank.id,
      toAccountId: cash.id,
      dateIso: '2026-12-06T10:00:00',
    });

    const week = getWeekRange('2026-12-05'); // Mon Nov 30 - Sun Dec 06
    expect(week.startDate).toBe('2026-11-30');
    expect(week.endDate).toBe('2026-12-06');

    const breakdown = await analytics.getCategoryBreakdown(
      week.startIso,
      week.endIsoExclusive,
      'expense',
    );
    expect(breakdown.totalCents).toBe(10_000);
    expect(breakdown.items.map((i) => i.categoryName)).toEqual([
      'Food & Dining',
      'Transport',
      'Uncategorized',
    ]);
    expect(breakdown.items.map((i) => i.percentage)).toEqual([60, 30, 10]);
    expect(breakdown.items.reduce((s, i) => s + i.percentage, 0)).toBe(100);

    const cashflow = await analytics.getNetCashflowSummary(
      week.startIso,
      week.endIsoExclusive,
    );
    expect(cashflow).toEqual({
      incomeCents: 50_000,
      expenseCents: 10_000,
      netCents: 40_000,
      incomeCount: 1,
      expenseCount: 3,
    });

    const trend = await analytics.getCategorySixMonthTrend(food.id, 'expense', '2026-12', 1);
    expect(trend).toHaveLength(6);
    expect(trend.map((p) => p.monthKey)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(trend[2].totalCents).toBe(4_000);
    expect(trend[5].totalCents).toBe(6_000);

    const uncatTxs = await analytics.listCategoryTransactions(
      null,
      'expense',
      week.startIso,
      week.endIsoExclusive,
    );
    expect(uncatTxs).toHaveLength(1);
    expect(uncatTxs[0].note).toBe('Misc');

    const year = getYearRange(2026, 1);
    expect(year.startDate).toBe('2026-01-01');
    expect(year.endDate).toBe('2026-12-31');

    const custom = getCustomDateRange('2026-12-10', '2026-12-01');
    expect(custom.startDate).toBe('2026-12-01');
    expect(custom.endDate).toBe('2026-12-10');
  });
});
