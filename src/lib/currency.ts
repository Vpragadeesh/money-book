import { formatCents } from './money';

export interface CurrencyRateMap {
  /** Exchange value of 1 unit of `<CODE>` in `baseCurrency` (e.g. `{ USD: 84.5 }` when base is `INR`). */
  [currencyCode: string]: number;
}

export const SUPPORTED_CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'AUD',
  'CAD',
  'SGD',
] as const;

export const DEFAULT_BASE_CURRENCY = 'INR';

export const DEFAULT_EXCHANGE_RATES: CurrencyRateMap = {
  INR: 1,
  USD: 84.5,
  EUR: 91.2,
  GBP: 107.0,
  JPY: 0.56,
  AUD: 54.8,
  CAD: 60.2,
  SGD: 63.0,
};

export function normalizeCurrencyCode(code: string): string {
  return code.trim().toUpperCase() || DEFAULT_BASE_CURRENCY;
}

/**
 * Convert `amountCents` from `fromCurrency` to `toCurrency` using `ratesToBase`
 * (where each entry represents units of an anchor currency per 1 unit of key currency).
 * Returns an exact safe integer in minor units.
 */
export function convertCents(
  amountCents: number,
  fromCurrency: string,
  toCurrency: string,
  rates: CurrencyRateMap,
): number {
  if (!Number.isSafeInteger(amountCents)) {
    throw new Error(`convertCents expects safe integer, got ${amountCents}`);
  }
  const from = normalizeCurrencyCode(fromCurrency);
  const to = normalizeCurrencyCode(toCurrency);
  if (from === to || amountCents === 0) return amountCents;

  const fromRate = rates[from] ?? 1;
  const toRate = rates[to] ?? 1;
  if (fromRate <= 0 || toRate <= 0) {
    throw new Error(`Invalid exchange rate for ${from} -> ${to}`);
  }

  const ratio = fromRate / toRate;
  const converted = Math.round(amountCents * ratio);
  return Object.is(converted, -0) ? 0 : converted;
}

export function formatMoneyWithCurrency(cents: number, currency: string): string {
  return `${normalizeCurrencyCode(currency)} ${formatCents(cents)}`;
}
