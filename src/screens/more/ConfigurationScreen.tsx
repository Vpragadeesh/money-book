import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalCard,
  BrutalSurface,
  useBrutalToast,
} from '../../components';
import {
  CurrencyService,
  SettingsRepository,
  type CategoryType,
  type SqlDatabase,
  type StartScreenOption,
  type WeeklyStartDay,
} from '../../db';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from '../../theme/tokens';
import { CategoryManagerScreen } from '../CategoryManagerScreen';
import { CurrencySettingsScreen } from './CurrencySettingsScreen';
import { RecurringManagerScreen } from './RecurringManagerScreen';
import { TagSettingsScreen } from './TagSettingsScreen';

export interface ConfigurationScreenProps {
  db: SqlDatabase;
  onBack: () => void;
  onOpenBudgets?: () => void;
  onSettingsChanged?: () => void;
}

type ConfigSubRoute = 'main' | 'income_cats' | 'expense_cats' | 'tags' | 'repeat' | 'currency';

const WEEKDAY_NAMES: { value: WeeklyStartDay; label: string }[] = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

const START_SCREEN_OPTIONS: { value: StartScreenOption; label: string }[] = [
  { value: 'accounts', label: 'Accounts' },
  { value: 'daily', label: 'Ledger · Daily' },
  { value: 'calendar', label: 'Ledger · Calendar' },
  { value: 'monthly', label: 'Ledger · Monthly' },
  { value: 'total', label: 'Ledger · Total' },
  { value: 'note', label: 'Ledger · Note' },
  { value: 'stats', label: 'Stats' },
  { value: 'budgets', label: 'Budgets' },
];

export function ConfigurationScreen({
  db,
  onBack,
  onOpenBudgets,
  onSettingsChanged,
}: ConfigurationScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const settingsRepo = useMemo(() => new SettingsRepository(db), [db]);
  const currencyService = useMemo(() => new CurrencyService(db), [db]);

  const [subRoute, setSubRoute] = useState<ConfigSubRoute>('main');
  const [subcategoriesEnabled, setSubcategoriesEnabled] = useState(false);
  const [baseCurrency, setBaseCurrency] = useState('INR');
  const [rateCount, setRateCount] = useState(0);
  const [startScreen, setStartScreen] = useState<StartScreenOption>('accounts');
  const [monthStartDay, setMonthStartDay] = useState(1);
  const [weeklyStartDay, setWeeklyStartDay] = useState<WeeklyStartDay>(0);
  const [carryOverEnabled, setCarryOverEnabled] = useState(false);

  const [pickerSheet, setPickerSheet] = useState<'start_screen' | 'month_day' | 'week_day' | null>(
    null,
  );

  const loadConfig = useCallback(async () => {
    const [subs, curr, start, mDay, wDay, carry] = await Promise.all([
      settingsRepo.getSubcategoriesEnabled(),
      currencyService.getConfig(),
      settingsRepo.getStartScreen(),
      settingsRepo.getMonthStartDay(),
      settingsRepo.getWeeklyStartDay(),
      settingsRepo.getCarryOverEnabled(),
    ]);
    setSubcategoriesEnabled(subs);
    setBaseCurrency(curr.baseCurrency);
    setRateCount(Object.keys(curr.rates).length);
    setStartScreen(start);
    setMonthStartDay(mDay);
    setWeeklyStartDay(wDay);
    setCarryOverEnabled(carry);
  }, [settingsRepo, currencyService]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [subs, curr, start, mDay, wDay, carry] = await Promise.all([
        settingsRepo.getSubcategoriesEnabled(),
        currencyService.getConfig(),
        settingsRepo.getStartScreen(),
        settingsRepo.getMonthStartDay(),
        settingsRepo.getWeeklyStartDay(),
        settingsRepo.getCarryOverEnabled(),
      ]);
      if (!cancelled) {
        setSubcategoriesEnabled(subs);
        setBaseCurrency(curr.baseCurrency);
        setRateCount(Object.keys(curr.rates).length);
        setStartScreen(start);
        setMonthStartDay(mDay);
        setWeeklyStartDay(wDay);
        setCarryOverEnabled(carry);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsRepo, currencyService, subRoute]);

  useEffect(() => {
    if (subRoute !== 'main') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [subRoute, onBack]);

  if (subRoute === 'income_cats' || subRoute === 'expense_cats') {
    const initialType: CategoryType = subRoute === 'income_cats' ? 'income' : 'expense';
    return (
      <CategoryManagerScreen
        db={db}
        initialType={initialType}
        onBack={() => setSubRoute('main')}
        onChanged={() => {
          loadConfig().catch(() => undefined);
          onSettingsChanged?.();
        }}
      />
    );
  }
  if (subRoute === 'tags') {
    return (
      <TagSettingsScreen
        db={db}
        onBack={() => setSubRoute('main')}
        onChanged={onSettingsChanged}
      />
    );
  }
  if (subRoute === 'repeat') {
    return <RecurringManagerScreen db={db} onBack={() => setSubRoute('main')} />;
  }
  if (subRoute === 'currency') {
    return (
      <CurrencySettingsScreen
        db={db}
        onBack={() => setSubRoute('main')}
      />
    );
  }

  const toggleSubcategories = async () => {
    const next = await settingsRepo.setSubcategoriesEnabled(!subcategoriesEnabled);
    setSubcategoriesEnabled(next);
    onSettingsChanged?.();
    showToast(next ? 'Subcategory enabled' : 'Subcategory disabled', { variant: 'cta' });
  };

  const toggleCarryOver = async () => {
    const next = await settingsRepo.setCarryOverEnabled(!carryOverEnabled);
    setCarryOverEnabled(next);
    onSettingsChanged?.();
    showToast(next ? 'Carry-over enabled in Daily ledger' : 'Carry-over disabled', {
      variant: 'cta',
    });
  };

  const renderSettingRow = (
    title: string,
    valueLabel: string | null,
    onPress: () => void,
    testID: string,
  ) => (
    <BrutalCard key={testID} onPress={onPress} testID={testID}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: SPACING.sm,
        }}
      >
        <Text
          style={{
            flex: 1,
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.body,
            color: colors.inkPrimary,
          }}
        >
          {title}
        </Text>
        {valueLabel !== null ? (
          <BrutalBadge
            label={valueLabel}
            variant={valueLabel === 'ON' ? 'income' : valueLabel === 'OFF' ? 'neutral' : 'cta'}
          />
        ) : (
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.body,
              color: colors.inkPrimary,
            }}
          >
            ›
          </Text>
        )}
      </View>
    </BrutalCard>
  );

  const startScreenLabel =
    START_SCREEN_OPTIONS.find((o) => o.value === startScreen)?.label ?? 'Accounts';
  const weeklyStartLabel =
    WEEKDAY_NAMES.find((d) => d.value === weeklyStartDay)?.label ?? 'Sunday';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.md,
          backgroundColor: colors.bgSurface,
          borderBottomColor: colors.inkPrimary,
          borderBottomWidth: BORDER_WIDTH,
          gap: SPACING.sm,
        }}
      >
        <BrutalSurface onPress={onBack} accessibilityLabel="Back">
          <Text
            style={{
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.md,
              lineHeight: MIN_TOUCH_TARGET,
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.body,
              color: colors.inkPrimary,
            }}
          >
            ← BACK
          </Text>
        </BrutalSurface>

        <Text
          style={{
            flex: 1,
            textAlign: 'center',
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.heading,
            color: colors.inkPrimary,
          }}
        >
          Configuration
        </Text>

        <View style={{ width: MIN_TOUCH_TARGET }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.sm, paddingBottom: SPACING.xxl }}
      >
        <Text
          style={{
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.caption,
            color: colors.inkPrimary,
            marginBottom: 2,
          }}
        >
          CATEGORY / REPEAT
        </Text>

        {renderSettingRow(
          'Income Category Setting',
          null,
          () => setSubRoute('income_cats'),
          'config-income-categories',
        )}
        {renderSettingRow(
          'Expenses Category Setting',
          null,
          () => setSubRoute('expense_cats'),
          'config-expense-categories',
        )}
        {renderSettingRow(
          'Subcategory',
          subcategoriesEnabled ? 'ON' : 'OFF',
          toggleSubcategories,
          'config-subcategory-toggle',
        )}
        {renderSettingRow(
          'Budget Setting',
          null,
          () => {
            if (onOpenBudgets) {
              onOpenBudgets();
            } else {
              showToast('Open Budgets tab from bottom navigation', { variant: 'neutral' });
            }
          },
          'config-budget-setting',
        )}
        {renderSettingRow('Tag Settings', null, () => setSubRoute('tags'), 'config-tag-settings')}
        {renderSettingRow('Repeat Setting', null, () => setSubRoute('repeat'), 'config-repeat-setting')}

        <Text
          style={{
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.caption,
            color: colors.inkPrimary,
            marginTop: SPACING.md,
            marginBottom: 2,
          }}
        >
          CONFIGURATION
        </Text>

        {renderSettingRow(
          'Main Currency Setting',
          baseCurrency,
          () => setSubRoute('currency'),
          'config-main-currency',
        )}
        {renderSettingRow(
          'Sub Currency Setting',
          `${rateCount} RATES`,
          () => setSubRoute('currency'),
          'config-sub-currency',
        )}
        {renderSettingRow(
          'Start Screen',
          startScreenLabel,
          () => setPickerSheet('start_screen'),
          'config-start-screen',
        )}
        {renderSettingRow(
          'Monthly Start Date',
          `Every ${monthStartDay}`,
          () => setPickerSheet('month_day'),
          'config-monthly-start-date',
        )}
        {renderSettingRow(
          'Weekly Start Day',
          weeklyStartLabel,
          () => setPickerSheet('week_day'),
          'config-weekly-start-day',
        )}
        {renderSettingRow(
          'Carry-over Setting',
          carryOverEnabled ? 'ON' : 'OFF',
          toggleCarryOver,
          'config-carry-over-toggle',
        )}
      </ScrollView>

      {/* Start Screen Picker */}
      <BrutalBottomSheet
        visible={pickerSheet === 'start_screen'}
        onClose={() => setPickerSheet(null)}
        title="Start Screen"
        testID="config-start-screen-sheet"
      >
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: SPACING.xs }}>
          {START_SCREEN_OPTIONS.map((opt) => {
            const selected = opt.value === startScreen;
            return (
              <BrutalCard
                key={opt.value}
                onPress={async () => {
                  const saved = await settingsRepo.setStartScreen(opt.value);
                  setStartScreen(saved);
                  onSettingsChanged?.();
                  setPickerSheet(null);
                  showToast(`Start screen: ${opt.label}`, { variant: 'cta' });
                }}
                backgroundColor={selected ? colors.accentCta : colors.bgSurface}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.body,
                    color: selected ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {opt.label}
                </Text>
              </BrutalCard>
            );
          })}
        </ScrollView>
      </BrutalBottomSheet>

      {/* Monthly Start Date Picker */}
      <BrutalBottomSheet
        visible={pickerSheet === 'month_day'}
        onClose={() => setPickerSheet(null)}
        title="Monthly Start Date"
        testID="config-month-day-sheet"
      >
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: SPACING.md }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
              const selected = day === monthStartDay;
              return (
                <Pressable
                  key={day}
                  onPress={async () => {
                    const saved = await settingsRepo.setMonthStartDay(day);
                    setMonthStartDay(saved);
                    onSettingsChanged?.();
                    setPickerSheet(null);
                    showToast(`Monthly start date: Every ${saved}`, { variant: 'cta' });
                  }}
                  style={{
                    minWidth: MIN_TOUCH_TARGET,
                    minHeight: MIN_TOUCH_TARGET,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.sm,
                    backgroundColor: selected ? colors.accentCta : colors.bgSurface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: FONT_SIZE.body,
                      color: selected ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </BrutalBottomSheet>

      {/* Weekly Start Day Picker */}
      <BrutalBottomSheet
        visible={pickerSheet === 'week_day'}
        onClose={() => setPickerSheet(null)}
        title="Weekly Start Day"
        testID="config-week-day-sheet"
      >
        <View style={{ gap: SPACING.xs }}>
          {WEEKDAY_NAMES.map((day) => {
            const selected = day.value === weeklyStartDay;
            return (
              <BrutalCard
                key={day.value}
                onPress={async () => {
                  const saved = await settingsRepo.setWeeklyStartDay(day.value);
                  setWeeklyStartDay(saved);
                  onSettingsChanged?.();
                  setPickerSheet(null);
                  showToast(`Weekly start day: ${day.label}`, { variant: 'cta' });
                }}
                backgroundColor={selected ? colors.accentCta : colors.bgSurface}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.body,
                    color: selected ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {day.label}
                </Text>
              </BrutalCard>
            );
          })}
        </View>
      </BrutalBottomSheet>
    </View>
  );
}
