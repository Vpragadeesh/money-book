import { INITIAL_PRAGMAS, SCHEMA_V1_SQL, SCHEMA_V2_SQL } from './schema';
import type { SqlDatabase } from './types';

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  { version: 1, name: 'initial-schema', statements: SCHEMA_V1_SQL },
  { version: 2, name: 'add-notes-table', statements: SCHEMA_V2_SQL },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export async function getSchemaVersion(db: SqlDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  return row?.user_version ?? 0;
}

/**
 * Apply outstanding migrations, each in its own transaction, recording
 * progress via `PRAGMA user_version`. Safe to call on every app start:
 * an up-to-date database is a no-op beyond the pragmas.
 */
export async function runMigrations(db: SqlDatabase): Promise<number> {
  for (const pragma of INITIAL_PRAGMAS) {
    await db.execAsync(pragma);
  }

  let current = await getSchemaVersion(db);
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    try {
      await db.execAsync('BEGIN TRANSACTION;');
      for (const statement of migration.statements) {
        await db.execAsync(statement);
      }
      await db.execAsync(`PRAGMA user_version = ${migration.version};`);
      await db.execAsync('COMMIT;');
      current = migration.version;
    } catch (error) {
      await db.execAsync('ROLLBACK;').catch(() => undefined);
      throw new Error(`Migration v${migration.version} (${migration.name}) failed; rolled back.`, {
        cause: error,
      });
    }
  }
  return current;
}
