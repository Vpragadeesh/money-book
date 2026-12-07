import {
  enumeratePeriodDates,
  getPeriodKeyForDate,
  getPeriodRange,
  shiftMonthKey,
  todayDateKey,
} from '../lib/periods';
import { getLastInsertRowId, runInTransaction } from './tx';
import type {
  BudgetAlertEvent,
  BudgetProgress,
  BudgetThresholdState,
  MonthlyBudgetsOverview,
  SqlDatabase,
} from './types';

interface BudgetRow {
  id: number;
  category_id: number | null;
  category_name: string | null;
  category_icon: string | null;
  category_color: string | null;
  month_key: string;
  limit_cents: number;
}

export function classifyBudgetThreshold(
  spentCents: number,
  limitCents: number,
): { percentUsed: number; threshold: BudgetThresholdState } {
  if (limitCents <= 0) {
    return spentCents > 0
      ? { percentUsed: 100, threshold: 'over' }
      : { percentUsed: 0, threshold: 'ok' };
  }
  const percentUsed = Math.floor((spentCents * 100) / limitCents);
  if (spentCents >= limitCents) {
    return { percentUsed, threshold: 'over' };
  }
  if (spentCents * 100 >= limitCents * 80) {
    return { percentUsed, threshold: 'warning' };
  }
  return { percentUsed, threshold: 'ok' };
}

function computeRemainingDays(
  startDate: string,
  endDate: string,
  todayKey: string,
): { totalDays: number; remainingDays: number } {
  const allDates = enumeratePeriodDates({
    monthKey: startDate.slice(0, 7),
    startDate,
    endDate,
    startIso: startDate,
    endIsoExclusive: endDate,
    label: '',
    rangeLabel: null,
  });
  const totalDays = allDates.length;
  if (todayKey > endDate) {
    return { totalDays, remainingDays: 0 };
  }
  if (todayKey <= startDate) {
    return { totalDays, remainingDays: totalDays };
  }
  const remainingDays = allDates.filter((d) => d >= todayKey).length;
  return { totalDays, remainingDays };
}

export class BudgetRepository {
  constructor(private readonly db: SqlDatabase) {}

  async upsertBudget(input: {
    categoryId: number | null;
    monthKey: string;
    limitCents: number;
  }): Promise<number> {
    if (!/^\d{4}-\d{2}$/.test(input.monthKey)) {
      throw new Error(`Invalid monthKey: ${input.monthKey}`);
    }
    if (!Number.isSafeInteger(input.limitCents) || input.limitCents < 0) {
      throw new Error(`limitCents must be a non-negative safe integer, got ${input.limitCents}`);
    }

    return runInTransaction(this.db, async () => {
      // Explicit lookup handles `category_id IS NULL` safely because SQLite
      // treats NULLs as distinct in UNIQUE(category_id, month_key).
      const existing =
        input.categoryId === null
          ? await this.db.getFirstAsync<{ id: number }>(
              'SELECT id FROM budgets WHERE category_id IS NULL AND month_key = ?;',
              [input.monthKey],
            )
          : await this.db.getFirstAsync<{ id: number }>(
              'SELECT id FROM budgets WHERE category_id = ? AND month_key = ?;',
              [input.categoryId, input.monthKey],
            );

      if (existing) {
        await this.db.runAsync('UPDATE budgets SET limit_cents = ? WHERE id = ?;', [
          input.limitCents,
          existing.id,
        ]);
        return existing.id;
      }

      const inserted = await this.db.runAsync(
        'INSERT INTO budgets (category_id, month_key, limit_cents) VALUES (?, ?, ?);',
        [input.categoryId, input.monthKey, input.limitCents],
      );
      return getLastInsertRowId(inserted);
    });
  }

  async deleteBudget(id: number): Promise<void> {
    await this.db.runAsync('DELETE FROM budgets WHERE id = ?;', [id]);
  }

  async copyFromPreviousMonth(targetMonthKey: string): Promise<{ copiedCount: number }> {
    const prevMonthKey = shiftMonthKey(targetMonthKey, -1);
    return runInTransaction(this.db, async () => {
      const prevRows = await this.db.getAllAsync<{
        category_id: number | null;
        limit_cents: number;
      }>('SELECT category_id, limit_cents FROM budgets WHERE month_key = ?;', [prevMonthKey]);

      let copiedCount = 0;
      for (const row of prevRows) {
        const existing =
          row.category_id === null
            ? await this.db.getFirstAsync<{ id: number }>(
                'SELECT id FROM budgets WHERE category_id IS NULL AND month_key = ?;',
                [targetMonthKey],
              )
            : await this.db.getFirstAsync<{ id: number }>(
                'SELECT id FROM budgets WHERE category_id = ? AND month_key = ?;',
                [row.category_id, targetMonthKey],
              );

        if (existing) {
          await this.db.runAsync('UPDATE budgets SET limit_cents = ? WHERE id = ?;', [
            row.limit_cents,
            existing.id,
          ]);
        } else {
          await this.db.runAsync(
            'INSERT INTO budgets (category_id, month_key, limit_cents) VALUES (?, ?, ?);',
            [row.category_id, targetMonthKey, row.limit_cents],
          );
        }
        copiedCount += 1;
      }

      return { copiedCount };
    });
  }

  async getMonthlyBudgetsProgress(
    monthKey: string,
    options: { monthStartDay?: number; todayKey?: string } = {},
  ): Promise<MonthlyBudgetsOverview> {
    const monthStartDay = options.monthStartDay ?? 1;
    const todayKey = options.todayKey ?? todayDateKey();
    const range = getPeriodRange(monthKey, monthStartDay);
    const { totalDays, remainingDays } = computeRemainingDays(
      range.startDate,
      range.endDate,
      todayKey,
    );

    const [budgetRows, spendRows] = await Promise.all([
      this.db.getAllAsync<BudgetRow>(
        `SELECT
           b.id, b.category_id, c.name AS category_name, c.icon AS category_icon,
           c.color AS category_color, b.month_key, b.limit_cents
         FROM budgets b
         LEFT JOIN categories c ON c.id = b.category_id
         WHERE b.month_key = ?
         ORDER BY CASE WHEN b.category_id IS NULL THEN 0 ELSE 1 END, COALESCE(c.sort_order, 0) ASC, b.id ASC;`,
        [monthKey],
      ),
      this.db.getAllAsync<{ category_id: number | null; spent_cents: number }>(
        `SELECT category_id, COALESCE(SUM(amount_cents), 0) AS spent_cents
         FROM transactions
         WHERE type = 'expense' AND date_iso >= ? AND date_iso < ?
         GROUP BY category_id;`,
        [range.startIso, range.endIsoExclusive],
      ),
    ]);

    let totalExpenseCents = 0;
    const spendByCategory = new Map<number, number>();
    for (const row of spendRows) {
      totalExpenseCents += row.spent_cents;
      if (row.category_id !== null) {
        spendByCategory.set(row.category_id, row.spent_cents);
      }
    }

    const toProgress = (row: BudgetRow): BudgetProgress => {
      const spentCents =
        row.category_id === null ? totalExpenseCents : (spendByCategory.get(row.category_id) ?? 0);
      const remainingCents = row.limit_cents - spentCents;
      const { percentUsed, threshold } = classifyBudgetThreshold(spentCents, row.limit_cents);
      const recommendedDailyCents =
        remainingCents > 0 && remainingDays > 0 ? Math.floor(remainingCents / remainingDays) : 0;

      return {
        id: row.id,
        categoryId: row.category_id,
        categoryName: row.category_id === null ? 'Overall Budget' : (row.category_name ?? 'Category'),
        categoryIcon: row.category_icon,
        categoryColor: row.category_color,
        monthKey: row.month_key,
        limitCents: row.limit_cents,
        spentCents,
        remainingCents,
        percentUsed,
        threshold,
        recommendedDailyCents,
      };
    };

    let overall: BudgetProgress | null = null;
    const categories: BudgetProgress[] = [];
    for (const row of budgetRows) {
      const progress = toProgress(row);
      if (progress.categoryId === null) {
        overall = progress;
      } else {
        categories.push(progress);
      }
    }

    return {
      monthKey,
      totalDays,
      remainingDays,
      overall,
      categories,
    };
  }

  /**
   * Determine if a newly logged expense (`amountCents`) crossed the 80% or 100%
   * threshold on its category budget or the overall monthly budget.
   */
  async evaluateExpenseCrossedAlerts(input: {
    categoryId: number | null;
    amountCents: number;
    dateIso: string;
    monthStartDay?: number;
  }): Promise<BudgetAlertEvent[]> {
    const monthStartDay = input.monthStartDay ?? 1;
    const monthKey = getPeriodKeyForDate(input.dateIso.slice(0, 10), monthStartDay);
    const overview = await this.getMonthlyBudgetsProgress(monthKey, { monthStartDay });

    const targets: BudgetProgress[] = [];
    if (overview.overall) targets.push(overview.overall);
    if (input.categoryId !== null) {
      const catBudget = overview.categories.find((c) => c.categoryId === input.categoryId);
      if (catBudget) targets.push(catBudget);
    }

    const alerts: BudgetAlertEvent[] = [];
    for (const budget of targets) {
      const prevSpent = Math.max(0, budget.spentCents - input.amountCents);
      const prevState = classifyBudgetThreshold(prevSpent, budget.limitCents).threshold;
      if (budget.threshold !== 'ok' && budget.threshold !== prevState) {
        alerts.push({
          categoryId: budget.categoryId,
          categoryName: budget.categoryName,
          threshold: budget.threshold,
          percentUsed: budget.percentUsed,
        });
      }
    }
    return alerts;
  }
}
