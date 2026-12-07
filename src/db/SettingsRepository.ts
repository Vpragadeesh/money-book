import { clampMonthStartDay } from '../lib/periods';
import type { SqlDatabase, StartScreenOption, WeeklyStartDay } from './types';

export const SETTING_KEYS = {
  monthStartDay: 'month_start_day',
  subcategoriesEnabled: 'subcategories_enabled',
  budgetAlertsEnabled: 'budget_alerts_enabled',
  startScreen: 'start_screen',
  weeklyStartDay: 'weekly_start_day',
  carryOverEnabled: 'carry_over_enabled',
} as const;

const VALID_START_SCREENS: StartScreenOption[] = [
  'accounts',
  'daily',
  'calendar',
  'monthly',
  'total',
  'note',
  'stats',
  'budgets',
];

export class SettingsRepository {
  constructor(private readonly db: SqlDatabase) {}

  async get(key: string): Promise<string | null> {
    const row = await this.db.getFirstAsync<{ value: string | null }>(
      'SELECT value FROM settings WHERE key = ?;',
      [key],
    );
    return row?.value ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
      [key, value],
    );
  }

  async getMonthStartDay(): Promise<number> {
    const raw = await this.get(SETTING_KEYS.monthStartDay);
    if (!raw) return 1;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampMonthStartDay(parsed) : 1;
  }

  async setMonthStartDay(day: number): Promise<number> {
    const clamped = clampMonthStartDay(day);
    await this.set(SETTING_KEYS.monthStartDay, String(clamped));
    return clamped;
  }

  async getSubcategoriesEnabled(): Promise<boolean> {
    const raw = await this.get(SETTING_KEYS.subcategoriesEnabled);
    return raw === '1' || raw === 'true';
  }

  async setSubcategoriesEnabled(enabled: boolean): Promise<boolean> {
    await this.set(SETTING_KEYS.subcategoriesEnabled, enabled ? '1' : '0');
    return enabled;
  }

  async getBudgetAlertsEnabled(): Promise<boolean> {
    const raw = await this.get(SETTING_KEYS.budgetAlertsEnabled);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  }

  async setBudgetAlertsEnabled(enabled: boolean): Promise<boolean> {
    await this.set(SETTING_KEYS.budgetAlertsEnabled, enabled ? '1' : '0');
    return enabled;
  }

  async getStartScreen(): Promise<StartScreenOption> {
    const raw = await this.get(SETTING_KEYS.startScreen);
    if (raw && VALID_START_SCREENS.includes(raw as StartScreenOption)) {
      return raw as StartScreenOption;
    }
    return 'accounts';
  }

  async setStartScreen(screen: StartScreenOption): Promise<StartScreenOption> {
    const normalized = VALID_START_SCREENS.includes(screen) ? screen : 'accounts';
    await this.set(SETTING_KEYS.startScreen, normalized);
    return normalized;
  }

  async getWeeklyStartDay(): Promise<WeeklyStartDay> {
    const raw = await this.get(SETTING_KEYS.weeklyStartDay);
    if (!raw) return 0;
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 6) {
      return parsed as WeeklyStartDay;
    }
    return 0;
  }

  async setWeeklyStartDay(day: WeeklyStartDay): Promise<WeeklyStartDay> {
    const normalized = Math.min(6, Math.max(0, Math.trunc(day))) as WeeklyStartDay;
    await this.set(SETTING_KEYS.weeklyStartDay, String(normalized));
    return normalized;
  }

  async getCarryOverEnabled(): Promise<boolean> {
    const raw = await this.get(SETTING_KEYS.carryOverEnabled);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  }

  async setCarryOverEnabled(enabled: boolean): Promise<boolean> {
    await this.set(SETTING_KEYS.carryOverEnabled, enabled ? '1' : '0');
    return enabled;
  }
}
