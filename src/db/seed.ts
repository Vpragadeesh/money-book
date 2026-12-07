import type { SqlDatabase } from './types';

export interface SeedGroup {
  name: string;
  type: 'asset' | 'liability';
}

export interface SeedCategory {
  name: string;
  type: 'income' | 'expense';
  icon: string;
  color: string | null;
}

/** Default account groups (Phase 2 §3 lists the same six). */
export const SEED_ACCOUNT_GROUPS: SeedGroup[] = [
  { name: 'Cash', type: 'asset' },
  { name: 'Bank Accounts', type: 'asset' },
  { name: 'Debit Cards', type: 'asset' },
  { name: 'Savings', type: 'asset' },
  { name: 'Credit Cards', type: 'liability' },
  { name: 'Loans', type: 'liability' },
];

export const SEED_CATEGORIES: SeedCategory[] = [
  { name: 'Food & Dining', type: 'expense', icon: 'food', color: '#FF5E5B' },
  { name: 'Transport', type: 'expense', icon: 'transport', color: '#38DBFF' },
  { name: 'Housing', type: 'expense', icon: 'housing', color: '#FFD100' },
  { name: 'Utilities', type: 'expense', icon: 'utilities', color: '#D4A5FF' },
  { name: 'Shopping', type: 'expense', icon: 'shopping', color: '#C084FC' },
  { name: 'Entertainment', type: 'expense', icon: 'entertainment', color: '#FF4D4D' },
  { name: 'Health', type: 'expense', icon: 'health', color: '#00E599' },
  { name: 'Education', type: 'expense', icon: 'education', color: '#3B82F6' },
  { name: 'Other Expense', type: 'expense', icon: 'other', color: null },
  { name: 'Salary', type: 'income', icon: 'salary', color: '#C6F135' },
  { name: 'Interest', type: 'income', icon: 'interest', color: '#00E599' },
  { name: 'Other Income', type: 'income', icon: 'other', color: null },
];

function sqlText(value: string | null): string {
  return value === null ? 'NULL' : `'${value.replace(/'/g, "''")}'`;
}

/**
 * Insert defaults idempotently, in ONE batched exec (single bridge round
 * trip inside one transaction) — cold-start budget is <150ms (Phase 1 §5),
 * and per-row async calls blew it on device.
 *
 * Fast path: once groups and categories both exist, this is a single
 * COUNT query. The INSERT guards (`OR IGNORE` / `WHERE NOT EXISTS`)
 * keep re-runs from duplicating rows if only one side was seeded.
 */
export async function seedDefaults(db: SqlDatabase): Promise<void> {
  const existing = await db.getFirstAsync<{ groups: number; categories: number }>(
    `SELECT
       (SELECT COUNT(*) FROM account_groups) AS groups,
       (SELECT COUNT(*) FROM categories) AS categories;`,
  );
  if (existing && existing.groups > 0 && existing.categories > 0) {
    return;
  }

  const statements: string[] = ['BEGIN TRANSACTION;'];
  for (const [index, group] of SEED_ACCOUNT_GROUPS.entries()) {
    statements.push(
      `INSERT OR IGNORE INTO account_groups (name, type, sort_order) VALUES (${sqlText(group.name)}, ${sqlText(group.type)}, ${index});`,
    );
  }
  for (const [index, category] of SEED_CATEGORIES.entries()) {
    statements.push(
      `INSERT INTO categories (parent_id, name, type, icon, color, sort_order)
       SELECT NULL, ${sqlText(category.name)}, ${sqlText(category.type)}, ${sqlText(category.icon)}, ${sqlText(category.color)}, ${index}
       WHERE NOT EXISTS (
         SELECT 1 FROM categories WHERE name = ${sqlText(category.name)} AND type = ${sqlText(category.type)} AND parent_id IS NULL
       );`,
    );
  }
  statements.push('COMMIT;');

  try {
    await db.execAsync(statements.join('\n'));
  } catch (error) {
    await db.execAsync('ROLLBACK;').catch(() => undefined);
    throw error;
  }
}
