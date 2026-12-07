import { convertCents } from '../lib/currency';
import {
  getPeriodKeyForDate,
  getPeriodRange,
  shiftMonthKey,
  shortMonthLabel,
} from '../lib/periods';
import { CurrencyService } from './CurrencyService';
import {
  attachTagsToTransactions,
  mapTransactionDetailRow,
  TRANSACTION_DETAIL_SELECT_SQL,
  type TransactionDetailRow,
} from './transactionQueries';
import type { CategoryType, SqlDatabase, TransactionWithDetails } from './types';

export type AnalyticsMode = 'expense' | 'income' | 'net';

export interface CategoryBreakdownItem {
  categoryId: number | null;
  categoryName: string;
  categoryIcon: string | null;
  categoryColor: string;
  totalCents: number;
  transactionCount: number;
  /** Exact share in tenths of a percent (e.g. 425 = 42.5%), summed to 1000 across slices. */
  shareTenths: number;
  /** Display percentage (0..100 with 1 decimal), guaranteed to sum to 100.0 across slices. */
  percentage: number;
}

export interface CategoryBreakdownResult {
  totalCents: number;
  items: CategoryBreakdownItem[];
}

export interface CategoryMonthlyTrendPoint {
  monthKey: string;
  label: string;
  totalCents: number;
  transactionCount: number;
}

export interface NetCashflowSummary {
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  incomeCount: number;
  expenseCount: number;
}

const FALLBACK_SLICE_COLORS = [
  '#FF5E5B',
  '#38DBFF',
  '#FFD100',
  '#D4A5FF',
  '#C6F135',
  '#00E599',
  '#3B82F6',
  '#FF9F1C',
];

/**
 * Distribute `1000` tenths-of-a-percent (`100.0%`) across non-negative integer amounts
 * using largest-remainder (Hamilton) allocation so slices always sum to 100.0%.
 */
export function allocateShareTenths(amounts: number[]): number[] {
  const total = amounts.reduce((sum, val) => sum + val, 0);
  if (total <= 0 || amounts.length === 0) {
    return amounts.map(() => 0);
  }

  const exact = amounts.map((val) => (val * 1000) / total);
  const floored = exact.map((val) => Math.floor(val));
  let remainder = 1000 - floored.reduce((sum, val) => sum + val, 0);

  const ranked = exact
    .map((val, index) => ({ index, frac: val - floored[index], amount: amounts[index] }))
    .sort((a, b) => b.frac - a.frac || b.amount - a.amount || a.index - b.index);

  for (let i = 0; i < ranked.length && remainder > 0; i += 1) {
    if (ranked[i].amount > 0) {
      floored[ranked[i].index] += 1;
      remainder -= 1;
    }
  }
  return floored;
}

/**
 * Indexed SQLite aggregations for financial analytics & category drill-downs (Phase 4 §2–4).
 */
export class AnalyticsRepository {
  private readonly currencyService: CurrencyService;

  constructor(private readonly db: SqlDatabase) {
    this.currencyService = new CurrencyService(db);
  }

  async getCategoryBreakdown(
    startIso: string,
    endIsoExclusive: string,
    type: CategoryType,
  ): Promise<CategoryBreakdownResult> {
    const [{ baseCurrency, rates }, rows] = await Promise.all([
      this.currencyService.getConfig(),
      this.db.getAllAsync<{
        category_id: number | null;
        category_name: string;
        category_icon: string | null;
        category_color: string | null;
        account_currency: string;
        total_cents: number;
        tx_count: number;
      }>(
        `SELECT
           t.category_id AS category_id,
           COALESCE(c.name, 'Uncategorized') AS category_name,
           c.icon AS category_icon,
           c.color AS category_color,
           a.currency AS account_currency,
           COALESCE(SUM(t.amount_cents), 0) AS total_cents,
           COUNT(*) AS tx_count
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id
         LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.type = ? AND t.date_iso >= ? AND t.date_iso < ?
         GROUP BY t.category_id, a.currency;`,
        [type, startIso, endIsoExclusive],
      ),
    ]);

    const grouped = new Map<
      number | null,
      {
        categoryId: number | null;
        categoryName: string;
        categoryIcon: string | null;
        categoryColor: string | null;
        totalCents: number;
        transactionCount: number;
      }
    >();

    for (const row of rows) {
      const converted = convertCents(row.total_cents, row.account_currency, baseCurrency, rates);
      const existing = grouped.get(row.category_id);
      if (existing) {
        existing.totalCents += converted;
        existing.transactionCount += row.tx_count;
      } else {
        grouped.set(row.category_id, {
          categoryId: row.category_id,
          categoryName: row.category_name,
          categoryIcon: row.category_icon,
          categoryColor: row.category_color,
          totalCents: converted,
          transactionCount: row.tx_count,
        });
      }
    }

    const sorted = Array.from(grouped.values()).sort(
      (a, b) => b.totalCents - a.totalCents || a.categoryName.localeCompare(b.categoryName),
    );
    const amounts = sorted.map((r) => r.totalCents);
    const totalCents = amounts.reduce((sum, val) => sum + val, 0);
    const shares = allocateShareTenths(amounts);

    const items: CategoryBreakdownItem[] = sorted.map((row, idx) => ({
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      categoryIcon: row.categoryIcon,
      categoryColor:
        row.categoryColor ?? FALLBACK_SLICE_COLORS[idx % FALLBACK_SLICE_COLORS.length],
      totalCents: row.totalCents,
      transactionCount: row.transactionCount,
      shareTenths: shares[idx] ?? 0,
      percentage: (shares[idx] ?? 0) / 10,
    }));

    return { totalCents, items };
  }

  async getNetCashflowSummary(
    startIso: string,
    endIsoExclusive: string,
  ): Promise<NetCashflowSummary> {
    const [{ baseCurrency, rates }, rows] = await Promise.all([
      this.currencyService.getConfig(),
      this.db.getAllAsync<{
        account_currency: string;
        income_cents: number;
        expense_cents: number;
        income_count: number;
        expense_count: number;
      }>(
        `SELECT
           a.currency AS account_currency,
           COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_cents ELSE 0 END), 0) AS income_cents,
           COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_cents ELSE 0 END), 0) AS expense_cents,
           COALESCE(SUM(CASE WHEN t.type = 'income' THEN 1 ELSE 0 END), 0) AS income_count,
           COALESCE(SUM(CASE WHEN t.type = 'expense' THEN 1 ELSE 0 END), 0) AS expense_count
         FROM transactions t
         JOIN accounts a ON a.id = t.account_id
         WHERE t.date_iso >= ? AND t.date_iso < ? AND t.type IN ('income', 'expense')
         GROUP BY a.currency;`,
        [startIso, endIsoExclusive],
      ),
    ]);

    let incomeCents = 0;
    let expenseCents = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    for (const row of rows) {
      incomeCents += convertCents(row.income_cents, row.account_currency, baseCurrency, rates);
      expenseCents += convertCents(row.expense_cents, row.account_currency, baseCurrency, rates);
      incomeCount += row.income_count;
      expenseCount += row.expense_count;
    }

    return {
      incomeCents,
      expenseCents,
      netCents: incomeCents - expenseCents,
      incomeCount,
      expenseCount,
    };
  }

  /**
   * Compute 6 consecutive monthly totals ending at `anchorMonthKey` for a single
   * category (or `null` for Uncategorized) via one indexed `GROUP BY` query.
   */
  async getCategorySixMonthTrend(
    categoryId: number | null,
    type: CategoryType,
    anchorMonthKey: string,
    monthStartDay = 1,
  ): Promise<CategoryMonthlyTrendPoint[]> {
    const monthKeys: string[] = [];
    for (let i = -5; i <= 0; i += 1) {
      monthKeys.push(shiftMonthKey(anchorMonthKey, i));
    }

    const firstRange = getPeriodRange(monthKeys[0], monthStartDay);
    const lastRange = getPeriodRange(monthKeys[monthKeys.length - 1], monthStartDay);

    const categoryPredicate =
      categoryId === null ? 'category_id IS NULL' : 'category_id = ?';
    const params: unknown[] =
      categoryId === null
        ? [type, firstRange.startIso, lastRange.endIsoExclusive]
        : [type, categoryId, firstRange.startIso, lastRange.endIsoExclusive];

    const rows = await this.db.getAllAsync<{
      date_key: string;
      total_cents: number;
      tx_count: number;
    }>(
      `SELECT
         substr(date_iso, 1, 10) AS date_key,
         COALESCE(SUM(amount_cents), 0) AS total_cents,
         COUNT(*) AS tx_count
       FROM transactions
       WHERE type = ? AND ${categoryPredicate} AND date_iso >= ? AND date_iso < ?
       GROUP BY substr(date_iso, 1, 10);`,
      params,
    );

    const buckets = new Map<string, CategoryMonthlyTrendPoint>();
    for (const key of monthKeys) {
      buckets.set(key, {
        monthKey: key,
        label: shortMonthLabel(key),
        totalCents: 0,
        transactionCount: 0,
      });
    }

    for (const row of rows) {
      const periodKey = getPeriodKeyForDate(row.date_key, monthStartDay);
      const bucket = buckets.get(periodKey);
      if (!bucket) continue;
      bucket.totalCents += row.total_cents;
      bucket.transactionCount += row.tx_count;
    }

    return Array.from(buckets.values());
  }

  async listCategoryTransactions(
    categoryId: number | null,
    type: CategoryType,
    startIso: string,
    endIsoExclusive: string,
  ): Promise<TransactionWithDetails[]> {
    const categoryPredicate =
      categoryId === null ? 't.category_id IS NULL' : 't.category_id = ?';
    const params: unknown[] =
      categoryId === null
        ? [type, startIso, endIsoExclusive]
        : [type, categoryId, startIso, endIsoExclusive];

    const rows = await this.db.getAllAsync<TransactionDetailRow>(
      `${TRANSACTION_DETAIL_SELECT_SQL}
       WHERE t.type = ? AND ${categoryPredicate} AND t.date_iso >= ? AND t.date_iso < ?
       ORDER BY t.date_iso DESC, t.id DESC;`,
      params,
    );
    return attachTagsToTransactions(this.db, rows.map(mapTransactionDetailRow));
  }
}
