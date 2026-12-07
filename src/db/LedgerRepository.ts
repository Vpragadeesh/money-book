import { formatMonthKey, getPeriodKeyForDate, getPeriodRange } from '../lib/periods';
import { TagRepository } from './TagRepository';
import {
  attachTagsToTransactions,
  mapTransactionDetailRow,
  TRANSACTION_DETAIL_SELECT_SQL,
  type TransactionDetailRow,
} from './transactionQueries';
import { getLastInsertRowId, runInTransaction } from './tx';
import type {
  AccountGroupTotalRow,
  CreateTransactionInput,
  DailyTotal,
  MonthlyTotal,
  PeriodSummary,
  SqlDatabase,
  TotalTabSummary,
  Transaction,
  TransactionType,
  TransactionWithDetails,
  UpdateTransactionInput,
} from './types';

interface TransactionRow {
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
}

interface NormalizedTransaction {
  type: TransactionType;
  amountCents: number;
  feeCents: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  dateIso: string;
  note: string | null;
  memo: string | null;
  receiptPath: string | null;
}

function mapTransactionRow(row: TransactionRow): Transaction {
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
  };
}

function assertSafePositiveInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${label} must be a positive safe integer, got ${value}`);
  }
}

function assertSafeNonNegativeInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative safe integer, got ${value}`);
  }
}

function normalizeTransaction(input: {
  type: TransactionType;
  amountCents: number;
  feeCents: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  dateIso: string;
  note: string | null;
  memo: string | null;
  receiptPath: string | null;
}): NormalizedTransaction {
  if (input.type !== 'income' && input.type !== 'expense' && input.type !== 'transfer') {
    throw new Error(`Invalid transaction type: ${String(input.type)}`);
  }
  assertSafePositiveInt(input.amountCents, 'amountCents');
  assertSafeNonNegativeInt(input.feeCents, 'feeCents');
  assertSafePositiveInt(input.accountId, 'accountId');

  if (!input.dateIso.trim()) {
    throw new Error('dateIso must be a non-empty ISO-8601 string');
  }

  if (input.type === 'transfer') {
    if (input.toAccountId === null) {
      throw new Error('Transfer transactions require toAccountId');
    }
    assertSafePositiveInt(input.toAccountId, 'toAccountId');
    if (input.toAccountId === input.accountId) {
      throw new Error('Transfer source and destination accounts must differ');
    }
  } else {
    if (input.toAccountId !== null) {
      throw new Error(`toAccountId is only valid for transfer transactions`);
    }
    if (input.feeCents !== 0) {
      throw new Error(`feeCents must be 0 for ${input.type} transactions`);
    }
  }

  return {
    type: input.type,
    amountCents: input.amountCents,
    feeCents: input.feeCents,
    accountId: input.accountId,
    toAccountId: input.toAccountId,
    categoryId: input.type === 'transfer' ? null : input.categoryId,
    dateIso: input.dateIso,
    note: input.note,
    memo: input.memo,
    receiptPath: input.receiptPath,
  };
}

/**
 * Accumulate the double-entry balance delta(s) of a transaction into `deltas`.
 * Pass `direction = 1` to apply, or `-1` to reverse.
 */
function accumulateLedgerDeltas(
  deltas: Map<number, number>,
  tx: Pick<Transaction, 'type' | 'amountCents' | 'feeCents' | 'accountId' | 'toAccountId'>,
  direction: 1 | -1,
): void {
  const add = (accountId: number, delta: number) => {
    const next = (deltas.get(accountId) ?? 0) + delta;
    if (!Number.isSafeInteger(next)) {
      throw new Error(`Balance delta overflow for account ${accountId}`);
    }
    deltas.set(accountId, next);
  };

  if (tx.type === 'income') {
    add(tx.accountId, direction * tx.amountCents);
  } else if (tx.type === 'expense') {
    add(tx.accountId, -direction * tx.amountCents);
  } else {
    add(tx.accountId, -direction * (tx.amountCents + tx.feeCents));
    if (tx.toAccountId !== null) {
      add(tx.toAccountId, direction * tx.amountCents);
    }
  }
}

async function assertAccountsExist(db: SqlDatabase, accountIds: number[]): Promise<void> {
  for (const id of accountIds) {
    const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM accounts WHERE id = ?;', [
      id,
    ]);
    if (!row) {
      throw new Error(`Account ${id} does not exist`);
    }
  }
}

async function applyAccountDeltas(db: SqlDatabase, deltas: Map<number, number>): Promise<void> {
  for (const [accountId, delta] of deltas.entries()) {
    if (delta === 0) continue;
    const result = await db.runAsync(
      'UPDATE accounts SET current_balance_cents = current_balance_cents + ? WHERE id = ?;',
      [delta, accountId],
    );
    if (Number(result.changes) === 0) {
      throw new Error(`Account ${accountId} does not exist`);
    }
  }
}

const TRANSACTION_SELECT_SQL = `
  SELECT
    id, type, amount_cents, fee_cents, account_id, to_account_id,
    category_id, date_iso, note, memo, receipt_path, created_at, updated_at
  FROM transactions
`;

/**
 * Atomic SQLite double-entry ledger engine (Phase 2 §2).
 * Every balance mutation runs inside `BEGIN IMMEDIATE ... COMMIT` using integer cents.
 */
export class LedgerRepository {
  private readonly tagRepo: TagRepository;

  constructor(private readonly db: SqlDatabase) {
    this.tagRepo = new TagRepository(db);
  }

  async getTransactionById(id: number): Promise<Transaction | null> {
    const row = await this.db.getFirstAsync<TransactionRow>(
      `${TRANSACTION_SELECT_SQL} WHERE id = ?;`,
      [id],
    );
    return row ? mapTransactionRow(row) : null;
  }

  /**
   * Insert a transaction and apply its double-entry balance effect atomically.
   * For use inside an outer SQLite transaction, call `createTransactionInCurrentTx`.
   */
  async createTransaction(input: CreateTransactionInput): Promise<Transaction> {
    return runInTransaction(this.db, () => this.createTransactionInCurrentTx(input));
  }

  /** Same as `createTransaction`, assuming the caller already holds `BEGIN IMMEDIATE`. */
  async createTransactionInCurrentTx(input: CreateTransactionInput): Promise<Transaction> {
    const nowIso = new Date().toISOString();
    const normalized = normalizeTransaction({
      type: input.type,
      amountCents: input.amountCents,
      feeCents: input.feeCents ?? 0,
      accountId: input.accountId,
      toAccountId: input.toAccountId ?? null,
      categoryId: input.categoryId ?? null,
      dateIso: input.dateIso ?? nowIso,
      note: input.note ?? null,
      memo: input.memo ?? null,
      receiptPath: input.receiptPath ?? null,
    });

    const accountsToVerify =
      normalized.toAccountId !== null
        ? [normalized.accountId, normalized.toAccountId]
        : [normalized.accountId];
    await assertAccountsExist(this.db, accountsToVerify);

    const deltas = new Map<number, number>();
    accumulateLedgerDeltas(deltas, normalized, 1);
    await applyAccountDeltas(this.db, deltas);

    const inserted = await this.db.runAsync(
      `INSERT INTO transactions (
        type, amount_cents, fee_cents, account_id, to_account_id,
        category_id, date_iso, note, memo, receipt_path, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        normalized.type,
        normalized.amountCents,
        normalized.feeCents,
        normalized.accountId,
        normalized.toAccountId,
        normalized.categoryId,
        normalized.dateIso,
        normalized.note,
        normalized.memo,
        normalized.receiptPath,
        nowIso,
        nowIso,
      ],
    );

    const insertedId = getLastInsertRowId(inserted);
    if (input.tagNames !== undefined) {
      await this.tagRepo.setTransactionTagsInCurrentTx(insertedId, input.tagNames);
    }

    const row = await this.db.getFirstAsync<TransactionRow>(
      `${TRANSACTION_SELECT_SQL} WHERE id = ?;`,
      [insertedId],
    );
    if (!row) {
      throw new Error('Failed to load newly inserted transaction');
    }
    return mapTransactionRow(row);
  }

  /**
   * Atomically reverse the previous transaction's ledger effect and apply the
   * updated entry's effect within a single SQLite transaction.
   */
  async updateTransaction(id: number, patch: UpdateTransactionInput): Promise<Transaction> {
    return runInTransaction(this.db, async () => {
      const existingRow = await this.db.getFirstAsync<TransactionRow>(
        `${TRANSACTION_SELECT_SQL} WHERE id = ?;`,
        [id],
      );
      if (!existingRow) {
        throw new Error(`Transaction ${id} not found`);
      }
      const prev = mapTransactionRow(existingRow);
      const nextType = patch.type ?? prev.type;

      // When switching away from transfer without specifying toAccountId/feeCents,
      // clear transfer-only fields unless the caller explicitly provided them.
      const defaultToAccountId = nextType === 'transfer' ? prev.toAccountId : null;
      const defaultFeeCents = nextType === 'transfer' ? prev.feeCents : 0;

      const normalized = normalizeTransaction({
        type: nextType,
        amountCents: patch.amountCents ?? prev.amountCents,
        feeCents: patch.feeCents !== undefined ? patch.feeCents : defaultFeeCents,
        accountId: patch.accountId ?? prev.accountId,
        toAccountId: patch.toAccountId !== undefined ? patch.toAccountId : defaultToAccountId,
        categoryId: patch.categoryId !== undefined ? patch.categoryId : prev.categoryId,
        dateIso: patch.dateIso ?? prev.dateIso,
        note: patch.note !== undefined ? patch.note : prev.note,
        memo: patch.memo !== undefined ? patch.memo : prev.memo,
        receiptPath: patch.receiptPath !== undefined ? patch.receiptPath : prev.receiptPath,
      });

      const accountsToVerify =
        normalized.toAccountId !== null
          ? [normalized.accountId, normalized.toAccountId]
          : [normalized.accountId];
      await assertAccountsExist(this.db, accountsToVerify);

      const deltas = new Map<number, number>();
      accumulateLedgerDeltas(deltas, prev, -1);
      accumulateLedgerDeltas(deltas, normalized, 1);
      await applyAccountDeltas(this.db, deltas);

      const updatedAt = new Date().toISOString();
      await this.db.runAsync(
        `UPDATE transactions
         SET type = ?, amount_cents = ?, fee_cents = ?, account_id = ?, to_account_id = ?,
             category_id = ?, date_iso = ?, note = ?, memo = ?, receipt_path = ?, updated_at = ?
         WHERE id = ?;`,
        [
          normalized.type,
          normalized.amountCents,
          normalized.feeCents,
          normalized.accountId,
          normalized.toAccountId,
          normalized.categoryId,
          normalized.dateIso,
          normalized.note,
          normalized.memo,
          normalized.receiptPath,
          updatedAt,
          id,
        ],
      );

      const updatedRow = await this.db.getFirstAsync<TransactionRow>(
        `${TRANSACTION_SELECT_SQL} WHERE id = ?;`,
        [id],
      );
      if (!updatedRow) {
        throw new Error(`Failed to load updated transaction ${id}`);
      }
      if (patch.tagNames !== undefined) {
        await this.tagRepo.setTransactionTagsInCurrentTx(id, patch.tagNames);
      }
      return mapTransactionRow(updatedRow);
    });
  }

  /** Atomically reverse the transaction's ledger effect and delete the row. */
  async deleteTransaction(id: number): Promise<void> {
    await runInTransaction(this.db, async () => {
      const existingRow = await this.db.getFirstAsync<TransactionRow>(
        `${TRANSACTION_SELECT_SQL} WHERE id = ?;`,
        [id],
      );
      if (!existingRow) {
        throw new Error(`Transaction ${id} not found`);
      }
      const prev = mapTransactionRow(existingRow);

      const deltas = new Map<number, number>();
      accumulateLedgerDeltas(deltas, prev, -1);
      await applyAccountDeltas(this.db, deltas);

      await this.db.runAsync('DELETE FROM transactions WHERE id = ?;', [id]);
    });
  }

  /**
   * Recompute every account's `current_balance_cents` from its `initial_balance_cents`
   * plus all recorded transactions in chronological/row order.
   */
  async recalculateAllBalances(): Promise<number> {
    return runInTransaction(this.db, async () => {
      const accounts = await this.db.getAllAsync<{
        id: number;
        initial_balance_cents: number;
      }>('SELECT id, initial_balance_cents FROM accounts;');

      const balances = new Map<number, number>();
      for (const account of accounts) {
        balances.set(account.id, account.initial_balance_cents);
      }

      const transactions = await this.db.getAllAsync<{
        type: TransactionType;
        amount_cents: number;
        fee_cents: number;
        account_id: number;
        to_account_id: number | null;
      }>('SELECT type, amount_cents, fee_cents, account_id, to_account_id FROM transactions;');

      const deltas = new Map<number, number>();
      for (const row of transactions) {
        accumulateLedgerDeltas(
          deltas,
          {
            type: row.type,
            amountCents: row.amount_cents,
            feeCents: row.fee_cents,
            accountId: row.account_id,
            toAccountId: row.to_account_id,
          },
          1,
        );
      }

      for (const account of accounts) {
        const nextBalance = (balances.get(account.id) ?? 0) + (deltas.get(account.id) ?? 0);
        if (!Number.isSafeInteger(nextBalance)) {
          throw new Error(`Recalculated balance overflow for account ${account.id}`);
        }
        await this.db.runAsync('UPDATE accounts SET current_balance_cents = ? WHERE id = ?;', [
          nextBalance,
          account.id,
        ]);
      }

      return accounts.length;
    });
  }

  /** Duplicate an existing transaction atomically, optionally overriding `dateIso`. */
  async duplicateTransaction(
    id: number,
    overrides: { dateIso?: string } = {},
  ): Promise<Transaction> {
    return runInTransaction(this.db, async () => {
      const existing = await this.getTransactionById(id);
      if (!existing) {
        throw new Error(`Transaction ${id} not found`);
      }
      const existingTags = await this.tagRepo.getTransactionTags(id);
      return this.createTransactionInCurrentTx({
        type: existing.type,
        amountCents: existing.amountCents,
        feeCents: existing.feeCents,
        accountId: existing.accountId,
        toAccountId: existing.toAccountId,
        categoryId: existing.categoryId,
        dateIso: overrides.dateIso ?? existing.dateIso,
        note: existing.note,
        memo: existing.memo,
        receiptPath: existing.receiptPath,
        tagNames: existingTags.map((t) => t.name),
      });
    });
  }

  async listTransactionsInRange(
    startIso: string,
    endIsoExclusive: string,
    options: { limit?: number; offset?: number; tagId?: number } = {},
  ): Promise<TransactionWithDetails[]> {
    const params: unknown[] = [startIso, endIsoExclusive];
    let tagClause = '';
    if (options.tagId !== undefined) {
      tagClause =
        'AND EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = t.id AND tt.tag_id = ?)';
      params.push(options.tagId);
    }

    let pagination = '';
    if (options.limit !== undefined) {
      pagination = 'LIMIT ?';
      params.push(options.limit);
      if (options.offset !== undefined) {
        pagination += ' OFFSET ?';
        params.push(options.offset);
      }
    }

    const rows = await this.db.getAllAsync<TransactionDetailRow>(
      `${TRANSACTION_DETAIL_SELECT_SQL}
       WHERE t.date_iso >= ? AND t.date_iso < ?
       ${tagClause}
       ORDER BY t.date_iso DESC, t.id DESC
       ${pagination};`,
      params,
    );
    return attachTagsToTransactions(this.db, rows.map(mapTransactionDetailRow));
  }

  async getPeriodSummary(
    startIso: string,
    endIsoExclusive: string,
    options: { tagId?: number } = {},
  ): Promise<PeriodSummary> {
    const params: unknown[] = [startIso, endIsoExclusive];
    let tagClause = '';
    if (options.tagId !== undefined) {
      tagClause =
        'AND EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = transactions.id AND tt.tag_id = ?)';
      params.push(options.tagId);
    }

    const row = await this.db.getFirstAsync<{
      income_cents: number;
      expense_cents: number;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income_cents,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense_cents
       FROM transactions
       WHERE date_iso >= ? AND date_iso < ? ${tagClause};`,
      params,
    );

    const incomeCents = row?.income_cents ?? 0;
    const expenseCents = row?.expense_cents ?? 0;
    return {
      incomeCents,
      expenseCents,
      netCents: incomeCents - expenseCents,
    };
  }

  async getDailyTotalsInRange(
    startIso: string,
    endIsoExclusive: string,
    options: { tagId?: number } = {},
  ): Promise<DailyTotal[]> {
    const params: unknown[] = [startIso, endIsoExclusive];
    let tagClause = '';
    if (options.tagId !== undefined) {
      tagClause =
        'AND EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = transactions.id AND tt.tag_id = ?)';
      params.push(options.tagId);
    }

    const rows = await this.db.getAllAsync<{
      date_key: string;
      income_cents: number;
      expense_cents: number;
      tx_count: number;
    }>(
      `SELECT
         substr(date_iso, 1, 10) AS date_key,
         COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income_cents,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense_cents,
         COUNT(*) AS tx_count
       FROM transactions
       WHERE date_iso >= ? AND date_iso < ? ${tagClause}
       GROUP BY substr(date_iso, 1, 10)
       ORDER BY date_key DESC;`,
      params,
    );

    return rows.map((row) => ({
      dateKey: row.date_key,
      incomeCents: row.income_cents,
      expenseCents: row.expense_cents,
      transactionCount: row.tx_count,
    }));
  }

  async getMonthlyTotalsForYear(year: number, monthStartDay = 1): Promise<MonthlyTotal[]> {
    const firstRange = getPeriodRange(formatMonthKey(year, 1), monthStartDay);
    const lastRange = getPeriodRange(formatMonthKey(year, 12), monthStartDay);

    const rows = await this.db.getAllAsync<{
      date_key: string;
      income_cents: number;
      expense_cents: number;
      tx_count: number;
    }>(
      `SELECT
         substr(date_iso, 1, 10) AS date_key,
         COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income_cents,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense_cents,
         COUNT(*) AS tx_count
       FROM transactions
       WHERE date_iso >= ? AND date_iso < ?
       GROUP BY substr(date_iso, 1, 10);`,
      [firstRange.startIso, lastRange.endIsoExclusive],
    );

    const buckets = new Map<string, MonthlyTotal>();
    for (let m = 1; m <= 12; m += 1) {
      const monthKey = formatMonthKey(year, m);
      buckets.set(monthKey, {
        monthKey,
        incomeCents: 0,
        expenseCents: 0,
        netCents: 0,
        transactionCount: 0,
      });
    }

    for (const row of rows) {
      const periodKey = getPeriodKeyForDate(row.date_key, monthStartDay);
      const bucket = buckets.get(periodKey);
      if (!bucket) continue;
      bucket.incomeCents += row.income_cents;
      bucket.expenseCents += row.expense_cents;
      bucket.netCents = bucket.incomeCents - bucket.expenseCents;
      bucket.transactionCount += row.tx_count;
    }

    return Array.from(buckets.values());
  }

  /**
   * Compute cumulative carry-over net balance (income - expense) strictly before `startIso`.
   */
  async getCarryOverNetBefore(
    startIso: string,
    options: { tagId?: number } = {},
  ): Promise<number> {
    const params: unknown[] = [startIso];
    let tagClause = '';
    if (options.tagId !== undefined) {
      tagClause =
        'AND EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = transactions.id AND tt.tag_id = ?)';
      params.push(options.tagId);
    }

    const row = await this.db.getFirstAsync<{
      income_cents: number;
      expense_cents: number;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income_cents,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense_cents
       FROM transactions
       WHERE date_iso < ? ${tagClause};`,
      params,
    );
    return (row?.income_cents ?? 0) - (row?.expense_cents ?? 0);
  }

  /**
   * Compute the Total-tab breakdown: current-period expenses by account group,
   * transfers in period, and previous-period expense comparison percentage.
   */
  async getTotalTabBreakdown(
    startIso: string,
    endIsoExclusive: string,
    prevStartIso: string,
    prevEndIsoExclusive: string,
  ): Promise<TotalTabSummary> {
    const [groupRows, transferRow, currentExpRow, prevExpRow] = await Promise.all([
      this.db.getAllAsync<{
        group_id: number;
        group_name: string;
        group_type: 'asset' | 'liability';
        expense_cents: number;
        income_cents: number;
      }>(
        `SELECT
           ag.id AS group_id,
           ag.name AS group_name,
           ag.type AS group_type,
           COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
           COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income_cents
         FROM account_groups ag
         LEFT JOIN accounts a ON a.group_id = ag.id
         LEFT JOIN transactions t
           ON t.account_id = a.id
          AND t.date_iso >= ?
          AND t.date_iso < ?
         GROUP BY ag.id
         ORDER BY ag.sort_order ASC, ag.id ASC;`,
        [startIso, endIsoExclusive],
      ),
      this.db.getFirstAsync<{ transfer_cents: number }>(
        `SELECT COALESCE(SUM(amount_cents), 0) AS transfer_cents
         FROM transactions
         WHERE type = 'transfer' AND date_iso >= ? AND date_iso < ?;`,
        [startIso, endIsoExclusive],
      ),
      this.db.getFirstAsync<{ expense_cents: number }>(
        `SELECT COALESCE(SUM(amount_cents), 0) AS expense_cents
         FROM transactions
         WHERE type = 'expense' AND date_iso >= ? AND date_iso < ?;`,
        [startIso, endIsoExclusive],
      ),
      this.db.getFirstAsync<{ expense_cents: number }>(
        `SELECT COALESCE(SUM(amount_cents), 0) AS expense_cents
         FROM transactions
         WHERE type = 'expense' AND date_iso >= ? AND date_iso < ?;`,
        [prevStartIso, prevEndIsoExclusive],
      ),
    ]);

    const expenseCents = currentExpRow?.expense_cents ?? 0;
    const prevExpenseCents = prevExpRow?.expense_cents ?? 0;
    const comparedExpensePct =
      prevExpenseCents > 0 ? Math.round((expenseCents / prevExpenseCents) * 100) : null;

    const byGroup: AccountGroupTotalRow[] = groupRows.map((row) => ({
      groupId: row.group_id,
      groupName: row.group_name,
      groupType: row.group_type,
      expenseCents: row.expense_cents ?? 0,
      incomeCents: row.income_cents ?? 0,
    }));

    return {
      expenseCents,
      prevExpenseCents,
      comparedExpensePct,
      transferCents: transferRow?.transfer_cents ?? 0,
      byGroup,
    };
  }
}
