import { AccountRepository } from '../AccountRepository';
import { AnalyticsRepository } from '../AnalyticsRepository';
import { CategoryRepository } from '../CategoryRepository';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import { SearchRepository } from '../SearchRepository';
import { seedDefaults } from '../seed';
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

describe('Phase 7 Performance Stress Test (10,000+ transactions)', () => {
  it('queries, aggregates, and searches 10,000 seeded transactions quickly and accurately', async () => {
    const db = openTestDb();
    await runMigrations(db);
    await seedDefaults(db);

    const accounts = new AccountRepository(db);
    const categories = new CategoryRepository(db);
    const ledger = new LedgerRepository(db);
    const analytics = new AnalyticsRepository(db);
    const search = new SearchRepository(db);

    const groups = await accounts.listGroups();
    const bank = await accounts.createAccount({
      groupId: groups.find((g) => g.name === 'Bank Accounts')!.id,
      name: 'Stress Checking',
      initialBalanceCents: 10_000_000,
    });
    const expCats = await categories.listCategories({ type: 'expense' });

    // Seed 10,000 transactions in one batched transaction
    await db.execAsync('BEGIN TRANSACTION;');
    for (let i = 0; i < 10_000; i += 1) {
      const day = String((i % 28) + 1).padStart(2, '0');
      const month = String((i % 12) + 1).padStart(2, '0');
      const cat = expCats[i % expCats.length];
      await db.runAsync(
        `INSERT INTO transactions (
           type, amount_cents, fee_cents, account_id, category_id,
           date_iso, note, created_at, updated_at
         ) VALUES ('expense', ?, 0, ?, ?, ?, ?, '2026-12-07', '2026-12-07');`,
        [
          100 + (i % 500),
          bank.id,
          cat.id,
          `2026-${month}-${day}T12:00:00`,
          i === 5432 ? 'Needle Coffee Match' : `Stress entry ${i}`,
        ],
      );
    }
    await db.execAsync('COMMIT;');

    const t0 = Date.now();
    const summary = await ledger.getPeriodSummary('2026-01-01', '2027-01-01');
    const breakdown = await analytics.getCategoryBreakdown('2026-01-01', '2027-01-01', 'expense');
    const searchRes = await search.searchTransactions({ query: 'Needle Coffee Match' });
    const elapsedMs = Date.now() - t0;

    expect(breakdown.items.reduce((sum, item) => sum + item.transactionCount, 0)).toBe(10_000);
    expect(summary.expenseCents).toBe(breakdown.totalCents);
    expect(searchRes.count).toBe(1);
    expect(elapsedMs).toBeLessThan(1000);
  });
});
