import * as fs from 'node:fs';
import * as path from 'node:path';

import { AccountRepository } from '../AccountRepository';
import { BackupService } from '../BackupService';
import { CategoryRepository } from '../CategoryRepository';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import { seedDefaults } from '../seed';
import { SettingsRepository } from '../SettingsRepository';
import type { SqlDatabase } from '../types';
import { parseSpreadsheetDateToIso, parseXlsxWorkbook } from '../../lib/xlsxReader';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

function openTestDb(useExpoCasing = false): SqlDatabase {
  const raw = new DatabaseSync(':memory:');
  return {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: unknown[] = []) {
      const result = raw.prepare(sql).run(...(params as never[]));
      if (useExpoCasing) {
        return {
          lastInsertRowId: Number(result.lastInsertRowid),
          changes: Number(result.changes),
        };
      }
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

describe('Realbyte Money Manager .xlsx Import & Export Round-Trip', () => {
  it('parses and imports all 960 rows from Money Manager_07-12-26.xlsx accurately', async () => {
    const filePath = path.resolve(__dirname, '../../../Money Manager_07-12-26.xlsx');
    const bytes = new Uint8Array(fs.readFileSync(filePath));

    const parsed = parseXlsxWorkbook(bytes);
    expect(parsed.sheetName).toBe('Money Manager');
    expect(parsed.headers).toEqual([
      'Date',
      'Account',
      'Category',
      'Subcategory',
      'Note',
      'INR',
      'Income/Expense',
      'Tag',
      'Description',
      'Amount',
      'Currency',
      'Account',
    ]);
    expect(parsed.rows).toHaveLength(960);
    expect(parseSpreadsheetDateToIso(parsed.rows[0].A)).toBe('2026-12-05T20:56:59');

    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const backup = new BackupService(db);
    const result = await backup.importTransactionsFromXlsx(bytes);
    expect(result.importedCount).toBe(960);
    expect(result.skippedCount).toBe(0);
    expect(result.accountsCreated).toBeGreaterThanOrEqual(1);
    expect(result.categoriesCreated).toBeGreaterThanOrEqual(1);
    expect(result.subcategoriesCreated).toBeGreaterThanOrEqual(1);

    // Subcategories should be enabled automatically when spreadsheet includes Subcategory rows
    const settings = new SettingsRepository(db);
    expect(await settings.getSubcategoriesEnabled()).toBe(true);

    // Check first imported row ("Kal nice 2", 75.0 INR on Food -> Dinner)
    const ledger = new LedgerRepository(db);
    const decRows = await ledger.listTransactionsInRange('2026-12-05', '2026-12-06');
    const dinner = decRows.find((t) => t.note === 'Kal nice 2');
    expect(dinner).toBeDefined();
    expect(dinner?.amountCents).toBe(7_500);
    expect(dinner?.type).toBe('expense');
    expect(dinner?.categoryName).toBe('Dinner');

    // Verify account balance consistency via recalculateAllBalances
    const accounts = new AccountRepository(db);
    const beforeRecalc = (await accounts.listAccounts())[0].currentBalanceCents;
    await ledger.recalculateAllBalances();
    const afterRecalc = (await accounts.listAccounts())[0].currentBalanceCents;
    expect(afterRecalc).toBe(beforeRecalc);
  });

  it('round-trips MoneyBook .xlsx export (including Transfer, Subcategory, Memo, Tags) back via importTransactionsFromXlsx', async () => {
    const db1 = openTestDb();
    await runMigrations(db1);
    await seedDefaults(db1);

    const acc1 = new AccountRepository(db1);
    const cat1 = new CategoryRepository(db1);
    const led1 = new LedgerRepository(db1);
    const backup1 = new BackupService(db1);

    const groups = await acc1.listGroups();
    const bank = await acc1.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'HDFC Bank',
    });
    const cash = await acc1.createAccount({
      groupId: groups.find((g) => g.name === 'Cash')!.id,
      name: 'Cash Wallet',
    });
    const food = (await cat1.listCategories({ type: 'expense' })).find(
      (c) => c.name === 'Food & Dining',
    )!;
    const cafeSub = await cat1.createCategory({
      parentId: food.id,
      name: 'Cafe',
      type: 'expense',
    });

    await led1.createTransaction({
      type: 'expense',
      amountCents: 1_250,
      accountId: bank.id,
      categoryId: cafeSub.id,
      dateIso: '2026-12-06T11:30:00',
      note: 'Filter Coffee',
      memo: 'With snack',
      tagNames: ['morning', 'treat'],
    });
    await led1.createTransaction({
      type: 'transfer',
      amountCents: 5_000,
      accountId: bank.id,
      toAccountId: cash.id,
      dateIso: '2026-12-06T12:00:00',
      note: 'ATM',
    });

    const exported = await backup1.exportTransactionsForDateRange('2026-12-01', '2026-12-31');
    expect(exported.rows).toHaveLength(2);

    // Import exported .xlsx into a fresh DB
    const db2 = openTestDb();
    await runMigrations(db2);
    await seedDefaults(db2);
    const backup2 = new BackupService(db2);
    const imported = await backup2.importTransactionsFromXlsx(exported.xlsxBytes);
    expect(imported.importedCount).toBe(2);

    const led2 = new LedgerRepository(db2);
    const importedRows = await led2.listTransactionsInRange('2026-12-01', '2026-12-31');
    expect(importedRows).toHaveLength(2);
    const coffee = importedRows.find((r) => r.note === 'Filter Coffee');
    expect(coffee?.amountCents).toBe(1_250);
    expect(coffee?.memo).toBe('With snack');
    expect(coffee?.categoryName).toBe('Cafe');
    expect(coffee?.tags?.map((t) => t.name).sort()).toEqual(['morning', 'treat']);

    const atm = importedRows.find((r) => r.note === 'ATM');
    expect(atm?.type).toBe('transfer');
    expect(atm?.accountName).toBe('HDFC Bank');
    expect(atm?.toAccountName).toBe('Cash Wallet');
    expect(atm?.amountCents).toBe(5_000);
  });

  it('imports .xlsx cleanly when SQLite driver returns expo-sqlite lastInsertRowId casing', async () => {
    const samplePath = path.resolve(process.cwd(), 'Money Manager_07-12-26.xlsx');
    const bytes = new Uint8Array(fs.readFileSync(samplePath));

    const db = openTestDb(true);
    await runMigrations(db);
    await seedDefaults(db);

    const backup = new BackupService(db);
    const res = await backup.importTransactionsFromXlsx(bytes);
    expect(res.importedCount).toBeGreaterThan(0);
    expect(res.accountsCreated).toBeGreaterThan(0);
  });
});
