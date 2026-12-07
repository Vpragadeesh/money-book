import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalButton,
  BrutalCard,
  MoneyText,
  useBrutalToast,
} from '../components';
import {
  BudgetRepository,
  CategoryRepository,
  SettingsRepository,
  type BudgetProgress,
  type Category,
  type MonthlyBudgetsOverview,
  type SqlDatabase,
} from '../db';
import { categoryGlyph } from '../lib/categoryIcons';
import { formatCents } from '../lib/money';
import {
  formatMonthKey,
  getPeriodKeyForDate,
  getPeriodRange,
  shiftMonthKey,
  todayDateKey,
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
import { EditBudgetsSheet } from './budgets/EditBudgetsSheet';

export interface BudgetsScreenProps {
  db: SqlDatabase;
}

function BudgetProgressCard({
  budget,
  remainingDays,
  isOverall = false,
}: {
  budget: BudgetProgress;
  remainingDays: number;
  isOverall?: boolean;
}) {
  const { colors } = useBrutalTheme();

  const barColor =
    budget.threshold === 'over'
      ? colors.accentExpense
      : budget.threshold === 'warning'
        ? colors.accentCta
        : colors.accentIncome;

  const fillWidth = `${Math.min(100, Math.max(0, budget.percentUsed))}%` as const;

  return (
    <BrutalCard testID={`budget-card-${budget.categoryId ?? 'overall'}`}>
      <View style={{ gap: SPACING.sm }}>
        {/* Header Row */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: SPACING.sm,
          }}
        >
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
            {!isOverall ? (
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderWidth: 2,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.sm,
                  backgroundColor: budget.categoryColor ?? colors.bgCanvas,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    color: budget.categoryColor ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {categoryGlyph(budget.categoryIcon)}
                </Text>
              </View>
            ) : null}
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: isOverall ? FONT_SIZE.heading : FONT_SIZE.bodyLarge,
                color: colors.inkPrimary,
              }}
            >
              {isOverall ? 'OVERALL MONTHLY BUDGET' : budget.categoryName}
            </Text>
          </View>

          {budget.threshold === 'over' ? (
            <View
              style={{
                paddingHorizontal: SPACING.sm,
                paddingVertical: 3,
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.sm,
                backgroundColor: colors.accentExpense,
                transform: [{ rotate: '-5deg' }],
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: 10,
                  color: colors.inkOnAccent,
                }}
              >
                OVER BUDGET
              </Text>
            </View>
          ) : budget.threshold === 'warning' ? (
            <BrutalBadge label="NEARING LIMIT" variant="cta" />
          ) : (
            <BrutalBadge label={`${budget.percentUsed}% USED`} variant="income" />
          )}
        </View>

        {/* Chunky Progress Bar */}
        <View
          style={{
            height: 20,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.sm,
            backgroundColor: colors.bgCanvas,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: fillWidth,
              height: '100%',
              backgroundColor: barColor,
              borderRightWidth: budget.percentUsed > 0 && budget.percentUsed < 100 ? 2 : 0,
              borderRightColor: colors.inkPrimary,
            }}
          />
        </View>

        {/* Spent / Limit & Remaining */}
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: SPACING.sm,
          }}
        >
          <View>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: 10,
                color: colors.inkPrimary,
              }}
            >
              SPENT / LIMIT
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.monoBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              {`${formatCents(budget.spentCents)} / ${formatCents(budget.limitCents)}`}
            </Text>
          </View>

          <View style={{ alignItems: 'flex-end' }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: 10,
                color: colors.inkPrimary,
              }}
            >
              {budget.remainingCents >= 0 ? 'REMAINING' : 'EXCEEDED BY'}
            </Text>
            <MoneyText
              cents={Math.abs(budget.remainingCents)}
              style={{
                fontSize: FONT_SIZE.body,
                color:
                  budget.remainingCents < 0 ? colors.accentExpense : colors.inkPrimary,
              }}
            />
          </View>
        </View>

        {/* Daily Burn Rate */}
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingTop: SPACING.xs,
            borderTopWidth: 2,
            borderTopColor: colors.inkPrimary,
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.monoMedium,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            {`${budget.percentUsed}% used · ${remainingDays}d left`}
          </Text>
          <Text
            style={{
              fontFamily: FONT_FAMILY.monoBold,
              fontSize: FONT_SIZE.caption,
              color:
                budget.remainingCents < 0 ? colors.accentExpense : colors.inkPrimary,
            }}
          >
            {budget.remainingCents <= 0
              ? 'Burn cap: 0.00/day'
              : remainingDays > 0
                ? `Daily cap: ${formatCents(budget.recommendedDailyCents)}/day`
                : 'Cycle ended'}
          </Text>
        </View>
      </View>
    </BrutalCard>
  );
}

export function BudgetsScreen({ db }: BudgetsScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const budgetRepo = useMemo(() => new BudgetRepository(db), [db]);
  const categoryRepo = useMemo(() => new CategoryRepository(db), [db]);
  const settingsRepo = useMemo(() => new SettingsRepository(db), [db]);

  const [monthStartDay, setMonthStartDay] = useState(1);
  const [monthKey, setMonthKey] = useState(() =>
    formatMonthKey(new Date().getFullYear(), new Date().getMonth() + 1),
  );
  const [overview, setOverview] = useState<MonthlyBudgetsOverview>({
    monthKey: formatMonthKey(new Date().getFullYear(), new Date().getMonth() + 1),
    totalDays: 31,
    remainingDays: 0,
    overall: null,
    categories: [],
  });
  const [expenseCategories, setExpenseCategories] = useState<Category[]>([]);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editSheetVisible, setEditSheetVisible] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [startDay, alerts] = await Promise.all([
        settingsRepo.getMonthStartDay(),
        settingsRepo.getBudgetAlertsEnabled(),
      ]);
      if (!cancelled) {
        setMonthStartDay(startDay);
        setAlertsEnabled(alerts);
        setMonthKey(getPeriodKeyForDate(todayDateKey(), startDay));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsRepo]);

  const fetchBudgets = useCallback(async () => {
    const [loadedOverview, cats] = await Promise.all([
      budgetRepo.getMonthlyBudgetsProgress(monthKey, { monthStartDay }),
      categoryRepo.listCategories({ type: 'expense', includeSubcategories: false }),
    ]);
    return { loadedOverview, cats };
  }, [budgetRepo, categoryRepo, monthKey, monthStartDay]);

  const refreshBudgets = useCallback(async () => {
    const { loadedOverview, cats } = await fetchBudgets();
    setOverview(loadedOverview);
    setExpenseCategories(cats);
  }, [fetchBudgets]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { loadedOverview, cats } = await fetchBudgets();
      if (!cancelled) {
        setOverview(loadedOverview);
        setExpenseCategories(cats);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchBudgets]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshBudgets();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopyPrevMonth = async () => {
    const result = await budgetRepo.copyFromPreviousMonth(monthKey);
    if (result.copiedCount === 0) {
      showToast('No budgets found in previous month', { variant: 'neutral' });
    } else {
      showToast(`Copied ${result.copiedCount} budget(s) from previous month`, {
        variant: 'income',
      });
      await refreshBudgets();
    }
  };

  const handleToggleAlerts = async () => {
    const next = await settingsRepo.setBudgetAlertsEnabled(!alertsEnabled);
    setAlertsEnabled(next);
    showToast(next ? 'Budget threshold alerts ON' : 'Budget threshold alerts OFF', {
      variant: 'cta',
    });
  };

  const periodRange = useMemo(
    () => getPeriodRange(monthKey, monthStartDay),
    [monthKey, monthStartDay],
  );

  const hasAnyBudget = overview.overall !== null || overview.categories.length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* Top Month & Controls Bar */}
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
          <Pressable
            onPress={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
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
            onPress={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            accessibilityRole="button"
            accessibilityLabel="Next month"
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

          <Pressable
            onPress={handleToggleAlerts}
            accessibilityRole="switch"
            accessibilityState={{ checked: alertsEnabled }}
            testID="budget-alerts-toggle"
            style={{
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.sm,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: alertsEnabled ? colors.accentIncome : colors.bgCanvas,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: 10,
                color: alertsEnabled ? colors.inkOnAccent : colors.inkPrimary,
              }}
            >
              {alertsEnabled ? 'ALERTS ON' : 'ALERTS OFF'}
            </Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label="EDIT BUDGETS"
              variant="primary"
              onPress={() => setEditSheetVisible(true)}
              testID="edit-budgets-button"
            />
          </View>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label="COPY PREV MONTH"
              variant="neutral"
              onPress={handleCopyPrevMonth}
              testID="copy-prev-budgets-button"
            />
          </View>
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
        {!hasAnyBudget ? (
          <BrutalCard>
            <View style={{ gap: SPACING.xs }}>
              <BrutalBadge label="NO BUDGETS SET" variant="secondary" />
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.heading,
                  color: colors.inkPrimary,
                }}
              >
                Take control of {periodRange.label}
              </Text>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.body,
                  color: colors.inkPrimary,
                }}
              >
                Tap EDIT BUDGETS above to set a monthly spending cap and per-category targets, or COPY PREV MONTH to roll over last month.
              </Text>
            </View>
          </BrutalCard>
        ) : (
          <>
            {overview.overall ? (
              <BudgetProgressCard
                budget={overview.overall}
                remainingDays={overview.remainingDays}
                isOverall
              />
            ) : null}

            {overview.categories.map((catBudget) => (
              <BudgetProgressCard
                key={catBudget.id}
                budget={catBudget}
                remainingDays={overview.remainingDays}
              />
            ))}
          </>
        )}
      </ScrollView>

      <EditBudgetsSheet
        visible={editSheetVisible}
        onClose={() => setEditSheetVisible(false)}
        monthKey={monthKey}
        monthLabel={periodRange.label}
        overallBudget={overview.overall}
        categoryBudgets={overview.categories}
        expenseCategories={expenseCategories}
        budgetRepo={budgetRepo}
        onSaved={refreshBudgets}
      />
    </View>
  );
}
