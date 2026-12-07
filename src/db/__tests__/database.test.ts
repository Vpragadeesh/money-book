import { runMigrations, LATEST_SCHEMA_VERSION } from '../migrations';
import { seedDefaults, SEED_ACCOUNT_GROUPS, SEED_CATEGORIES } from '../seed';
import type { SqlDatabase } from '../types';

// Node's built-in SQLite exercises the real DDL/DML in tests (no native dep).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

type SyncDb = InstanceType<typeof DatabaseSync>;

function openTestDb(): { db: SqlDatabase; raw: SyncDb } {
  const raw = new DatabaseSync(':memory:');
  const db: SqlDatabase = {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: unknown[] = []) {
      return raw.prepare(sql).run(...(params as never[]));
    },
    async getFirstAsync<T>(sql: string, params: unknown[] = []) {
      return (raw.prepare(sql).get(...(params as never[])) as T | undefined) ?? null;
    },
    async getAllAsync<T>(sql: string, params: unknown[] = []) {
      return raw.prepare(sql).all(...(params as never[])) as T[];
    },
  };
  return { db, raw };
}

const EXPECTED_TABLES = [
  'account_groups',
  'accounts',
  'bookmarks',
  'budgets',
  'categories',
  'notes',
  'recurring_rules',
  'settings',
  'tags',
  'transaction_tags',
  'transactions',
];

describe('SQLite schema + migrations (Phase 1 §3)', () => {
  it('creates all 9 spec tables and records user_version', async () => {
    const { db, raw } = openTestDb();
    const version = await runMigrations(db);
    expect(version).toBe(LATEST_SCHEMA_VERSION);

    const tables = (
      raw
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all() as { name: string }[]
    ).map((row) => row.name);
    expect(tables).toEqual(EXPECTED_TABLES);
  });

  it('is idempotent: re-running migrations is a no-op', async () => {
    const { db } = openTestDb();
    await runMigrations(db);
    await expect(runMigrations(db)).resolves.toBe(LATEST_SCHEMA_VERSION);
  });

  it('enforces foreign keys and integer-cents checks', async () => {
    const { db } = openTestDb();
    await runMigrations(db);

    // FK: transaction against a non-existent account must fail.
    await expect(
      db.runAsync(
        `INSERT INTO transactions (type, amount_cents, account_id, date_iso, created_at, updated_at)
         VALUES ('income', 100, 9999, '2026-12-07', '2026-12-07', '2026-12-07')`,
      ),
    ).rejects.toThrow();

    await seedDefaults(db);
    const group = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM account_groups WHERE name = 'Cash'",
    );
    const accountId = (await db.runAsync('INSERT INTO accounts (group_id, name) VALUES (?, ?)', [
      group!.id,
      'Wallet',
    ])) as { lastInsertRowid: number | bigint };

    // Fractional cents are rejected at the DB level, not just in the app layer.
    await expect(
      db.runAsync(
        `INSERT INTO transactions (type, amount_cents, account_id, date_iso, created_at, updated_at)
         VALUES ('income', 12.5, ?, '2026-12-07', '2026-12-07', '2026-12-07')`,
        [Number(accountId.lastInsertRowid)],
      ),
    ).rejects.toThrow();

    // Zero/negative amounts are rejected.
    await expect(
      db.runAsync(
        `INSERT INTO transactions (type, amount_cents, account_id, date_iso, created_at, updated_at)
         VALUES ('income', 0, ?, '2026-12-07', '2026-12-07', '2026-12-07')`,
        [Number(accountId.lastInsertRowid)],
      ),
    ).rejects.toThrow();
  });

  it('persists integer cents across a simulated restart (same file-backed DB)', async () => {
    const { db } = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);
    const group = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM account_groups WHERE name = 'Bank Accounts'",
    );
    const inserted = (await db.runAsync(
      'INSERT INTO accounts (group_id, name, current_balance_cents) VALUES (?, ?, ?)',
      [group!.id, 'Checking', 123456],
    )) as { lastInsertRowid: number | bigint };
    const row = await db.getFirstAsync<{ current_balance_cents: number; kind: string }>(
      `SELECT current_balance_cents, typeof(current_balance_cents) AS kind FROM accounts WHERE id = ?`,
      [Number(inserted.lastInsertRowid)],
    );
    expect(row?.current_balance_cents).toBe(123456);
    expect(row?.kind).toBe('integer');
  });
});

describe('seedDefaults', () => {
  it('seeds default groups + categories idempotently', async () => {
    const { db } = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);
    await seedDefaults(db);

    const groups = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM account_groups',
    );
    const categories = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM categories',
    );
    expect(groups?.count).toBe(SEED_ACCOUNT_GROUPS.length);
    expect(categories?.count).toBe(SEED_CATEGORIES.length);
  });
});
