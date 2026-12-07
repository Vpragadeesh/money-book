import { convertCents } from '../lib/currency';
import {
  generateTransactionsCsv,
  generateTransactionsXlsx,
  type ExportTransactionRow,
} from '../lib/exportFormats';
import { parseCents } from '../lib/money';
import { getOptionalExpoModule } from '../lib/optionalNative';
import { shiftDateKey } from '../lib/periods';
import { sha256Hex } from '../lib/sha256';
import { parseSpreadsheetDateToIso, parseXlsxWorkbook } from '../lib/xlsxReader';
import { CurrencyService } from './CurrencyService';
import { LedgerRepository } from './LedgerRepository';
import { LATEST_SCHEMA_VERSION } from './migrations';
import { SettingsRepository } from './SettingsRepository';
import { attachTagsToTransactions } from './transactionQueries';
import { getLastInsertRowId, runInTransaction } from './tx';
import type { CategoryType, SqlDatabase } from './types';

export const BACKUP_FORMAT = 'moneybook-backup-v1';

export const BACKUP_SETTING_KEYS = {
  lastBackupAt: 'backup_last_at',
  weeklyReminderEnabled: 'backup_weekly_reminder_enabled',
} as const;

export interface MoneyBookBackupTables {
  account_groups: Record<string, unknown>[];
  accounts: Record<string, unknown>[];
  categories: Record<string, unknown>[];
  transactions: Record<string, unknown>[];
  tags: Record<string, unknown>[];
  transaction_tags: Record<string, unknown>[];
  budgets: Record<string, unknown>[];
  recurring_rules: Record<string, unknown>[];
  bookmarks: Record<string, unknown>[];
  notes?: Record<string, unknown>[];
  settings: Record<string, unknown>[];
}

export interface MoneyBookBackupPayload {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  checksum: string;
  tables: MoneyBookBackupTables;
}

export interface BackupReminderStatus {
  enabled: boolean;
  lastBackupAt: string | null;
  daysSinceLastBackup: number | null;
  isDue: boolean;
}

const REQUIRED_TABLE_KEYS: (keyof MoneyBookBackupTables)[] = [
  'account_groups',
  'accounts',
  'categories',
  'transactions',
  'tags',
  'transaction_tags',
  'budgets',
  'recurring_rules',
  'bookmarks',
  'settings',
];

export interface XlsxImportResult {
  importedCount: number;
  skippedCount: number;
  accountsCreated: number;
  categoriesCreated: number;
  subcategoriesCreated: number;
}

function assertIntegerField(val: unknown, label: string): number {
  if (typeof val !== 'number' || !Number.isSafeInteger(val)) {
    throw new Error(`Invalid integer for ${label}`);
  }
  return val;
}

function parseSpreadsheetAmountCents(raw: string): number {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned) throw new Error('Empty amount');
  try {
    return parseCents(cleaned);
  } catch {
    const num = Number(cleaned);
    if (!Number.isFinite(num)) {
      throw new Error(`Invalid spreadsheet amount: ${JSON.stringify(raw)}`);
    }
    const cents = Math.round((num + Number.EPSILON) * 100);
    if (!Number.isSafeInteger(cents)) {
      throw new Error(`Spreadsheet amount out of range: ${JSON.stringify(raw)}`);
    }
    return cents;
  }
}

function splitSpreadsheetTags(raw: string): string[] {
  if (!raw.trim()) return [];
  return raw
    .split(/[,\s]+/)
    .map((part) => part.trim().replace(/^#+/, ''))
    .filter(Boolean);
}

export class BackupService {
  private readonly settings: SettingsRepository;

  constructor(private readonly db: SqlDatabase) {
    this.settings = new SettingsRepository(db);
  }

  async exportTransactionsForDateRange(
    startDate: string,
    endDate: string,
  ): Promise<{
    rows: ExportTransactionRow[];
    csv: string;
    xlsxBytes: Uint8Array;
  }> {
    const endExclusive = shiftDateKey(endDate, 1);
    const rawRows = await this.db.getAllAsync<{
      id: number;
      type: 'income' | 'expense' | 'transfer';
      amount_cents: number;
      fee_cents: number;
      account_id: number;
      to_account_id: number | null;
      category_id: number | null;
      date_iso: string;
      note: string | null;
      memo: string | null;
      receipt_path: string | null;
      created_at: string;
      updated_at: string;
      account_name: string;
      account_currency: string;
      to_account_name: string | null;
      category_name: string | null;
      parent_category_name: string | null;
      category_icon: string | null;
      category_color: string | null;
    }>(
      `SELECT
         t.id, t.type, t.amount_cents, t.fee_cents, t.account_id, t.to_account_id,
         t.category_id, t.date_iso, t.note, t.memo, t.receipt_path, t.created_at, t.updated_at,
         a.name AS account_name,
         a.currency AS account_currency,
         ta.name AS to_account_name,
         c.name AS category_name,
         pc.name AS parent_category_name,
         c.icon AS category_icon,
         c.color AS category_color
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN categories pc ON pc.id = c.parent_id
       WHERE t.date_iso >= ? AND t.date_iso < ?
       ORDER BY t.date_iso DESC, t.id DESC;`,
      [startDate, endExclusive],
    );

    const withTags = await attachTagsToTransactions(
      this.db,
      rawRows.map((r) => ({
        id: r.id,
        type: r.type,
        amountCents: r.amount_cents,
        feeCents: r.fee_cents,
        accountId: r.account_id,
        toAccountId: r.to_account_id,
        categoryId: r.category_id,
        dateIso: r.date_iso,
        note: r.note,
        memo: r.memo,
        receiptPath: r.receipt_path,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        accountName: r.account_name,
        toAccountName: r.to_account_name,
        categoryName: r.category_name,
        categoryIcon: r.category_icon,
        categoryColor: r.category_color,
      })),
    );

    const { baseCurrency, rates } = await new CurrencyService(this.db).getConfig();
    const exportRows: ExportTransactionRow[] = rawRows.map((raw, idx) => {
      const tagged = withTags[idx];
      const hasParent = Boolean(raw.parent_category_name);
      return {
        date: raw.date_iso,
        account:
          raw.type === 'transfer' && raw.to_account_name
            ? `${raw.account_name} -> ${raw.to_account_name}`
            : raw.account_name,
        category: hasParent
          ? raw.parent_category_name!
          : (raw.category_name ?? (raw.type === 'transfer' ? 'Transfer' : 'Uncategorized')),
        subcategory: hasParent ? (raw.category_name ?? '') : '',
        note: raw.note ?? '',
        memo: raw.memo ?? '',
        amountCents: raw.amount_cents,
        baseAmountCents: convertCents(
          raw.amount_cents,
          raw.account_currency,
          baseCurrency,
          rates,
        ),
        baseCurrency,
        type: raw.type,
        currency: raw.account_currency,
        tags: (tagged.tags ?? []).map((t) => `#${t.name}`).join(' '),
      };
    });

    return {
      rows: exportRows,
      csv: generateTransactionsCsv(exportRows),
      xlsxBytes: generateTransactionsXlsx(exportRows),
    };
  }

  /**
   * Import transactions from a Realbyte Money Manager `.xlsx` export or a
   * MoneyBook `.xlsx` export inside a single atomic SQLite transaction.
   * Auto-creates missing accounts, categories, subcategories, and `#tags`.
   */
  async importTransactionsFromXlsx(xlsxBytes: Uint8Array): Promise<XlsxImportResult> {
    const workbook = parseXlsxWorkbook(xlsxBytes);
    if (workbook.rows.length === 0) {
      return {
        importedCount: 0,
        skippedCount: 0,
        accountsCreated: 0,
        categoriesCreated: 0,
        subcategoriesCreated: 0,
      };
    }

    // Map canonical header names by position (Money Manager: A=Date, B=Account, C=Category, D=Subcategory, E=Note, G=Income/Expense, H=Tag, I=Description, J=Amount, K=Currency)
    const headerByCol = new Map<string, string>();
    workbook.headers.forEach((h, idx) => {
      let n = idx + 1;
      let col = '';
      while (n > 0) {
        const rem = (n - 1) % 26;
        col = String.fromCharCode(65 + rem) + col;
        n = Math.floor((n - 1) / 26);
      }
      const key = h.trim().toLowerCase();
      if (!headerByCol.has(key)) {
        headerByCol.set(key, col);
      }
    });

    const colDate = headerByCol.get('date') ?? 'A';
    const colAccount = headerByCol.get('account') ?? 'B';
    const colCategory = headerByCol.get('category') ?? 'C';
    const colSubcategory = headerByCol.get('subcategory') ?? 'D';
    const colNote = headerByCol.get('note') ?? 'E';
    const colType = headerByCol.get('income/expense') ?? headerByCol.get('type') ?? 'G';
    const colTag = headerByCol.get('tag') ?? headerByCol.get('tags') ?? 'H';
    const colDescription = headerByCol.get('description') ?? headerByCol.get('memo') ?? 'I';
    const colAmount = headerByCol.get('amount') ?? 'J';
    const colCurrency = headerByCol.get('currency') ?? 'K';

    const ledger = new LedgerRepository(this.db);

    return runInTransaction(this.db, async () => {
      const groups = await this.db.getAllAsync<{ id: number; name: string }>(
        'SELECT id, name FROM account_groups;',
      );
      const bankGroupId =
        groups.find((g) => g.name === 'Bank Accounts')?.id ?? groups[0]?.id ?? 1;
      const cashGroupId = groups.find((g) => g.name === 'Cash')?.id ?? bankGroupId;

      const existingAccounts = await this.db.getAllAsync<{
        id: number;
        name: string;
        currency: string;
      }>('SELECT id, name, currency FROM accounts;');
      const accountMap = new Map<string, number>();
      for (const acc of existingAccounts) {
        accountMap.set(`${acc.name.toLowerCase()}|${acc.currency.toUpperCase()}`, acc.id);
        if (!accountMap.has(acc.name.toLowerCase())) {
          accountMap.set(acc.name.toLowerCase(), acc.id);
        }
      }

      const existingCats = await this.db.getAllAsync<{
        id: number;
        parent_id: number | null;
        name: string;
        type: CategoryType;
      }>('SELECT id, parent_id, name, type FROM categories;');
      const catMap = new Map<string, number>();
      for (const cat of existingCats) {
        catMap.set(`${cat.type}|${cat.parent_id ?? 'root'}|${cat.name.toLowerCase()}`, cat.id);
      }

      const maxSortRow = await this.db.getFirstAsync<{ max_sort: number | null }>(
        'SELECT MAX(sort_order) AS max_sort FROM categories;',
      );
      let nextCatSort = (maxSortRow?.max_sort ?? 0) + 1;

      let accountsCreated = 0;
      let categoriesCreated = 0;
      let subcategoriesCreated = 0;
      let importedCount = 0;
      let skippedCount = 0;
      let sawSubcategory = false;

      const ensureAccount = async (rawName: string, currency: string): Promise<number> => {
        const name = rawName.trim() || 'Accounts';
        const cur = currency.trim().toUpperCase() || 'INR';
        const keyWithCur = `${name.toLowerCase()}|${cur}`;
        const existingId = accountMap.get(keyWithCur) ?? accountMap.get(name.toLowerCase());
        if (existingId !== undefined) return existingId;

        const groupId = /cash|wallet/i.test(name) ? cashGroupId : bankGroupId;
        const inserted = await this.db.runAsync(
          `INSERT INTO accounts (
             group_id, name, currency, initial_balance_cents, current_balance_cents, is_hidden
           ) VALUES (?, ?, ?, 0, 0, 0);`,
          [groupId, name, cur],
        );
        const newId = getLastInsertRowId(inserted);
        accountMap.set(keyWithCur, newId);
        if (!accountMap.has(name.toLowerCase())) {
          accountMap.set(name.toLowerCase(), newId);
        }
        accountsCreated += 1;
        return newId;
      };

      const ensureCategory = async (
        type: CategoryType,
        catNameRaw: string,
        subNameRaw: string,
      ): Promise<number | null> => {
        const catName = catNameRaw.trim();
        const subName = subNameRaw.trim();
        if (!catName) return null;

        const parentKey = `${type}|root|${catName.toLowerCase()}`;
        let parentId = catMap.get(parentKey);
        if (parentId === undefined) {
          const inserted = await this.db.runAsync(
            `INSERT INTO categories (parent_id, name, type, icon, color, sort_order)
             VALUES (NULL, ?, ?, 'other', NULL, ?);`,
            [catName, type, nextCatSort],
          );
          nextCatSort += 1;
          parentId = getLastInsertRowId(inserted);
          catMap.set(parentKey, parentId);
          categoriesCreated += 1;
        }

        if (!subName) return parentId;

        sawSubcategory = true;
        const subKey = `${type}|${parentId}|${subName.toLowerCase()}`;
        let subId = catMap.get(subKey);
        if (subId === undefined) {
          const inserted = await this.db.runAsync(
            `INSERT INTO categories (parent_id, name, type, icon, color, sort_order)
             VALUES (?, ?, ?, 'other', NULL, ?);`,
            [parentId, subName, type, nextCatSort],
          );
          nextCatSort += 1;
          subId = getLastInsertRowId(inserted);
          catMap.set(subKey, subId);
          subcategoriesCreated += 1;
        }
        return subId;
      };

      const seenTransfers = new Set<string>();

      for (const row of workbook.rows) {
        const rawAmount = row[colAmount] ?? '';
        const rawType = (row[colType] ?? '').trim().toLowerCase();
        if (!rawAmount.trim() || !rawType) {
          skippedCount += 1;
          continue;
        }

        const amountCents = Math.abs(parseSpreadsheetAmountCents(rawAmount));
        if (amountCents <= 0) {
          skippedCount += 1;
          continue;
        }

        const dateIso = parseSpreadsheetDateToIso(row[colDate] ?? '');
        const currency = (row[colCurrency] ?? 'INR').trim().toUpperCase() || 'INR';
        const rawAccount = (row[colAccount] ?? 'Accounts').trim() || 'Accounts';
        const rawCat = row[colCategory] ?? '';
        const rawSub = row[colSubcategory] ?? '';
        const note = (row[colNote] ?? '').trim() || null;
        const memo = (row[colDescription] ?? '').trim() || null;
        const tagNames = splitSpreadsheetTags(row[colTag] ?? '');

        if (rawType.startsWith('transfer')) {
          let fromName = rawAccount;
          let toName = rawCat.trim();
          if (rawAccount.includes('->')) {
            const parts = rawAccount.split('->').map((p) => p.trim());
            fromName = parts[0] || 'Accounts';
            toName = parts[1] || toName;
          }

          if (rawType === 'transfer-in') {
            const key = `${dateIso}|${amountCents}|${toName.toLowerCase()}->${fromName.toLowerCase()}`;
            if (seenTransfers.has(key)) {
              skippedCount += 1;
              continue;
            }
          }

          if (!toName || toName.toLowerCase() === fromName.toLowerCase()) {
            skippedCount += 1;
            continue;
          }

          const fromId = await ensureAccount(fromName, currency);
          const toId = await ensureAccount(toName, currency);
          seenTransfers.add(
            `${dateIso}|${amountCents}|${fromName.toLowerCase()}->${toName.toLowerCase()}`,
          );

          await ledger.createTransactionInCurrentTx({
            type: 'transfer',
            amountCents,
            accountId: fromId,
            toAccountId: toId,
            dateIso,
            note,
            memo,
            tagNames,
          });
          importedCount += 1;
          continue;
        }

        const txType: CategoryType = rawType === 'income' ? 'income' : 'expense';
        const accountId = await ensureAccount(rawAccount, currency);
        const categoryId = await ensureCategory(txType, rawCat, rawSub);

        await ledger.createTransactionInCurrentTx({
          type: txType,
          amountCents,
          accountId,
          categoryId,
          dateIso,
          note,
          memo,
          tagNames,
        });
        importedCount += 1;
      }

      if (sawSubcategory) {
        await this.settings.setSubcategoriesEnabled(true);
      }

      return {
        importedCount,
        skippedCount,
        accountsCreated,
        categoriesCreated,
        subcategoriesCreated,
      };
    });
  }

  async exportFullBackupJson(): Promise<string> {
    const [
      account_groups,
      accounts,
      categories,
      transactions,
      tags,
      transaction_tags,
      budgets,
      recurring_rules,
      bookmarks,
      notes,
      settings,
    ] = await Promise.all([
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM account_groups ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM accounts ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM categories ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM transactions ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM tags ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>(
        'SELECT * FROM transaction_tags ORDER BY transaction_id ASC, tag_id ASC;',
      ),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM budgets ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM recurring_rules ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM bookmarks ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM notes ORDER BY id ASC;'),
      this.db.getAllAsync<Record<string, unknown>>('SELECT * FROM settings ORDER BY key ASC;'),
    ]);

    const tables: MoneyBookBackupTables = {
      account_groups,
      accounts,
      categories,
      transactions,
      tags,
      transaction_tags,
      budgets,
      recurring_rules,
      bookmarks,
      notes,
      settings,
    };

    const payload: MoneyBookBackupPayload = {
      format: BACKUP_FORMAT,
      schemaVersion: LATEST_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      checksum: sha256Hex(JSON.stringify(tables)),
      tables,
    };

    await this.settings.set(BACKUP_SETTING_KEYS.lastBackupAt, payload.exportedAt);
    return JSON.stringify(payload, null, 2);
  }

  /**
   * Validate schema version, checksum, and integer-cent invariants, then replace
   * database state inside one atomic SQLite transaction (`ROLLBACK` on any error).
   */
  async restoreFullBackupJson(rawJson: string): Promise<{
    accountsRestored: number;
    transactionsRestored: number;
  }> {
    let parsed: MoneyBookBackupPayload;
    try {
      parsed = JSON.parse(rawJson) as MoneyBookBackupPayload;
    } catch {
      throw new Error('Backup file is not valid JSON');
    }

    if (!parsed || parsed.format !== BACKUP_FORMAT) {
      throw new Error('Unsupported backup format');
    }
    if (
      typeof parsed.schemaVersion !== 'number' ||
      parsed.schemaVersion > LATEST_SCHEMA_VERSION ||
      parsed.schemaVersion < 1
    ) {
      throw new Error(`Incompatible backup schemaVersion: ${String(parsed.schemaVersion)}`);
    }
    if (!parsed.tables || typeof parsed.tables !== 'object') {
      throw new Error('Backup payload missing tables');
    }
    for (const key of REQUIRED_TABLE_KEYS) {
      if (!Array.isArray(parsed.tables[key])) {
        throw new Error(`Backup missing table array: ${key}`);
      }
    }
    if (parsed.checksum && sha256Hex(JSON.stringify(parsed.tables)) !== parsed.checksum) {
      throw new Error('Backup checksum verification failed');
    }

    // Pre-validate integer-cents invariants before mutating anything
    for (const acc of parsed.tables.accounts) {
      assertIntegerField(acc.initial_balance_cents, 'accounts.initial_balance_cents');
      assertIntegerField(acc.current_balance_cents, 'accounts.current_balance_cents');
    }
    for (const tx of parsed.tables.transactions) {
      const amt = assertIntegerField(tx.amount_cents, 'transactions.amount_cents');
      if (amt <= 0) throw new Error('transactions.amount_cents must be > 0');
      const fee = assertIntegerField(tx.fee_cents ?? 0, 'transactions.fee_cents');
      if (fee < 0) throw new Error('transactions.fee_cents must be >= 0');
    }

    const { tables } = parsed;

    return runInTransaction(this.db, async () => {
      // Delete in reverse foreign-key order
      await this.db.execAsync(`
        DELETE FROM transaction_tags;
        DELETE FROM transactions;
        DELETE FROM budgets;
        DELETE FROM recurring_rules;
        DELETE FROM bookmarks;
        DELETE FROM notes;
        DELETE FROM tags;
        DELETE FROM categories;
        DELETE FROM accounts;
        DELETE FROM account_groups;
        DELETE FROM settings;
      `);

      for (const g of tables.account_groups) {
        await this.db.runAsync(
          'INSERT INTO account_groups (id, name, type, sort_order) VALUES (?, ?, ?, ?);',
          [g.id, g.name, g.type, g.sort_order ?? 0],
        );
      }

      // Insert accounts with linked_account_id = NULL first, then patch self-FKs
      for (const a of tables.accounts) {
        await this.db.runAsync(
          `INSERT INTO accounts (
             id, group_id, name, currency, initial_balance_cents, current_balance_cents,
             is_hidden, credit_limit_cents, statement_day, payment_day, linked_account_id
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL);`,
          [
            a.id,
            a.group_id,
            a.name,
            a.currency ?? 'INR',
            a.initial_balance_cents,
            a.current_balance_cents,
            a.is_hidden ?? 0,
            a.credit_limit_cents ?? null,
            a.statement_day ?? null,
            a.payment_day ?? null,
          ],
        );
      }
      for (const a of tables.accounts) {
        if (a.linked_account_id != null) {
          await this.db.runAsync('UPDATE accounts SET linked_account_id = ? WHERE id = ?;', [
            a.linked_account_id,
            a.id,
          ]);
        }
      }

      // Insert categories with parent_id = NULL first, then patch self-FKs
      for (const c of tables.categories) {
        await this.db.runAsync(
          `INSERT INTO categories (id, parent_id, name, type, icon, color, sort_order)
           VALUES (?, NULL, ?, ?, ?, ?, ?);`,
          [c.id, c.name, c.type, c.icon ?? null, c.color ?? null, c.sort_order ?? 0],
        );
      }
      for (const c of tables.categories) {
        if (c.parent_id != null) {
          await this.db.runAsync('UPDATE categories SET parent_id = ? WHERE id = ?;', [
            c.parent_id,
            c.id,
          ]);
        }
      }

      for (const t of tables.transactions) {
        await this.db.runAsync(
          `INSERT INTO transactions (
             id, type, amount_cents, fee_cents, account_id, to_account_id,
             category_id, date_iso, note, memo, receipt_path, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            t.id,
            t.type,
            t.amount_cents,
            t.fee_cents ?? 0,
            t.account_id,
            t.to_account_id ?? null,
            t.category_id ?? null,
            t.date_iso,
            t.note ?? null,
            t.memo ?? null,
            t.receipt_path ?? null,
            t.created_at,
            t.updated_at,
          ],
        );
      }

      for (const tg of tables.tags) {
        await this.db.runAsync('INSERT INTO tags (id, name, color) VALUES (?, ?, ?);', [
          tg.id,
          tg.name,
          tg.color ?? null,
        ]);
      }
      for (const tt of tables.transaction_tags) {
        await this.db.runAsync(
          'INSERT INTO transaction_tags (transaction_id, tag_id) VALUES (?, ?);',
          [tt.transaction_id, tt.tag_id],
        );
      }
      for (const b of tables.budgets) {
        await this.db.runAsync(
          'INSERT INTO budgets (id, category_id, month_key, limit_cents) VALUES (?, ?, ?, ?);',
          [b.id, b.category_id ?? null, b.month_key, b.limit_cents],
        );
      }
      for (const r of tables.recurring_rules) {
        await this.db.runAsync(
          `INSERT INTO recurring_rules (
             id, template_json, frequency, next_run_date, installments_total, installments_done
           ) VALUES (?, ?, ?, ?, ?, ?);`,
          [
            r.id,
            r.template_json,
            r.frequency,
            r.next_run_date,
            r.installments_total ?? null,
            r.installments_done ?? 0,
          ],
        );
      }
      for (const bm of tables.bookmarks) {
        await this.db.runAsync(
          'INSERT INTO bookmarks (id, label, template_json, sort_order) VALUES (?, ?, ?, ?);',
          [bm.id, bm.label, bm.template_json, bm.sort_order ?? 0],
        );
      }
      for (const n of tables.notes ?? []) {
        await this.db.runAsync(
          `INSERT INTO notes (id, title, body, date_iso, is_pinned, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            n.id,
            n.title ?? '',
            n.body,
            n.date_iso,
            n.is_pinned ?? 0,
            n.created_at ?? new Date().toISOString(),
            n.updated_at ?? new Date().toISOString(),
          ],
        );
      }
      for (const s of tables.settings) {
        await this.db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?);', [
          s.key,
          s.value ?? null,
        ]);
      }

      return {
        accountsRestored: tables.accounts.length,
        transactionsRestored: tables.transactions.length,
      };
    });
  }

  async getBackupReminderStatus(now = new Date()): Promise<BackupReminderStatus> {
    const [enabledRaw, lastBackupAt] = await Promise.all([
      this.settings.get(BACKUP_SETTING_KEYS.weeklyReminderEnabled),
      this.settings.get(BACKUP_SETTING_KEYS.lastBackupAt),
    ]);
    const enabled = enabledRaw === null ? true : enabledRaw === '1' || enabledRaw === 'true';
    if (!lastBackupAt) {
      return { enabled, lastBackupAt: null, daysSinceLastBackup: null, isDue: enabled };
    }
    const diffMs = now.getTime() - new Date(lastBackupAt).getTime();
    const days = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    return {
      enabled,
      lastBackupAt,
      daysSinceLastBackup: days,
      isDue: enabled && days >= 7,
    };
  }

  async setWeeklyReminderEnabled(enabled: boolean): Promise<boolean> {
    await this.settings.set(BACKUP_SETTING_KEYS.weeklyReminderEnabled, enabled ? '1' : '0');
    return enabled;
  }

  /** Helper to save an export file locally if ExpoFileSystem is linked, returning its URI. */
  async writeExportFileIfSupported(filename: string, contents: string | Uint8Array): Promise<string | null> {
    const fs = getOptionalExpoModule<{
      cacheDirectory?: string | null;
      writeAsStringAsync?: (
        uri: string,
        data: string,
        opts?: { encoding?: string },
      ) => Promise<void>;
    }>('ExpoFileSystem');
    if (!fs?.cacheDirectory || !fs.writeAsStringAsync) return null;

    const uri = `${fs.cacheDirectory}${filename}`;
    if (typeof contents === 'string') {
      await fs.writeAsStringAsync(uri, contents, { encoding: 'utf8' });
      return uri;
    }
    // Base64 encode Uint8Array for binary `.xlsx`
    let binary = '';
    for (let i = 0; i < contents.length; i += 1) {
      binary += String.fromCharCode(contents[i]);
    }
    const base64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(contents).toString('base64');
    await fs.writeAsStringAsync(uri, base64, { encoding: 'base64' });
    return uri;
  }
}
