import * as SQLite from 'expo-sqlite';

import { runMigrations } from './migrations';
import { seedDefaults } from './seed';
import type { SqlDatabase } from './types';

export const DATABASE_NAME = 'moneybook.db';

export interface DatabaseInitResult {
  db: SqlDatabase;
  schemaVersion: number;
  /** Wall-clock ms for open + migrate + seed; spec budget is <150ms on device. */
  initMs: number;
}

/**
 * Wrap expo-sqlite's `SQLiteDatabase` so `runAsync` always exposes both
 * `lastInsertRowid` (Node sqlite convention) and `lastInsertRowId` (expo-sqlite).
 */
export function wrapExpoDatabase(nativeDb: SQLite.SQLiteDatabase): SqlDatabase {
  return {
    execAsync: (sql) => nativeDb.execAsync(sql),
    runAsync: async (sql, params = []) => {
      const res = await nativeDb.runAsync(sql, params as SQLite.SQLiteBindParams);
      const raw = res as unknown as {
        lastInsertRowId?: number | bigint;
        lastInsertRowid?: number | bigint;
        changes: number | bigint;
      };
      const rowId = raw.lastInsertRowId ?? raw.lastInsertRowid ?? 0;
      return {
        lastInsertRowid: rowId,
        lastInsertRowId: rowId,
        changes: raw.changes,
      };
    },
    getFirstAsync: <T>(sql: string, params: unknown[] = []) =>
      nativeDb.getFirstAsync<T>(sql, params as SQLite.SQLiteBindParams),
    getAllAsync: <T>(sql: string, params: unknown[] = []) =>
      nativeDb.getAllAsync<T>(sql, params as SQLite.SQLiteBindParams),
  };
}

/**
 * Open the on-device SQLite database (WAL via migrations pragmas), apply
 * migrations, and seed defaults. Amounts persist as integer cents (schema).
 */
export async function initDatabase(): Promise<DatabaseInitResult> {
  const startedAt = Date.now();
  const nativeDb = await SQLite.openDatabaseAsync(DATABASE_NAME);
  const db = wrapExpoDatabase(nativeDb);
  const schemaVersion = await runMigrations(db);
  await seedDefaults(db);
  return { db, schemaVersion, initMs: Date.now() - startedAt };
}
