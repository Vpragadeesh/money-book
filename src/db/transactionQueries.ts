import type { SqlDatabase, Tag, TransactionType, TransactionWithDetails } from './types';

export interface TransactionDetailRow {
  id: number;
  type: TransactionType;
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
  to_account_name: string | null;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
}

export const TRANSACTION_DETAIL_SELECT_SQL = `
  SELECT
    t.id, t.type, t.amount_cents, t.fee_cents, t.account_id, t.to_account_id,
    t.category_id, t.date_iso, t.note, t.memo, t.receipt_path, t.created_at, t.updated_at,
    a.name AS account_name,
    ta.name AS to_account_name,
    c.name AS category_name,
    c.icon AS category_icon,
    c.color AS category_color
  FROM transactions t
  JOIN accounts a ON a.id = t.account_id
  LEFT JOIN accounts ta ON ta.id = t.to_account_id
  LEFT JOIN categories c ON c.id = t.category_id
`;

export function mapTransactionDetailRow(row: TransactionDetailRow): TransactionWithDetails {
  return {
    id: row.id,
    type: row.type,
    amountCents: row.amount_cents,
    feeCents: row.fee_cents,
    accountId: row.account_id,
    toAccountId: row.to_account_id,
    categoryId: row.category_id,
    dateIso: row.date_iso,
    note: row.note,
    memo: row.memo,
    receiptPath: row.receipt_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    accountName: row.account_name,
    toAccountName: row.to_account_name,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
  };
}

/**
 * Batch-load `#tags` for a list of transactions in chunks to stay well below
 * SQLite's bound-parameter limit.
 */
export async function attachTagsToTransactions(
  db: SqlDatabase,
  transactions: TransactionWithDetails[],
): Promise<TransactionWithDetails[]> {
  if (transactions.length === 0) return transactions;

  const tagsByTx = new Map<number, Tag[]>();
  const chunkSize = 400;
  for (let i = 0; i < transactions.length; i += chunkSize) {
    const chunkIds = transactions.slice(i, i + chunkSize).map((t) => t.id);
    const ph = chunkIds.map(() => '?').join(', ');
    const rows = await db.getAllAsync<{
      transaction_id: number;
      id: number;
      name: string;
      color: string | null;
    }>(
      `SELECT tt.transaction_id, tg.id, tg.name, tg.color
       FROM transaction_tags tt
       JOIN tags tg ON tg.id = tt.tag_id
       WHERE tt.transaction_id IN (${ph})
       ORDER BY tg.name COLLATE NOCASE ASC;`,
      chunkIds,
    );
    for (const row of rows) {
      const list = tagsByTx.get(row.transaction_id);
      const tag: Tag = { id: row.id, name: row.name, color: row.color };
      if (list) list.push(tag);
      else tagsByTx.set(row.transaction_id, [tag]);
    }
  }

  return transactions.map((tx) => ({
    ...tx,
    tags: tagsByTx.get(tx.id) ?? [],
  }));
}
