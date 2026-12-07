import {
  daysInMonth,
  formatDateKey,
  parseDateKey,
  shiftDateKey,
  todayDateKey,
} from '../lib/periods';
import { LedgerRepository } from './LedgerRepository';
import { getLastInsertRowId, runInTransaction } from './tx';
import type {
  RecurrenceFrequency,
  RecurringRule,
  SqlDatabase,
  Transaction,
  TransactionTemplate,
} from './types';

interface RecurringRuleRow {
  id: number;
  template_json: string;
  frequency: RecurrenceFrequency;
  next_run_date: string;
  installments_total: number | null;
  installments_done: number;
}

function mapRuleRow(row: RecurringRuleRow): RecurringRule {
  return {
    id: row.id,
    template: JSON.parse(row.template_json) as TransactionTemplate,
    frequency: row.frequency,
    nextRunDate: row.next_run_date,
    installmentsTotal: row.installments_total,
    installmentsDone: row.installments_done,
  };
}

/**
 * Split `totalCents` across `count` integer installment legs so the sum of all
 * legs equals `totalCents` with zero rounding drift.
 */
export function splitInstallmentAmount(totalCents: number, count: number): number[] {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
    throw new Error(`totalCents must be a positive safe integer, got ${totalCents}`);
  }
  if (!Number.isInteger(count) || count < 2) {
    throw new Error(`Installment count must be >= 2, got ${count}`);
  }
  const base = Math.floor(totalCents / count);
  const remainder = totalCents % count;
  return Array.from({ length: count }, (_, idx) => base + (idx < remainder ? 1 : 0));
}

export function computeNextRunDate(
  currentDateKey: string,
  frequency: RecurrenceFrequency,
): string {
  const { year, month, day } = parseDateKey(currentDateKey);
  switch (frequency) {
    case 'daily':
      return shiftDateKey(currentDateKey, 1);
    case 'weekly':
      return shiftDateKey(currentDateKey, 7);
    case 'monthly': {
      const nextMonth = month === 12 ? 1 : month + 1;
      const nextYear = month === 12 ? year + 1 : year;
      const clampedDay = Math.min(day, daysInMonth(nextYear, nextMonth));
      return formatDateKey(nextYear, nextMonth, clampedDay);
    }
    case 'end_of_month': {
      const nextMonth = month === 12 ? 1 : month + 1;
      const nextYear = month === 12 ? year + 1 : year;
      return formatDateKey(nextYear, nextMonth, daysInMonth(nextYear, nextMonth));
    }
    case 'yearly': {
      const nextYear = year + 1;
      const clampedDay = Math.min(day, daysInMonth(nextYear, month));
      return formatDateKey(nextYear, month, clampedDay);
    }
  }
}

export class RecurrenceService {
  private readonly ledger: LedgerRepository;

  constructor(private readonly db: SqlDatabase) {
    this.ledger = new LedgerRepository(db);
  }

  async listRules(): Promise<RecurringRule[]> {
    const rows = await this.db.getAllAsync<RecurringRuleRow>(
      `SELECT id, template_json, frequency, next_run_date, installments_total, installments_done
       FROM recurring_rules
       ORDER BY next_run_date ASC, id ASC;`,
    );
    return rows.map(mapRuleRow);
  }

  async createRecurringRule(input: {
    template: TransactionTemplate;
    frequency: RecurrenceFrequency;
    nextRunDate: string;
    installmentsTotal?: number | null;
  }): Promise<RecurringRule> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.nextRunDate)) {
      throw new Error(`Invalid nextRunDate: ${input.nextRunDate}`);
    }
    if (
      input.installmentsTotal != null &&
      (!Number.isInteger(input.installmentsTotal) || input.installmentsTotal < 2)
    ) {
      throw new Error('installmentsTotal must be null or an integer >= 2');
    }

    const templateJson = JSON.stringify(input.template);
    const inserted = await this.db.runAsync(
      `INSERT INTO recurring_rules (
         template_json, frequency, next_run_date, installments_total, installments_done
       ) VALUES (?, ?, ?, ?, 0);`,
      [templateJson, input.frequency, input.nextRunDate, input.installmentsTotal ?? null],
    );

    const row = await this.db.getFirstAsync<RecurringRuleRow>(
      `SELECT id, template_json, frequency, next_run_date, installments_total, installments_done
       FROM recurring_rules WHERE id = ?;`,
      [getLastInsertRowId(inserted)],
    );
    if (!row) {
      throw new Error('Failed to load newly created recurring rule');
    }
    return mapRuleRow(row);
  }

  /**
   * Create an N-month Installment (EMI) schedule splitting `totalAmountCents`
   * across `months` monthly entries prefixed `[1/N]`, `[2/N]`, etc.
   */
  async createInstallmentPlan(input: {
    template: Omit<TransactionTemplate, 'amountCents' | 'isInstallment' | 'totalAmountCents'>;
    totalAmountCents: number;
    months: number;
    firstDueDate: string;
  }): Promise<RecurringRule> {
    const legs = splitInstallmentAmount(input.totalAmountCents, input.months);
    return this.createRecurringRule({
      template: {
        ...input.template,
        amountCents: legs[0],
        isInstallment: true,
        totalAmountCents: input.totalAmountCents,
      },
      frequency: 'monthly',
      nextRunDate: input.firstDueDate,
      installmentsTotal: input.months,
    });
  }

  async deleteRule(id: number): Promise<void> {
    await this.db.runAsync('DELETE FROM recurring_rules WHERE id = ?;', [id]);
  }

  /**
   * Atomically post all due recurring & installment entries up through `asOfDateKey`,
   * advancing `next_run_date` and `installments_done` inside one transaction so
   * repeated calls never post duplicates.
   */
  async processDueRecurrences(
    asOfDateKey = todayDateKey(),
  ): Promise<{ postedTransactions: Transaction[]; rulesUpdated: number }> {
    return runInTransaction(this.db, async () => {
      const dueRows = await this.db.getAllAsync<RecurringRuleRow>(
        `SELECT id, template_json, frequency, next_run_date, installments_total, installments_done
         FROM recurring_rules
         WHERE next_run_date <= ?
           AND (installments_total IS NULL OR installments_done < installments_total)
         ORDER BY next_run_date ASC, id ASC;`,
        [asOfDateKey],
      );

      const postedTransactions: Transaction[] = [];
      let rulesUpdated = 0;

      for (const row of dueRows) {
        const rule = mapRuleRow(row);
        const legs =
          rule.installmentsTotal !== null && rule.template.isInstallment
            ? splitInstallmentAmount(
                rule.template.totalAmountCents ??
                  rule.template.amountCents * rule.installmentsTotal,
                rule.installmentsTotal,
              )
            : null;

        let nextRunDate = rule.nextRunDate;
        let installmentsDone = rule.installmentsDone;
        let safetyIterations = 0;

        while (
          nextRunDate <= asOfDateKey &&
          (rule.installmentsTotal === null || installmentsDone < rule.installmentsTotal) &&
          safetyIterations < 120
        ) {
          const legIndex = installmentsDone;
          const amountCents = legs ? legs[legIndex] : rule.template.amountCents;
          const baseNote = rule.template.note?.trim() ?? '';
          const legNote =
            rule.installmentsTotal !== null
              ? `[${legIndex + 1}/${rule.installmentsTotal}]${baseNote ? ` ${baseNote}` : ''}`
              : baseNote || null;

          const tx = await this.ledger.createTransactionInCurrentTx({
            type: rule.template.type,
            amountCents,
            feeCents: rule.template.feeCents ?? 0,
            accountId: rule.template.accountId,
            toAccountId: rule.template.toAccountId ?? null,
            categoryId: rule.template.categoryId ?? null,
            dateIso: `${nextRunDate}T09:00:00`,
            note: legNote,
            memo: rule.template.memo ?? null,
            tagNames: rule.template.tagNames,
          });
          postedTransactions.push(tx);

          installmentsDone += 1;
          nextRunDate = computeNextRunDate(nextRunDate, rule.frequency);
          safetyIterations += 1;
        }

        await this.db.runAsync(
          `UPDATE recurring_rules
           SET next_run_date = ?, installments_done = ?
           WHERE id = ?;`,
          [nextRunDate, installmentsDone, rule.id],
        );
        rulesUpdated += 1;
      }

      return { postedTransactions, rulesUpdated };
    });
  }
}
