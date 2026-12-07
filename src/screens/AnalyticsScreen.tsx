import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalButton,
  BrutalCard,
  BrutalDonutChart,
  MoneyText,
} from '../components';
import {
  AnalyticsRepository,
  SettingsRepository,
  type AnalyticsMode,
  type CategoryBreakdownItem,
  type CategoryBreakdownResult,
  type NetCashflowSummary,
  type SqlDatabase,
} from '../db';
import type { DonutSliceInput } from '../lib/donutGeometry';
import {
  formatMonthKey,
  getCustomDateRange,
  getPeriodKeyForDate,
  getPeriodRange,
  getWeekRange,
  getYearRange,
  shiftDateKey,
  shiftMonthKey,
  todayDateKey,
  type PeriodRange,
} from '../lib/periods';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';
import { CustomDateRangeSheet } from './analytics/CustomDateRangeSheet';
import { categorySliceId, RankedCategoryList } from './analytics/RankedCategoryList';
import { CategoryDrillDownScreen } from './CategoryDrillDownScreen';

export interface AnalyticsScreenProps {
  db: SqlDatabase;
}

type PeriodKind = 'weekly' | 'monthly' | 'annual' | 'custom';

export function AnalyticsScreen({ db }: AnalyticsScreenProps) {
  const { colors } = useBrutalTheme();
  const analyticsRepo = useMemo(() => new AnalyticsRepository(db), [db]);
  const settingsRepo = useMemo(() => new SettingsRepository(db), [db]);

  const [periodKind, setPeriodKind] = useState<PeriodKind>('monthly');
  const [mode, setMode] = useState<AnalyticsMode>('expense');
  const [monthStartDay, setMonthStartDay] = useState(1);

  const [weekAnchorDate, setWeekAnchorDate] = useState(() => todayDateKey());
  const [monthKey, setMonthKey] = useState(() =>
    formatMonthKey(new Date().getFullYear(), new Date().getMonth() + 1),
  );
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [customStart, setCustomStart] = useState(() => shiftDateKey(todayDateKey(), -29));
  const [customEnd, setCustomEnd] = useState(() => todayDateKey());
  const [customSheetVisible, setCustomSheetVisible] = useState(false);

  const [breakdown, setBreakdown] = useState<CategoryBreakdownResult>({
    totalCents: 0,
    items: [],
  });
  const [cashflow, setCashflow] = useState<NetCashflowSummary>({
    incomeCents: 0,
    expenseCents: 0,
    netCents: 0,
    incomeCount: 0,
    expenseCount: 0,
  });
  const [selectedSliceId, setSelectedSliceId] = useState<string | null>(null);
  const [drillDownItem, setDrillDownItem] = useState<CategoryBreakdownItem | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Align initial monthKey with configured month_start_day
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const startDay = await settingsRepo.getMonthStartDay();
      if (!cancelled) {
        setMonthStartDay(startDay);
        const currentKey = getPeriodKeyForDate(todayDateKey(), startDay);
        setMonthKey(currentKey);
        setYear(Number(currentKey.slice(0, 4)));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsRepo]);

  const periodRange = useMemo<PeriodRange>(() => {
    switch (periodKind) {
      case 'weekly':
        return getWeekRange(weekAnchorDate);
      case 'monthly':
        return getPeriodRange(monthKey, monthStartDay);
      case 'annual':
        return getYearRange(year, monthStartDay);
      case 'custom':
        return getCustomDateRange(customStart, customEnd);
    }
  }, [periodKind, weekAnchorDate, monthKey, monthStartDay, year, customStart, customEnd]);

  const fetchAnalytics = useCallback(async () => {
    if (mode === 'net') {
      const summary = await analyticsRepo.getNetCashflowSummary(
        periodRange.startIso,
        periodRange.endIsoExclusive,
      );
      return { kind: 'net' as const, summary };
    }
    const result = await analyticsRepo.getCategoryBreakdown(
      periodRange.startIso,
      periodRange.endIsoExclusive,
      mode,
    );
    return { kind: 'breakdown' as const, result };
  }, [analyticsRepo, mode, periodRange]);

  const refreshAnalytics = useCallback(async () => {
    const res = await fetchAnalytics();
    if (res.kind === 'net') {
      setCashflow(res.summary);
    } else {
      setBreakdown(res.result);
    }
  }, [fetchAnalytics]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetchAnalytics();
      if (cancelled) return;
      if (res.kind === 'net') {
        setCashflow(res.summary);
      } else {
        setBreakdown(res.result);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchAnalytics]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAnalytics();
    } finally {
      setRefreshing(false);
    }
  };

  const shiftPeriod = (delta: number) => {
    setSelectedSliceId(null);
    if (periodKind === 'weekly') {
      setWeekAnchorDate((d) => shiftDateKey(d, delta * 7));
    } else if (periodKind === 'monthly') {
      setMonthKey((m) => shiftMonthKey(m, delta));
    } else if (periodKind === 'annual') {
      setYear((y) => y + delta);
    }
  };

  const anchorMonthKey = useMemo(() => {
    if (periodKind === 'monthly') return monthKey;
    if (periodKind === 'annual') return formatMonthKey(year, 12);
    return getPeriodKeyForDate(periodRange.endDate, monthStartDay);
  }, [periodKind, monthKey, year, periodRange.endDate, monthStartDay]);

  if (drillDownItem && (mode === 'expense' || mode === 'income')) {
    return (
      <CategoryDrillDownScreen
        db={db}
        categoryId={drillDownItem.categoryId}
        categoryName={drillDownItem.categoryName}
        categoryIcon={drillDownItem.categoryIcon}
        categoryColor={drillDownItem.categoryColor}
        type={mode}
        periodRange={periodRange}
        anchorMonthKey={anchorMonthKey}
        monthStartDay={monthStartDay}
        onBack={() => setDrillDownItem(null)}
        onDataChanged={refreshAnalytics}
      />
    );
  }

  // Build chart slices + center readout
  const categorySlices: DonutSliceInput[] = breakdown.items.map((item) => ({
    id: categorySliceId(item.categoryId),
    value: item.totalCents,
    color: item.categoryColor,
    label: item.categoryName,
  }));

  const selectedCategory =
    mode !== 'net'
      ? (breakdown.items.find((item) => categorySliceId(item.categoryId) === selectedSliceId) ??
          null)
      : null;

  const netSlices: DonutSliceInput[] = [
    {
      id: 'net-income',
      value: cashflow.incomeCents,
      color: colors.accentIncome,
      label: 'Income',
    },
    {
      id: 'net-expense',
      value: cashflow.expenseCents,
      color: colors.accentExpense,
      label: 'Expense',
    },
  ].filter((s) => s.value > 0);

  const selectedNetSlice = netSlices.find((s) => s.id === selectedSliceId) ?? null;

  const hasData =
    mode === 'net'
      ? cashflow.incomeCents > 0 || cashflow.expenseCents > 0
      : breakdown.items.length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* Top Controls */}
      <View
        style={{
          backgroundColor: colors.bgSurface,
          borderBottomColor: colors.inkPrimary,
          borderBottomWidth: BORDER_WIDTH,
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.md,
          gap: SPACING.sm,
        }}
      >
        {/* Period Controls: Weekly | Monthly | Annual | Custom */}
        <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
          {(['weekly', 'monthly', 'annual', 'custom'] as const).map((kind) => {
            const active = periodKind === kind;
            return (
              <Pressable
                key={kind}
                onPress={() => {
                  setSelectedSliceId(null);
                  setPeriodKind(kind);
                  if (kind === 'custom') {
                    setCustomSheetVisible(true);
                  }
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                testID={`analytics-period-${kind}`}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: active ? colors.accentCta : colors.bgCanvas,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: 11,
                    color: active ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {kind.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Period Navigator / Custom Range Trigger */}
        {periodKind === 'custom' ? (
          <BrutalButton
            label={`RANGE: ${periodRange.startDate} → ${periodRange.endDate}`}
            variant="neutral"
            onPress={() => setCustomSheetVisible(true)}
            testID="analytics-edit-custom-range"
          />
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
            <Pressable
              onPress={() => shiftPeriod(-1)}
              accessibilityRole="button"
              accessibilityLabel="Previous period"
              style={{
                minWidth: MIN_TOUCH_TARGET,
                minHeight: MIN_TOUCH_TARGET,
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: colors.bgCanvas,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>‹</Text>
            </Pressable>

            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.bodyLarge,
                  color: colors.inkPrimary,
                }}
              >
                {periodRange.label}
              </Text>
              {periodRange.rangeLabel ? (
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.monoMedium,
                    fontSize: 10,
                    color: colors.inkPrimary,
                  }}
                >
                  {periodRange.rangeLabel}
                </Text>
              ) : null}
            </View>

            <Pressable
              onPress={() => shiftPeriod(1)}
              accessibilityRole="button"
              accessibilityLabel="Next period"
              style={{
                minWidth: MIN_TOUCH_TARGET,
                minHeight: MIN_TOUCH_TARGET,
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: colors.bgCanvas,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>›</Text>
            </Pressable>
          </View>
        )}

        {/* Mode Toggle: Expense | Income | Net Cashflow */}
        <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
          {(['expense', 'income', 'net'] as const).map((m) => {
            const active = mode === m;
            const activeBg =
              m === 'expense'
                ? colors.accentExpense
                : m === 'income'
                  ? colors.accentIncome
                  : colors.accentTransfer;
            return (
              <Pressable
                key={m}
                onPress={() => {
                  setSelectedSliceId(null);
                  setMode(m);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                testID={`analytics-mode-${m}`}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: active ? activeBg : colors.bgCanvas,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: 11,
                    color: active ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {m === 'net' ? 'NET FLOW' : m.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: SPACING.lg,
          paddingBottom: SPACING.xxl,
          gap: SPACING.md,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.inkPrimary}
          />
        }
      >
        {!hasData ? (
          <BrutalCard testID="analytics-empty-state">
            <View style={{ gap: SPACING.xs }}>
              <BrutalBadge label="NO DATA" variant="secondary" />
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.heading,
                  color: colors.inkPrimary,
                }}
              >
                Nothing recorded for {periodRange.label}
              </Text>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.body,
                  color: colors.inkPrimary,
                }}
              >
                Switch periods above or log entries in the Ledger tab to see your Neo-Brutalist breakdown.
              </Text>
            </View>
          </BrutalCard>
        ) : mode === 'net' ? (
          <>
            <BrutalCard>
              <BrutalDonutChart
                slices={netSlices}
                selectedId={selectedSliceId}
                onSelectSlice={setSelectedSliceId}
                centerTitle={selectedNetSlice ? selectedNetSlice.label : 'NET FLOW'}
                centerCents={selectedNetSlice ? selectedNetSlice.value : cashflow.netCents}
                centerSubtitle={
                  selectedNetSlice
                    ? `${((selectedNetSlice.value / (cashflow.incomeCents + cashflow.expenseCents)) * 100).toFixed(1)}%`
                    : `${cashflow.incomeCount + cashflow.expenseCount} TX`
                }
                testID="analytics-net-donut"
              />
            </BrutalCard>

            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <View style={{ flex: 1 }}>
                <BrutalCard
                  backgroundColor={colors.accentIncome}
                  onPress={() => {
                    setSelectedSliceId(null);
                    setMode('income');
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.caption,
                      color: colors.inkOnAccent,
                    }}
                  >
                    INCOME ({cashflow.incomeCount})
                  </Text>
                  <MoneyText
                    cents={cashflow.incomeCents}
                    style={{ fontSize: FONT_SIZE.bodyLarge, color: colors.inkOnAccent }}
                  />
                </BrutalCard>
              </View>
              <View style={{ flex: 1 }}>
                <BrutalCard
                  backgroundColor={colors.accentExpense}
                  onPress={() => {
                    setSelectedSliceId(null);
                    setMode('expense');
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.caption,
                      color: colors.inkOnAccent,
                    }}
                  >
                    EXPENSE ({cashflow.expenseCount})
                  </Text>
                  <MoneyText
                    cents={cashflow.expenseCents}
                    style={{ fontSize: FONT_SIZE.bodyLarge, color: colors.inkOnAccent }}
                  />
                </BrutalCard>
              </View>
            </View>

            <BrutalCard>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <View>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.caption,
                      color: colors.inkPrimary,
                    }}
                  >
                    NET CASHFLOW
                  </Text>
                  <MoneyText cents={cashflow.netCents} style={{ fontSize: FONT_SIZE.title }} />
                </View>
                {cashflow.incomeCents > 0 ? (
                  <BrutalBadge
                    label={`SAVED ${Math.round(((cashflow.incomeCents - cashflow.expenseCents) / cashflow.incomeCents) * 100)}%`}
                    variant={cashflow.netCents >= 0 ? 'income' : 'expense'}
                  />
                ) : null}
              </View>
            </BrutalCard>
          </>
        ) : (
          <>
            <BrutalCard>
              <View style={{ gap: SPACING.md }}>
                <BrutalDonutChart
                  slices={categorySlices}
                  selectedId={selectedSliceId}
                  onSelectSlice={setSelectedSliceId}
                  centerTitle={selectedCategory ? selectedCategory.categoryName : mode.toUpperCase()}
                  centerCents={
                    selectedCategory ? selectedCategory.totalCents : breakdown.totalCents
                  }
                  centerSubtitle={
                    selectedCategory
                      ? `${selectedCategory.percentage.toFixed(1)}% · ${selectedCategory.transactionCount} TX`
                      : `${breakdown.items.length} CATS`
                  }
                  testID="analytics-category-donut"
                />

                {selectedCategory ? (
                  <BrutalButton
                    label={`VIEW ${selectedCategory.categoryName.toUpperCase()} →`}
                    variant="primary"
                    onPress={() => setDrillDownItem(selectedCategory)}
                    testID="analytics-slice-drilldown-button"
                  />
                ) : (
                  <Text
                    style={{
                      textAlign: 'center',
                      fontFamily: FONT_FAMILY.uiMedium,
                      fontSize: FONT_SIZE.caption,
                      color: colors.inkPrimary,
                    }}
                  >
                    Tap any slice to highlight or tap a category below to drill down.
                  </Text>
                )}
              </View>
            </BrutalCard>

            <RankedCategoryList
              items={breakdown.items}
              selectedSliceId={selectedSliceId}
              onSelectCategory={(item) => setDrillDownItem(item)}
            />
          </>
        )}
      </ScrollView>

      <CustomDateRangeSheet
        visible={customSheetVisible}
        onClose={() => setCustomSheetVisible(false)}
        initialStartDate={customStart}
        initialEndDate={customEnd}
        onConfirm={(nextStart, nextEnd) => {
          setCustomStart(nextStart);
          setCustomEnd(nextEnd);
          setPeriodKind('custom');
        }}
      />
    </View>
  );
}
