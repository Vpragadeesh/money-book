export interface PeriodRange {
  /** Period identifier `YYYY-MM` anchored at the period's start month. */
  monthKey: string;
  /** Inclusive start date `YYYY-MM-DD`. */
  startDate: string;
  /** Inclusive end date `YYYY-MM-DD`. */
  endDate: string;
  /** Inclusive start ISO timestamp for SQL comparisons (`>= startIso`). */
  startIso: string;
  /** Exclusive end ISO timestamp for SQL comparisons (`< endIsoExclusive`). */
  endIsoExclusive: string;
  /** Human-readable title such as "December 2026" or "Nov 25 – Dec 24". */
  label: string;
  /** Secondary range text when start day !== 1. */
  rangeLabel: string | null;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function clampMonthStartDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.min(31, Math.max(1, Math.trunc(day)));
}

export function daysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

export function formatDateKey(year: number, month1To12: number, day: number): string {
  return `${year}-${String(month1To12).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.slice(0, 10).split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function formatMonthKey(year: number, month1To12: number): string {
  return `${year}-${String(month1To12).padStart(2, '0')}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + deltaMonths, 1);
  return formatMonthKey(dt.getFullYear(), dt.getMonth() + 1);
}

/**
 * Compute the inclusive/exclusive date range for a logical `monthKey` (`YYYY-MM`)
 * given a configurable `monthStartDay` (1..31).
 */
export function getPeriodRange(monthKey: string, monthStartDay = 1): PeriodRange {
  const startDayPref = clampMonthStartDay(monthStartDay);
  const [year, month] = monthKey.split('-').map(Number);

  const clampedStart = Math.min(startDayPref, daysInMonth(year, month));
  const startDate = formatDateKey(year, month, clampedStart);

  const nextMonthKey = shiftMonthKey(monthKey, 1);
  const [nextYear, nextMonth] = nextMonthKey.split('-').map(Number);
  const clampedNextStart = Math.min(startDayPref, daysInMonth(nextYear, nextMonth));
  const endExclusiveDate = formatDateKey(nextYear, nextMonth, clampedNextStart);

  // Inclusive end is one calendar day before endExclusiveDate
  const endObj = new Date(nextYear, nextMonth - 1, clampedNextStart - 1);
  const endDate = formatDateKey(
    endObj.getFullYear(),
    endObj.getMonth() + 1,
    endObj.getDate(),
  );

  const label = `${MONTH_NAMES[month - 1]} ${year}`;
  const rangeLabel =
    startDayPref === 1
      ? null
      : `${SHORT_MONTHS[month - 1]} ${clampedStart} – ${SHORT_MONTHS[endObj.getMonth()]} ${endObj.getDate()}`;

  return {
    monthKey,
    startDate,
    endDate,
    startIso: startDate,
    endIsoExclusive: endExclusiveDate,
    label,
    rangeLabel,
  };
}

/**
 * Determine which logical `monthKey` owns `dateKey` (`YYYY-MM-DD`) under `monthStartDay`.
 */
export function getPeriodKeyForDate(dateKey: string, monthStartDay = 1): string {
  const startDayPref = clampMonthStartDay(monthStartDay);
  const { year, month, day } = parseDateKey(dateKey);
  const clampedStart = Math.min(startDayPref, daysInMonth(year, month));
  const currentMonthKey = formatMonthKey(year, month);
  if (day >= clampedStart) {
    return currentMonthKey;
  }
  return shiftMonthKey(currentMonthKey, -1);
}

/** Format `YYYY-MM-DD` (or ISO) as a compact brutalist date heading e.g. `MON · 07 DEC 2026`. */
export function formatDayHeader(dateIso: string): string {
  const { year, month, day } = parseDateKey(dateIso);
  const dt = new Date(year, month - 1, day);
  return `${WEEKDAYS[dt.getDay()]} · ${String(day).padStart(2, '0')} ${SHORT_MONTHS[month - 1].toUpperCase()} ${year}`;
}

export function enumeratePeriodDates(range: PeriodRange): string[] {
  const { year, month, day } = parseDateKey(range.startDate);
  const dates: string[] = [];
  let cursor = new Date(year, month - 1, day);
  while (true) {
    const key = formatDateKey(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate());
    if (key > range.endDate) break;
    dates.push(key);
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
  }
  return dates;
}

export function todayDateKey(now = new Date()): string {
  return formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function formatTimeHM(dateIso: string): string {
  const match = /T(\d{2}:\d{2})/.exec(dateIso);
  if (match) return match[1];
  return '12:00';
}

export function currentTimeHM(now = new Date()): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function buildLocalDateIso(dateKey: string, timeHM: string): string {
  const safeDate = dateKey.slice(0, 10);
  const safeTime = /^\d{2}:\d{2}$/.test(timeHM) ? timeHM : '12:00';
  return `${safeDate}T${safeTime}:00`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const dt = new Date(year, month - 1, day + deltaDays);
  return formatDateKey(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

/** Monday-to-Sunday week range containing `anchorDateKey`. */
export function getWeekRange(anchorDateKey: string): PeriodRange {
  const { year, month, day } = parseDateKey(anchorDateKey);
  const anchor = new Date(year, month - 1, day);
  const mondayOffset = (anchor.getDay() + 6) % 7;
  const startDate = shiftDateKey(anchorDateKey, -mondayOffset);
  const endDate = shiftDateKey(startDate, 6);
  const endExclusive = shiftDateKey(startDate, 7);
  const startParsed = parseDateKey(startDate);
  const endParsed = parseDateKey(endDate);
  return {
    monthKey: formatMonthKey(startParsed.year, startParsed.month),
    startDate,
    endDate,
    startIso: startDate,
    endIsoExclusive: endExclusive,
    label: `${SHORT_MONTHS[startParsed.month - 1]} ${startParsed.day} – ${SHORT_MONTHS[endParsed.month - 1]} ${endParsed.day}`,
    rangeLabel: `${startParsed.year}`,
  };
}

/** Full 12-period annual range for `year` honoring `monthStartDay`. */
export function getYearRange(year: number, monthStartDay = 1): PeriodRange {
  const first = getPeriodRange(formatMonthKey(year, 1), monthStartDay);
  const last = getPeriodRange(formatMonthKey(year, 12), monthStartDay);
  return {
    monthKey: String(year),
    startDate: first.startDate,
    endDate: last.endDate,
    startIso: first.startIso,
    endIsoExclusive: last.endIsoExclusive,
    label: String(year),
    rangeLabel:
      clampMonthStartDay(monthStartDay) === 1
        ? null
        : `${first.startDate} – ${last.endDate}`,
  };
}

export function getCustomDateRange(startDateKey: string, endDateKey: string): PeriodRange {
  const [startDate, endDate] =
    startDateKey <= endDateKey ? [startDateKey, endDateKey] : [endDateKey, startDateKey];
  const endExclusive = shiftDateKey(endDate, 1);
  const s = parseDateKey(startDate);
  const e = parseDateKey(endDate);
  return {
    monthKey: formatMonthKey(s.year, s.month),
    startDate,
    endDate,
    startIso: startDate,
    endIsoExclusive: endExclusive,
    label: `${SHORT_MONTHS[s.month - 1]} ${s.day} – ${SHORT_MONTHS[e.month - 1]} ${e.day}`,
    rangeLabel: s.year === e.year ? String(s.year) : `${s.year}–${e.year}`,
  };
}

export function shortMonthLabel(monthKey: string): string {
  const [, m] = monthKey.split('-').map(Number);
  return (SHORT_MONTHS[m - 1] ?? monthKey).toUpperCase();
}

export function applyCarryOverToSummary(
  summary: { incomeCents: number; expenseCents: number; netCents: number },
  carryOverCents: number,
  carryOverEnabled: boolean,
): { incomeCents: number; expenseCents: number; netCents: number } {
  if (!carryOverEnabled || carryOverCents === 0) {
    return summary;
  }
  const incomeCents = summary.incomeCents + (carryOverCents > 0 ? carryOverCents : 0);
  const expenseCents = summary.expenseCents + (carryOverCents < 0 ? Math.abs(carryOverCents) : 0);
  return {
    incomeCents,
    expenseCents,
    netCents: incomeCents - expenseCents,
  };
}
