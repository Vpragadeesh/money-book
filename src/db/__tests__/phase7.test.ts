import { AccountRepository } from '../AccountRepository';
import { BackupService } from '../BackupService';
import { CategoryRepository } from '../CategoryRepository';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import { SecurityService } from '../SecurityService';
import { seedDefaults } from '../seed';
import type { SqlDatabase } from '../types';
import { handlePcEditHttpRequest } from '../../lib/pcEditServer';
import { sha256Hex } from '../../lib/sha256';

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

describe('Phase 7 Security, Backup/Export & PC Edit', () => {
  it('hashes PINs with SHA-256 and manages app lock + privacy preferences', async () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );

    const db = openTestDb();
    await runMigrations(db);
    const security = new SecurityService(db);

    expect((await security.getState()).hasPin).toBe(false);
    await expect(security.setPin('12')).rejects.toThrow();

    await security.setPin('2580');
    expect((await security.getState()).hasPin).toBe(true);
    expect(await security.verifyPin('2580')).toBe(true);
    expect(await security.verifyPin('9999')).toBe(false);

    await security.setHideBalances(true);
    await security.setPrivacyBlurEnabled(false);
    const state = await security.getState();
    expect(state.hideBalances).toBe(true);
    expect(state.privacyBlurEnabled).toBe(false);

    await security.clearPin();
    expect((await security.getState()).hasPin).toBe(false);
  });

  it('exports CSV and OOXML .xlsx and restores full JSON backups with 100% fidelity', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const categories = new CategoryRepository(db);
    const ledger = new LedgerRepository(db);
    const backup = new BackupService(db);

    const groups = await accounts.listGroups();
    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'Main Bank',
      initialBalanceCents: 100_000,
    });
    const food = (await categories.listCategories({ type: 'expense' })).find(
      (c) => c.name === 'Food & Dining',
    )!;
    const coffeeSub = await categories.createCategory({
      parentId: food.id,
      name: 'Coffee',
      type: 'expense',
    });

    await ledger.createTransaction({
      type: 'expense',
      amountCents: 450,
      accountId: bank.id,
      categoryId: coffeeSub.id,
      dateIso: '2026-12-07T09:15:00',
      note: 'Morning, "Brutal" Latte',
      tagNames: ['morning', 'work'],
    });

    const exported = await backup.exportTransactionsForDateRange('2026-12-01', '2026-12-31');
    expect(exported.rows).toHaveLength(1);
    expect(exported.rows[0].category).toBe('Food & Dining');
    expect(exported.rows[0].subcategory).toBe('Coffee');
    expect(exported.csv).toContain('"Morning, ""Brutal"" Latte"');
    expect(exported.csv).toContain('#morning #work');

    // Verify PKZIP local header magic (50 4B 03 04) + OOXML paths
    expect(exported.xlsxBytes[0]).toBe(0x50);
    expect(exported.xlsxBytes[1]).toBe(0x4b);
    expect(exported.xlsxBytes[2]).toBe(0x03);
    expect(exported.xlsxBytes[3]).toBe(0x04);
    const xlsxText = Buffer.from(exported.xlsxBytes).toString('utf8');
    expect(xlsxText).toContain('[Content_Types].xml');
    expect(xlsxText).toContain('xl/worksheets/sheet1.xml');
    expect(xlsxText).toContain('Food &amp; Dining');

    // Export full backup JSON
    expect((await backup.getBackupReminderStatus()).isDue).toBe(true);
    const jsonBackup = await backup.exportFullBackupJson();
    expect((await backup.getBackupReminderStatus()).isDue).toBe(false);

    // Tampered checksum is rejected safely without mutating DB
    const tampered = jsonBackup.replace('"Main Bank"', '"Hacked Bank"');
    await expect(backup.restoreFullBackupJson(tampered)).rejects.toThrow(/checksum/i);
    expect((await accounts.getAccountById(bank.id))?.name).toBe('Main Bank');

    // Restore into a fresh empty database
    const db2 = openTestDb();
    await runMigrations(db2);
    const backup2 = new BackupService(db2);
    const restored = await backup2.restoreFullBackupJson(jsonBackup);
    expect(restored.accountsRestored).toBe(1);
    expect(restored.transactionsRestored).toBe(1);

    const accounts2 = new AccountRepository(db2);
    expect((await accounts2.getAccountById(bank.id))?.currentBalanceCents).toBe(99_550);
    expect(await accounts2.getNetWorthSummary()).toEqual({
      assetsCents: 99_550,
      liabilitiesCents: 0,
      netWorthCents: 99_550,
    });
  });

  it('handles PC Edit HTTP endpoints for GET, POST, PUT, DELETE', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const groups = await accounts.listGroups();
    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'Checking',
      initialBalanceCents: 10_000,
    });

    const htmlRes = await handlePcEditHttpRequest(db, 'GET', '/');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.body).toContain('MONEYBOOK · PC EDIT');

    const postRes = await handlePcEditHttpRequest(
      db,
      'POST',
      '/api/transactions',
      JSON.stringify({
        type: 'expense',
        amountCents: 2_500,
        accountId: bank.id,
        dateIso: '2026-12-07T10:00:00',
        note: 'PC Entry',
      }),
    );
    expect(postRes.status).toBe(201);
    const created = JSON.parse(postRes.body) as { id: number };
    expect((await accounts.getAccountById(bank.id))?.currentBalanceCents).toBe(7_500);

    const putRes = await handlePcEditHttpRequest(
      db,
      'PUT',
      `/api/transactions/${created.id}`,
      JSON.stringify({ note: 'Edited from PC' }),
    );
    expect(putRes.status).toBe(200);

    const snapRes = await handlePcEditHttpRequest(db, 'GET', '/api/snapshot');
    const snap = JSON.parse(snapRes.body) as { transactions: { note: string }[] };
    expect(snap.transactions[0].note).toBe('Edited from PC');

    const delRes = await handlePcEditHttpRequest(db, 'DELETE', `/api/transactions/${created.id}`);
    expect(delRes.status).toBe(200);
    expect((await accounts.getAccountById(bank.id))?.currentBalanceCents).toBe(10_000);
  });
});
