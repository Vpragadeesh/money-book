import { AccountRepository } from '../AccountRepository';
import { CategoryRepository } from '../CategoryRepository';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import { seedDefaults } from '../seed';
import { SettingsRepository } from '../SettingsRepository';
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

describe('CategoryRepository, SettingsRepository & Phase 3 Ledger queries', () => {
  it('supports category CRUD, subcategories, and reordering', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const categories = new CategoryRepository(db);
    const expenseCats = await categories.listCategories({ type: 'expense' });
    expect(expenseCats.length).toBeGreaterThanOrEqual(9);

    const parent = await categories.createCategory({
      name: 'Subscriptions',
      type: 'expense',
      icon: 'star',
      color: '#FFD100',
    });
    const child = await categories.createCategory({
      parentId: parent.id,
      name: 'Cloud Storage',
      type: 'expense',
      icon: 'bolt',
      color: '#38DBFF',
    });
    expect(child.parentId).toBe(parent.id);

    const topLevelOnly = await categories.listCategories({
      type: 'expense',
      includeSubcategories: false,
    });
    expect(topLevelOnly.some((c) => c.id === child.id)).toBe(false);

    // Reorder: move Subscriptions to first
    const ids = (await categories.listCategories({ type: 'expense' })).map((c) => c.id);
    const reordered = [parent.id, ...ids.filter((id) => id !== parent.id)];
    await categories.reorderCategories(reordered);
    const afterReorder = await categories.listCategories({ type: 'expense' });
    expect(afterReorder[0].id).toBe(parent.id);

    const updated = await categories.updateCategory(child.id, { name: 'Backups' });
    expect(updated.name).toBe('Backups');

    await categories.deleteCategory(child.id);
    expect(await categories.getCategoryById(child.id)).toBeNull();
  });

  it('persists settings for monthStartDay and subcategoriesEnabled', async () => {
    const db = openTestDb();
    await runMigrations(db);
    const settings = new SettingsRepository(db);

    expect(await settings.getMonthStartDay()).toBe(1);
    expect(await settings.getSubcategoriesEnabled()).toBe(false);

    await settings.setMonthStartDay(25);
    await settings.setSubcategoriesEnabled(true);

    expect(await settings.getMonthStartDay()).toBe(25);
    expect(await settings.getSubcategoriesEnabled()).toBe(true);
  });

  it('computes period summary, daily totals, monthly totals, and duplicates transactions', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const ledger = new LedgerRepository(db);
    const categories = new CategoryRepository(db);
    const groups = await accounts.listGroups();

    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'Bank',
      initialBalanceCents: 100_000,
    });
    const cash = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Cash')!.id,
      name: 'Cash',
      initialBalanceCents: 0,
    });
    const foodCat = (await categories.listCategories({ type: 'expense' }))[0];

    const e1 = await ledger.createTransaction({
      type: 'expense',
      amountCents: 2_500,
      accountId: bank.id,
      categoryId: foodCat.id,
      dateIso: '2026-12-07T13:00:00',
      note: 'Lunch',
    });
    await ledger.createTransaction({
      type: 'income',
      amountCents: 50_000,
      accountId: bank.id,
      dateIso: '2026-12-07T09:00:00',
      note: 'Bonus',
    });
    // Transfer should not inflate period income/expense totals
    await ledger.createTransaction({
      type: 'transfer',
      amountCents: 10_000,
      accountId: bank.id,
      toAccountId: cash.id,
      dateIso: '2026-12-08T10:00:00',
    });

    // Duplicate lunch on Dec 07
    const dup = await ledger.duplicateTransaction(e1.id);
    expect(dup.id).not.toBe(e1.id);
    expect(dup.amountCents).toBe(2_500);
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(
      100_000 - 2_500 + 50_000 - 10_000 - 2_500,
    );

    const summary = await ledger.getPeriodSummary('2026-12-01', '2027-01-01');
    expect(summary).toEqual({
      incomeCents: 50_000,
      expenseCents: 5_000,
      netCents: 45_000,
    });

    const daily = await ledger.getDailyTotalsInRange('2026-12-01', '2027-01-01');
    expect(daily).toEqual([
      { dateKey: '2026-12-08', incomeCents: 0, expenseCents: 0, transactionCount: 1 },
      { dateKey: '2026-12-07', incomeCents: 50_000, expenseCents: 5_000, transactionCount: 3 },
    ]);

    const yearly = await ledger.getMonthlyTotalsForYear(2026, 1);
    expect(yearly).toHaveLength(12);
    expect(yearly[11]).toEqual({
      monthKey: '2026-12',
      incomeCents: 50_000,
      expenseCents: 5_000,
      netCents: 45_000,
      transactionCount: 4,
    });
  });
});
