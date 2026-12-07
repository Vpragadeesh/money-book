import { applyCarryOverToSummary } from '../../lib/periods';
import { AccountRepository } from '../AccountRepository';
import { BackupService } from '../BackupService';
import { CategoryRepository } from '../CategoryRepository';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import { NoteRepository } from '../NoteRepository';
import { seedDefaults } from '../seed';
import { SettingsRepository } from '../SettingsRepository';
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

describe('Money Manager pages & Configuration', () => {
  it('supports NoteRepository CRUD, pinning, range queries, and JSON backup round-trip', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const noteRepo = new NoteRepository(db);
    const n1 = await noteRepo.createNote({
      title: 'Electricity Bill',
      body: 'Due before Dec 10',
      dateIso: '2026-12-05',
      isPinned: false,
    });
    const n2 = await noteRepo.createNote({
      title: 'Annual Goal',
      body: 'Keep emergency fund intact',
      dateIso: '2026-11-15',
      isPinned: true,
    });

    const decNotes = await noteRepo.listNotes({
      startIso: '2026-12-01',
      endIsoExclusive: '2027-01-01',
    });
    expect(decNotes.map((n) => n.id)).toEqual([n1.id]);

    const updated = await noteRepo.updateNote(n1.id, { isPinned: true, body: 'Paid online' });
    expect(updated.isPinned).toBe(true);
    expect(updated.body).toBe('Paid online');

    // Full backup export/restore preserves notes cleanly
    const backup = new BackupService(db);
    const json = await backup.exportFullBackupJson();
    await noteRepo.deleteNote(n1.id);
    await noteRepo.deleteNote(n2.id);
    expect(await noteRepo.listNotes()).toHaveLength(0);

    await backup.restoreFullBackupJson(json);
    const restored = await noteRepo.listNotes();
    expect(restored).toHaveLength(2);
    expect(restored.some((n) => n.body === 'Paid online' && n.isPinned)).toBe(true);
  });

  it('manages tags with usage counts, rename uniqueness, and cleanup', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accountRepo = new AccountRepository(db);
    const categoryRepo = new CategoryRepository(db);
    const ledgerRepo = new LedgerRepository(db);
    const tagRepo = new TagRepository(db);

    const groups = await accountRepo.listGroups();
    const cash = await accountRepo.createAccount({ groupId: groups[0].id, name: 'Wallet' });
    const cats = await categoryRepo.listCategories({ type: 'expense' });

    await ledgerRepo.createTransaction({
      type: 'expense',
      amountCents: 2500,
      accountId: cash.id,
      categoryId: cats[0].id,
      dateIso: '2026-12-05T10:00:00',
      tagNames: ['travel', '#coffee'],
    });

    const created = await tagRepo.createTag('#gifts', '#FF784F');
    expect(created.name).toBe('gifts');
    await expect(tagRepo.createTag('Gifts')).rejects.toThrow();

    const withCounts = await tagRepo.listTagsWithCounts();
    const travel = withCounts.find((t) => t.name === 'travel');
    const gifts = withCounts.find((t) => t.name === 'gifts');
    expect(travel?.transactionCount).toBe(1);
    expect(gifts?.transactionCount).toBe(0);

    const renamed = await tagRepo.updateTag(created.id, { name: 'holiday', color: '#4ADE80' });
    expect(renamed.name).toBe('holiday');
    await tagRepo.deleteTag(renamed.id);
    expect((await tagRepo.listTagsWithCounts()).some((t) => t.id === renamed.id)).toBe(false);
  });

  it('persists Configuration settings and computes Carry-over & Total tab breakdown', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const settings = new SettingsRepository(db);
    expect(await settings.getStartScreen()).toBe('accounts');
    expect(await settings.getWeeklyStartDay()).toBe(0);
    expect(await settings.getCarryOverEnabled()).toBe(true);

    await settings.setStartScreen('total');
    await settings.setWeeklyStartDay(1);
    await settings.setCarryOverEnabled(true);
    await settings.setSubcategoriesEnabled(true);

    expect(await settings.getStartScreen()).toBe('total');
    expect(await settings.getWeeklyStartDay()).toBe(1);
    expect(await settings.getCarryOverEnabled()).toBe(true);
    expect(await settings.getSubcategoriesEnabled()).toBe(true);

    const accountRepo = new AccountRepository(db);
    const categoryRepo = new CategoryRepository(db);
    const ledgerRepo = new LedgerRepository(db);

    const groups = await accountRepo.listGroups();
    const cashGroup = groups.find((g) => g.name === 'Cash') ?? groups[0];
    const bankGroup = groups.find((g) => g.name === 'Bank Accounts') ?? groups[0];

    const wallet = await accountRepo.createAccount({ groupId: cashGroup.id, name: 'Wallet' });
    const bank = await accountRepo.createAccount({ groupId: bankGroup.id, name: 'HDFC' });
    const expCat = (await categoryRepo.listCategories({ type: 'expense' }))[0];
    const incCat = (await categoryRepo.listCategories({ type: 'income' }))[0];

    // November: +500.00 income, -200.00 expense => +300.00 carry-over into December
    await ledgerRepo.createTransaction({
      type: 'income',
      amountCents: 50000,
      accountId: bank.id,
      categoryId: incCat.id,
      dateIso: '2026-11-10T09:00:00',
    });
    await ledgerRepo.createTransaction({
      type: 'expense',
      amountCents: 20000,
      accountId: wallet.id,
      categoryId: expCat.id,
      dateIso: '2026-11-12T12:00:00',
    });

    // December: -100.00 expense (50% of November's 200.00) and 50.00 transfer
    await ledgerRepo.createTransaction({
      type: 'expense',
      amountCents: 10000,
      accountId: wallet.id,
      categoryId: expCat.id,
      dateIso: '2026-12-03T15:00:00',
    });
    await ledgerRepo.createTransaction({
      type: 'transfer',
      amountCents: 5000,
      accountId: bank.id,
      toAccountId: wallet.id,
      dateIso: '2026-12-04T15:00:00',
    });

    const carryOver = await ledgerRepo.getCarryOverNetBefore('2026-12-01');
    expect(carryOver).toBe(30000);

    const decSummary = await ledgerRepo.getPeriodSummary('2026-12-01', '2027-01-01');
    expect(applyCarryOverToSummary(decSummary, carryOver, false)).toEqual(decSummary);
    expect(applyCarryOverToSummary(decSummary, carryOver, true)).toEqual({
      incomeCents: 30000,
      expenseCents: 10000,
      netCents: 20000,
    });
    expect(applyCarryOverToSummary(decSummary, -5000, true)).toEqual({
      incomeCents: 0,
      expenseCents: 15000,
      netCents: -15000,
    });

    const totalBreakdown = await ledgerRepo.getTotalTabBreakdown(
      '2026-12-01',
      '2027-01-01',
      '2026-11-01',
      '2026-12-01',
    );
    expect(totalBreakdown.expenseCents).toBe(10000);
    expect(totalBreakdown.prevExpenseCents).toBe(20000);
    expect(totalBreakdown.comparedExpensePct).toBe(50);
    expect(totalBreakdown.transferCents).toBe(5000);
    expect(totalBreakdown.byGroup.find((g) => g.groupId === cashGroup.id)?.expenseCents).toBe(
      10000,
    );
  });
});
