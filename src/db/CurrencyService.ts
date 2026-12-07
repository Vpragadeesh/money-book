import {
  convertCents,
  DEFAULT_BASE_CURRENCY,
  DEFAULT_EXCHANGE_RATES,
  normalizeCurrencyCode,
  type CurrencyRateMap,
} from '../lib/currency';
import { SettingsRepository } from './SettingsRepository';
import type { SqlDatabase } from './types';

export const CURRENCY_SETTING_KEYS = {
  baseCurrency: 'base_currency',
  exchangeRatesJson: 'exchange_rates_json',
} as const;

export interface CurrencyConfig {
  baseCurrency: string;
  rates: CurrencyRateMap;
}

export class CurrencyService {
  private readonly settings: SettingsRepository;

  constructor(private readonly db: SqlDatabase) {
    this.settings = new SettingsRepository(db);
  }

  async getConfig(): Promise<CurrencyConfig> {
    const [rawBase, rawRates] = await Promise.all([
      this.settings.get(CURRENCY_SETTING_KEYS.baseCurrency),
      this.settings.get(CURRENCY_SETTING_KEYS.exchangeRatesJson),
    ]);

    const baseCurrency = rawBase ? normalizeCurrencyCode(rawBase) : DEFAULT_BASE_CURRENCY;
    let rates: CurrencyRateMap = { ...DEFAULT_EXCHANGE_RATES };
    if (rawRates) {
      try {
        const parsed = JSON.parse(rawRates) as Record<string, unknown>;
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
            rates[normalizeCurrencyCode(key)] = value;
          }
        }
      } catch {
        rates = { ...DEFAULT_EXCHANGE_RATES };
      }
    }

    return { baseCurrency, rates };
  }

  async setBaseCurrency(code: string): Promise<string> {
    const normalized = normalizeCurrencyCode(code);
    await this.settings.set(CURRENCY_SETTING_KEYS.baseCurrency, normalized);
    return normalized;
  }

  async setExchangeRate(currency: string, rate: number): Promise<CurrencyRateMap> {
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error(`Exchange rate must be positive, got ${rate}`);
    }
    const normalized = normalizeCurrencyCode(currency);
    const { rates } = await this.getConfig();
    const nextRates: CurrencyRateMap = { ...rates, [normalized]: rate };
    await this.settings.set(
      CURRENCY_SETTING_KEYS.exchangeRatesJson,
      JSON.stringify(nextRates),
    );
    return nextRates;
  }

  async convertToBase(amountCents: number, fromCurrency: string): Promise<number> {
    const { baseCurrency, rates } = await this.getConfig();
    return convertCents(amountCents, fromCurrency, baseCurrency, rates);
  }
}
