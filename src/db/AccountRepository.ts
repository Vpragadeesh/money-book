import {
  attachTagsToTransactions,
  mapTransactionDetailRow,
  TRANSACTION_DETAIL_SELECT_SQL,
  type TransactionDetailRow,
} from './transactionQueries';
import {
  computeCreditCardBalances,
  computeCreditCardCycleDates,
  type CreditCardSummary,
} from '../lib/creditCard';
import { convertCents } from '../lib/currency';
import { todayDateKey } from '../lib/periods';
import { CurrencyService } from './CurrencyService';
import { LedgerRepository } from './LedgerRepository';
import { getLastInsertRowId, runInTransaction } from './tx';
import type {
  Account,
  AccountGroup,
  AccountGroupSection,
  AccountGroupType,
  AccountMonthlyNetFlow,
  CreateAccountInput,
  NetWorthSummary,
  ReconcileBalanceResult,
  SqlDatabase,
  TransactionWithDetails,
  UpdateAccountInput,
} from './types';

interface AccountGroupRow {
  id: number;
  name: string;
  type: AccountGroupType;
  sort_order: number;
}

interface AccountRow {
  id: number;
  group_id: number;
  group_name: string;
  group_type: AccountGroupType;
  name: string;
  currency: string;
  initial_balance_cents: number;
  current_balance_cents: number;
  is_hidden: number;
  credit_limit_cents: number | null;
  statement_day: number | null;
  payment_day: number | null;
  linked_account_id: number | null;
}

const ACCOUNT_SELECT_SQL = `
  SELECT
    a.id,
    a.group_id,
    g.name AS group_name,
    g.type AS group_type,
    a.name,
    a.currency,
    a.initial_balance_cents,
    a.current_balance_cents,
    a.is_hidden,
    a.credit_limit_cents,
    a.statement_day,
    a.payment_day,
    a.linked_account_id
  FROM accounts a
  JOIN account_groups g ON g.id = a.group_id
`;

function mapGroupRow(row: AccountGroupRow): AccountGroup {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    sortOrder: row.sort_order,
  };
}

function mapAccountRow(row: AccountRow): Account {
  return {
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name,
    groupType: row.group_type,
    name: row.name,
    currency: row.currency,
    initialBalanceCents: row.initial_balance_cents,
    currentBalanceCents: row.current_balance_cents,
    isHidden: row.is_hidden === 1,
    creditLimitCents: row.credit_limit_cents,
    statementDay: row.statement_day,
    paymentDay: row.payment_day,
    linkedAccountId: row.linked_account_id,
  };
}

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer, got ${value}`);
  }
}

function assertDayOfMonth(value: number | null | undefined, label: string): void {
  if (value == null) return;
  if (!Number.isInteger(value) || value < 1 || value > 31) {
    throw new Error(`${label} must be an integer between 1 and 31, got ${value}`);
  }
}

/**
 * Accounts, group queries, Net Worth aggregation, reconciliation, and
 * per-account ledger history (Phase 2 §3–4).
 */
export class AccountRepository {
  private readonly ledger: LedgerRepository;
  private readonly currencyService: CurrencyService;

  constructor(private readonly db: SqlDatabase) {
    this.ledger = new LedgerRepository(db);
    this.currencyService = new CurrencyService(db);
  }

  async listGroups(): Promise<AccountGroup[]> {
    const rows = await this.db.getAllAsync<AccountGroupRow>(
      'SELECT id, name, type, sort_order FROM account_groups ORDER BY sort_order ASC, id ASC;',
    );
    return rows.map(mapGroupRow);
  }

  async listAccounts(options: { includeHidden?: boolean } = {}): Promise<Account[]> {
    const includeHidden = options.includeHidden ?? false;
    const whereClause = includeHidden ? '' : 'WHERE a.is_hidden = 0';
    const rows = await this.db.getAllAsync<AccountRow>(
      `${ACCOUNT_SELECT_SQL} ${whereClause} ORDER BY g.sort_order ASC, a.name COLLATE NOCASE ASC, a.id ASC;`,
    );
    return rows.map(mapAccountRow);
  }

  async getGroupedAccounts(
    options: { includeHidden?: boolean } = {},
  ): Promise<AccountGroupSection[]> {
    const [groups, accounts] = await Promise.all([
      this.listGroups(),
      this.listAccounts(options),
    ]);

    const byGroup = new Map<number, Account[]>();
    for (const account of accounts) {
      const bucket = byGroup.get(account.groupId);
      if (bucket) {
        bucket.push(account);
      } else {
        byGroup.set(account.groupId, [account]);
      }
    }

    return groups.map((group) => {
      const groupAccounts = byGroup.get(group.id) ?? [];
      const totalBalanceCents = groupAccounts.reduce(
        (sum, account) => sum + account.currentBalanceCents,
        0,
      );
      return {
        group,
        accounts: groupAccounts,
        totalBalanceCents,
      };
    });
  }

  async getAccountById(id: number): Promise<Account | null> {
    const row = await this.db.getFirstAsync<AccountRow>(`${ACCOUNT_SELECT_SQL} WHERE a.id = ?;`, [
      id,
    ]);
    return row ? mapAccountRow(row) : null;
  }

  /**
   * Compute total Assets, total Liabilities (positive owed magnitude), and
   * Net Worth (`Assets - Liabilities`) converted into the active base currency.
   */
  async getNetWorthSummary(options: { includeHidden?: boolean } = {}): Promise<NetWorthSummary> {
    const includeHidden = options.includeHidden ?? true;
    const whereClause = includeHidden ? '' : 'WHERE a.is_hidden = 0';
    const [{ baseCurrency, rates }, rows] = await Promise.all([
      this.currencyService.getConfig(),
      this.db.getAllAsync<{
        group_type: AccountGroupType;
        currency: string;
        current_balance_cents: number;
      }>(
        `SELECT g.type AS group_type, a.currency, a.current_balance_cents
         FROM accounts a
         JOIN account_groups g ON g.id = a.group_id
         ${whereClause};`,
      ),
    ]);

    let assetsCents = 0;
    let liabilityRawCents = 0;
    for (const row of rows) {
      const converted = convertCents(row.current_balance_cents, row.currency, baseCurrency, rates);
      if (row.group_type === 'asset') {
        assetsCents += converted;
      } else {
        liabilityRawCents += converted;
      }
    }

    const liabilitiesCents = liabilityRawCents === 0 ? 0 : -liabilityRawCents;
    return {
      assetsCents,
      liabilitiesCents,
      netWorthCents: assetsCents - liabilitiesCents,
    };
  }

  /**
   * Compute Credit Card Payable (closed statement bill remaining) vs Outstanding
   * (unbilled spending after the closing date) for accounts with `statementDay`.
   */
  async getCreditCardSummary(
    accountId: number,
    referenceDateKey = todayDateKey(),
  ): Promise<CreditCardSummary | null> {
    const account = await this.getAccountById(accountId);
    if (!account || account.statementDay == null) {
      return null;
    }

    const cycle = computeCreditCardCycleDates(
      account.statementDay,
      account.paymentDay,
      referenceDateKey,
    );

    const [stmtRow, postCloseCreditsRow] = await Promise.all([
      this.db.getFirstAsync<{ delta_cents: number }>(
        `SELECT
           COALESCE(SUM(
             CASE
               WHEN type = 'income' AND account_id = ? THEN amount_cents
               WHEN type = 'expense' AND account_id = ? THEN -amount_cents
               WHEN type = 'transfer' AND account_id = ? THEN -(amount_cents + fee_cents)
               WHEN type = 'transfer' AND to_account_id = ? THEN amount_cents
               ELSE 0
             END
           ), 0) AS delta_cents
         FROM transactions
         WHERE (account_id = ? OR to_account_id = ?)
           AND substr(date_iso, 1, 10) <= ?;`,
        [
          accountId,
          accountId,
          accountId,
          accountId,
          accountId,
          accountId,
          cycle.lastClosingDate,
        ],
      ),
      this.db.getFirstAsync<{ credits_cents: number }>(
        `SELECT
           COALESCE(SUM(
             CASE
               WHEN type = 'income' AND account_id = ? THEN amount_cents
               WHEN type = 'transfer' AND to_account_id = ? THEN amount_cents
               ELSE 0
             END
           ), 0) AS credits_cents
         FROM transactions
         WHERE (account_id = ? OR to_account_id = ?)
           AND substr(date_iso, 1, 10) > ?;`,
        [accountId, accountId, accountId, accountId, cycle.lastClosingDate],
      ),
    ]);

    const statementBalanceCents =
      account.initialBalanceCents + (stmtRow?.delta_cents ?? 0);
    const balances = computeCreditCardBalances({
      currentBalanceCents: account.currentBalanceCents,
      statementBalanceCents,
      postCloseCreditsCents: postCloseCreditsRow?.credits_cents ?? 0,
      creditLimitCents: account.creditLimitCents,
    });

    return {
      statementDay: account.statementDay,
      paymentDay: account.paymentDay,
      creditLimitCents: account.creditLimitCents,
      linkedAccountId: account.linkedAccountId,
      lastClosingDate: cycle.lastClosingDate,
      nextClosingDate: cycle.nextClosingDate,
      paymentDueDate: account.paymentDay ? cycle.paymentDueDate : null,
      ...balances,
    };
  }

  async createAccount(input: CreateAccountInput): Promise<Account> {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error('Account name is required');
    }
    const initialBalanceCents = input.initialBalanceCents ?? 0;
    assertSafeInteger(initialBalanceCents, 'initialBalanceCents');
    if (input.creditLimitCents != null) {
      assertSafeInteger(input.creditLimitCents, 'creditLimitCents');
    }
    assertDayOfMonth(input.statementDay, 'statementDay');
    assertDayOfMonth(input.paymentDay, 'paymentDay');

    return runInTransaction(this.db, async () => {
      const group = await this.db.getFirstAsync<{ id: number }>(
        'SELECT id FROM account_groups WHERE id = ?;',
        [input.groupId],
      );
      if (!group) {
        throw new Error(`Account group ${input.groupId} does not exist`);
      }

      const inserted = await this.db.runAsync(
        `INSERT INTO accounts (
          group_id, name, currency, initial_balance_cents, current_balance_cents,
          is_hidden, credit_limit_cents, statement_day, payment_day, linked_account_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          input.groupId,
          trimmedName,
          (input.currency ?? 'INR').trim() || 'INR',
          initialBalanceCents,
          initialBalanceCents,
          input.isHidden ? 1 : 0,
          input.creditLimitCents ?? null,
          input.statementDay ?? null,
          input.paymentDay ?? null,
          input.linkedAccountId ?? null,
        ],
      );

      const created = await this.getAccountById(getLastInsertRowId(inserted));
      if (!created) {
        throw new Error('Failed to load newly created account');
      }
      return created;
    });
  }

  async updateAccount(id: number, patch: UpdateAccountInput): Promise<Account> {
    return runInTransaction(this.db, async () => {
      const existing = await this.getAccountById(id);
      if (!existing) {
        throw new Error(`Account ${id} not found`);
      }

      const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
      if (!nextName) {
        throw new Error('Account name is required');
      }

      const nextGroupId = patch.groupId ?? existing.groupId;
      if (nextGroupId !== existing.groupId) {
        const group = await this.db.getFirstAsync<{ id: number }>(
          'SELECT id FROM account_groups WHERE id = ?;',
          [nextGroupId],
        );
        if (!group) {
          throw new Error(`Account group ${nextGroupId} does not exist`);
        }
      }

      const nextInitial =
        patch.initialBalanceCents !== undefined
          ? patch.initialBalanceCents
          : existing.initialBalanceCents;
      assertSafeInteger(nextInitial, 'initialBalanceCents');

      // Shift current balance by the change in initial balance so posted
      // transaction history remains preserved.
      const initialDelta = nextInitial - existing.initialBalanceCents;
      const nextCurrent = existing.currentBalanceCents + initialDelta;
      assertSafeInteger(nextCurrent, 'currentBalanceCents');

      const nextCreditLimit =
        patch.creditLimitCents !== undefined ? patch.creditLimitCents : existing.creditLimitCents;
      if (nextCreditLimit != null) {
        assertSafeInteger(nextCreditLimit, 'creditLimitCents');
      }
      const nextStatementDay =
        patch.statementDay !== undefined ? patch.statementDay : existing.statementDay;
      const nextPaymentDay =
        patch.paymentDay !== undefined ? patch.paymentDay : existing.paymentDay;
      assertDayOfMonth(nextStatementDay, 'statementDay');
      assertDayOfMonth(nextPaymentDay, 'paymentDay');

      const nextCurrency =
        patch.currency !== undefined
          ? patch.currency.trim() || existing.currency
          : existing.currency;
      const nextHidden = patch.isHidden !== undefined ? patch.isHidden : existing.isHidden;
      const nextLinked =
        patch.linkedAccountId !== undefined ? patch.linkedAccountId : existing.linkedAccountId;

      await this.db.runAsync(
        `UPDATE accounts
         SET group_id = ?, name = ?, currency = ?, initial_balance_cents = ?,
             current_balance_cents = ?, is_hidden = ?, credit_limit_cents = ?,
             statement_day = ?, payment_day = ?, linked_account_id = ?
         WHERE id = ?;`,
        [
          nextGroupId,
          nextName,
          nextCurrency,
          nextInitial,
          nextCurrent,
          nextHidden ? 1 : 0,
          nextCreditLimit,
          nextStatementDay,
          nextPaymentDay,
          nextLinked,
          id,
        ],
      );

      const updated = await this.getAccountById(id);
      if (!updated) {
        throw new Error(`Failed to load updated account ${id}`);
      }
      return updated;
    });
  }

  async setAccountHidden(id: number, isHidden: boolean): Promise<Account> {
    return this.updateAccount(id, { isHidden });
  }

  /**
   * Post an atomic reconciliation entry (income or expense) so `account.currentBalanceCents`
   * matches `targetBalanceCents` exactly while preserving ledger auditability.
   */
  async reconcileBalance(
    accountId: number,
    targetBalanceCents: number,
    options: { note?: string; dateIso?: string } = {},
  ): Promise<ReconcileBalanceResult> {
    assertSafeInteger(targetBalanceCents, 'targetBalanceCents');

    return runInTransaction(this.db, async () => {
      const account = await this.getAccountById(accountId);
      if (!account) {
        throw new Error(`Account ${accountId} not found`);
      }

      const deltaCents = targetBalanceCents - account.currentBalanceCents;
      assertSafeInteger(deltaCents, 'deltaCents');
      if (deltaCents === 0) {
        return { deltaCents: 0, account, transaction: null };
      }

      const transaction = await this.ledger.createTransactionInCurrentTx({
        type: deltaCents > 0 ? 'income' : 'expense',
        amountCents: Math.abs(deltaCents),
        accountId,
        dateIso: options.dateIso ?? new Date().toISOString(),
        note: options.note?.trim() || 'Balance reconciliation',
        memo: 'Statement adjustment',
      });

      const updatedAccount = await this.getAccountById(accountId);
      if (!updatedAccount) {
        throw new Error(`Account ${accountId} disappeared during reconciliation`);
      }

      return {
        deltaCents,
        account: updatedAccount,
        transaction,
      };
    });
  }

  async getAccountTransactions(
    accountId: number,
    options: { monthKey?: string; limit?: number } = {},
  ): Promise<TransactionWithDetails[]> {
    const params: unknown[] = [accountId, accountId];
    let monthClause = '';
    if (options.monthKey) {
      monthClause = 'AND substr(t.date_iso, 1, 7) = ?';
      params.push(options.monthKey);
    }

    let limitClause = '';
    if (options.limit !== undefined) {
      limitClause = 'LIMIT ?';
      params.push(options.limit);
    }

    const rows = await this.db.getAllAsync<TransactionDetailRow>(
      `${TRANSACTION_DETAIL_SELECT_SQL}
       WHERE (t.account_id = ? OR t.to_account_id = ?)
         ${monthClause}
       ORDER BY t.date_iso DESC, t.id DESC
       ${limitClause};`,
      params,
    );

    return attachTagsToTransactions(this.db, rows.map(mapTransactionDetailRow));
  }

  async getAccountMonthlyNetFlow(
    accountId: number,
    monthKey: string,
  ): Promise<AccountMonthlyNetFlow> {
    const row = await this.db.getFirstAsync<{
      inflow_cents: number;
      outflow_cents: number;
    }>(
      `SELECT
         COALESCE(SUM(
           CASE
             WHEN type = 'income' AND account_id = ? THEN amount_cents
             WHEN type = 'transfer' AND to_account_id = ? THEN amount_cents
             ELSE 0
           END
         ), 0) AS inflow_cents,
         COALESCE(SUM(
           CASE
             WHEN type = 'expense' AND account_id = ? THEN amount_cents
             WHEN type = 'transfer' AND account_id = ? THEN amount_cents + fee_cents
             ELSE 0
           END
         ), 0) AS outflow_cents
       FROM transactions
       WHERE (account_id = ? OR to_account_id = ?)
         AND substr(date_iso, 1, 7) = ?;`,
      [accountId, accountId, accountId, accountId, accountId, accountId, monthKey],
    );

    const inflowCents = row?.inflow_cents ?? 0;
    const outflowCents = row?.outflow_cents ?? 0;
    return {
      monthKey,
      inflowCents,
      outflowCents,
      netFlowCents: inflowCents - outflowCents,
    };
  }
}
