import type { SqlDatabase, SqlRunResult } from './types';

export function getLastInsertRowId(result: SqlRunResult): number {
  const raw = result.lastInsertRowid ?? result.lastInsertRowId;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`Invalid SQLite insert rowid: ${String(raw)}`);
  }
  return id;
}

/**
 * Per-database promise chain so concurrent async callers never interleave
 * `BEGIN IMMEDIATE` / `COMMIT` on the same SQLite connection.
 */
const transactionQueues = new WeakMap<SqlDatabase, Promise<void>>();

/**
 * Execute `work` inside an atomic SQLite transaction (`BEGIN IMMEDIATE ... COMMIT`),
 * rolling back automatically if `work` throws.
 */
export async function runInTransaction<T>(
  db: SqlDatabase,
  work: () => Promise<T>,
): Promise<T> {
  const previous = transactionQueues.get(db) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(() => current);
  transactionQueues.set(db, queued);

  await previous;
  try {
    await db.execAsync('BEGIN IMMEDIATE;');
    try {
      const result = await work();
      await db.execAsync('COMMIT;');
      return result;
    } catch (error) {
      await db.execAsync('ROLLBACK;').catch(() => undefined);
      throw error;
    }
  } finally {
    release();
    if (transactionQueues.get(db) === queued) {
      transactionQueues.delete(db);
    }
  }
}
