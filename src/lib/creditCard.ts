import {
  daysInMonth,
  formatDateKey,
  formatMonthKey,
  parseDateKey,
  shiftMonthKey,
  todayDateKey,
} from './periods';

export interface CreditCardCycleDates {
  lastClosingDate: string;
  nextClosingDate: string;
  paymentDueDate: string;
}

export interface CreditCardSummary {
  statementDay: number;
  paymentDay: number | null;
  creditLimitCents: number | null;
  linkedAccountId: number | null;
  lastClosingDate: string;
  nextClosingDate: string;
  paymentDueDate: string | null;
  totalOwedCents: number;
  payableCents: number;
  unbilledCents: number;
  availableCreditCents: number | null;
}

function clampedDateForMonth(monthKey: string, dayOfMonth: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const clamped = Math.min(Math.max(1, dayOfMonth), daysInMonth(year, month));
  return formatDateKey(year, month, clamped);
}

/**
 * Determine the most recent closed statement date (`<= todayKey`) and the
 * upcoming closing date (`> todayKey`) for a given `statementDay` (1..31).
 */
export function computeCreditCardCycleDates(
  statementDay: number,
  paymentDay: number | null,
  referenceDateKey = todayDateKey(),
): CreditCardCycleDates {
  const { year, month } = parseDateKey(referenceDateKey);
  const currentMonthKey = formatMonthKey(year, month);
  const thisMonthClosing = clampedDateForMonth(currentMonthKey, statementDay);

  let lastClosingDate: string;
  let nextClosingDate: string;

  if (referenceDateKey >= thisMonthClosing) {
    lastClosingDate = thisMonthClosing;
    nextClosingDate = clampedDateForMonth(shiftMonthKey(currentMonthKey, 1), statementDay);
  } else {
    lastClosingDate = clampedDateForMonth(shiftMonthKey(currentMonthKey, -1), statementDay);
    nextClosingDate = thisMonthClosing;
  }

  const dueDay = paymentDay ?? statementDay;
  const lastCloseParsed = parseDateKey(lastClosingDate);
  const lastCloseMonthKey = formatMonthKey(lastCloseParsed.year, lastCloseParsed.month);
  const sameMonthDue = clampedDateForMonth(lastCloseMonthKey, dueDay);
  const paymentDueDate =
    sameMonthDue > lastClosingDate
      ? sameMonthDue
      : clampedDateForMonth(shiftMonthKey(lastCloseMonthKey, 1), dueDay);

  return {
    lastClosingDate,
    nextClosingDate,
    paymentDueDate,
  };
}

/**
 * Compute Payable (current closed statement bill remaining) vs Outstanding (unbilled
 * spend accrued after the last closing date) cleanly in integer cents.
 */
export function computeCreditCardBalances(input: {
  currentBalanceCents: number;
  statementBalanceCents: number;
  postCloseCreditsCents: number;
  creditLimitCents: number | null;
}): {
  totalOwedCents: number;
  payableCents: number;
  unbilledCents: number;
  availableCreditCents: number | null;
} {
  const totalOwedCents = Math.max(0, -input.currentBalanceCents);
  const closedBillCents = Math.max(0, -input.statementBalanceCents);
  const payableCents = Math.min(
    totalOwedCents,
    Math.max(0, closedBillCents - input.postCloseCreditsCents),
  );
  const unbilledCents = Math.max(0, totalOwedCents - payableCents);
  const availableCreditCents =
    input.creditLimitCents !== null ? input.creditLimitCents - totalOwedCents : null;

  return {
    totalOwedCents,
    payableCents,
    unbilledCents,
    availableCreditCents,
  };
}
