import { shiftDateKey } from '../lib/periods';
import {
  attachTagsToTransactions,
  mapTransactionDetailRow,
  TRANSACTION_DETAIL_SELECT_SQL,
  type TransactionDetailRow,
} from './transactionQueries';
import type {
  SqlDatabase,
  TransactionSearchFilters,
  TransactionSearchResult,
} from './types';

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

/**
 * Multi-filter global search matching notes, memos, category names, account names,
 * and `#tags`, combined with type, date range, amount range, accounts, categories, and tags.
 */
export class SearchRepository {
  constructor(private readonly db: SqlDatabase) {}

  async searchTransactions(filters: TransactionSearchFilters): Promise<TransactionSearchResult> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    const rawQuery = filters.query?.trim() ?? '';
    if (rawQuery) {
      const tagNeedle = rawQuery.startsWith('#') ? rawQuery.slice(1).trim() : rawQuery;
      const likeTerm = `%${rawQuery}%`;
      const likeTag = `%${tagNeedle}%`;
      clauses.push(`(
        COALESCE(t.note, '') LIKE ?
        OR COALESCE(t.memo, '') LIKE ?
        OR COALESCE(c.name, '') LIKE ?
        OR a.name LIKE ?
        OR COALESCE(ta.name, '') LIKE ?
        OR EXISTS (
          SELECT 1
          FROM transaction_tags tt
          JOIN tags tg ON tg.id = tt.tag_id
          WHERE tt.transaction_id = t.id AND tg.name LIKE ?
        )
      )`);
      params.push(likeTerm, likeTerm, likeTerm, likeTerm, likeTerm, likeTag);
    }

    if (filters.types && filters.types.length > 0) {
      clauses.push(`t.type IN (${placeholders(filters.types.length)})`);
      params.push(...filters.types);
    }

    if (filters.startDate) {
      clauses.push('t.date_iso >= ?');
      params.push(filters.startDate);
    }

    if (filters.endDate) {
      clauses.push('t.date_iso < ?');
      params.push(shiftDateKey(filters.endDate, 1));
    }

    if (filters.minAmountCents !== undefined) {
      clauses.push('t.amount_cents >= ?');
      params.push(filters.minAmountCents);
    }

    if (filters.maxAmountCents !== undefined) {
      clauses.push('t.amount_cents <= ?');
      params.push(filters.maxAmountCents);
    }

    if (filters.accountIds && filters.accountIds.length > 0) {
      const ph = placeholders(filters.accountIds.length);
      clauses.push(`(t.account_id IN (${ph}) OR t.to_account_id IN (${ph}))`);
      params.push(...filters.accountIds, ...filters.accountIds);
    }

    if (filters.categoryIds && filters.categoryIds.length > 0) {
      clauses.push(`t.category_id IN (${placeholders(filters.categoryIds.length)})`);
      params.push(...filters.categoryIds);
    }

    if (filters.tagIds && filters.tagIds.length > 0) {
      const ph = placeholders(filters.tagIds.length);
      clauses.push(`EXISTS (
        SELECT 1 FROM transaction_tags tt
        WHERE tt.transaction_id = t.id AND tt.tag_id IN (${ph})
      )`);
      params.push(...filters.tagIds);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.getAllAsync<TransactionDetailRow>(
      `${TRANSACTION_DETAIL_SELECT_SQL}
       ${whereSql}
       ORDER BY t.date_iso DESC, t.id DESC;`,
      params,
    );

    const mapped = rows.map(mapTransactionDetailRow);
    const transactions = await attachTagsToTransactions(this.db, mapped);

    let incomeCents = 0;
    let expenseCents = 0;
    for (const tx of transactions) {
      if (tx.type === 'income') incomeCents += tx.amountCents;
      else if (tx.type === 'expense') expenseCents += tx.amountCents;
    }

    return {
      transactions,
      incomeCents,
      expenseCents,
      netCents: incomeCents - expenseCents,
      count: transactions.length,
    };
  }
}
