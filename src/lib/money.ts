/**
 * Integer-cents money helpers.
 *
 * All persisted amounts are integer minor units (cents/paise) — never floats
 * (Phase 1 §3, Phase 2 §2). Parsing operates on the decimal string parts so
 * no binary floating-point error can enter a stored value.
 */

/** Format integer cents as a grouped decimal string, e.g. 123456 -> "1,234.56", -500 -> "-5.00". */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`formatCents expects a safe integer, got ${cents}`);
  }
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}${grouped}.${fraction}`;
}

/**
 * Parse a user-typed decimal string into integer cents without floats.
 * Accepts "12", "12.3", "12.34", "-5.00", "1,234.56".
 * Rejects >2 fraction digits, non-numeric input, and unsafe magnitudes.
 */
export function parseCents(input: string): number {
  const cleaned = input.trim().replace(/,/g, '');
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid amount: ${JSON.stringify(input)}`);
  }
  const [, sign, wholePart, fractionPart = ''] = match;
  const cents = Number(wholePart) * 100 + Number(fractionPart.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Amount out of range: ${JSON.stringify(input)}`);
  }
  return sign === '-' ? -cents : cents;
}
