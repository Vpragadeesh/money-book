import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, FlatList, RefreshControl, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalBarChart,
  BrutalCard,
  BrutalSurface,
  MoneyText,
} from '../components';
import {
  AnalyticsRepository,
  type CategoryMonthlyTrendPoint,
  type CategoryType,
  type SqlDatabase,
  type TransactionWithDetails,
} from '../db';
import { categoryGlyph } from '../lib/categoryIcons';
import type { PeriodRange } from '../lib/periods';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';
import { TransactionComposerScreen } from './TransactionComposerScreen';

export interface CategoryDrillDownScreenProps {
  db: SqlDatabase;
  categoryId: number | null;
  categoryName: string;
  categoryIcon: string | null;
  categoryColor: string;
  type: CategoryType;
  periodRange: PeriodRange;
  anchorMonthKey: string;
  monthStartDay: number;
  onBack: () => void;
  onDataChanged?: () => void;
}

export function CategoryDrillDownScreen({
  db,
  categoryId,
  categoryName,
  categoryIcon,
  categoryColor,
  type,
  periodRange,
  anchorMonthKey,
  monthStartDay,
  onBack,
  onDataChanged,
}: CategoryDrillDownScreenProps) {
  const { colors } = useBrutalTheme();
  const analyticsRepo = useMemo(() => new AnalyticsRepository(db), [db]);

  const [trend, setTrend] = useState<CategoryMonthlyTrendPoint[]>([]);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(anchorMonthKey);
  const [transactions, setTransactions] = useState<TransactionWithDetails[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionWithDetails | null>(null);

  const fetchData = useCallback(async () => {
    const [loadedTrend, loadedTxs] = await Promise.all([
      analyticsRepo.getCategorySixMonthTrend(categoryId, type, anchorMonthKey, monthStartDay),
      analyticsRepo.listCategoryTransactions(
        categoryId,
        type,
        periodRange.startIso,
        periodRange.endIsoExclusive,
      ),
    ]);
    return { loadedTrend, loadedTxs };
  }, [analyticsRepo, categoryId, type, anchorMonthKey, monthStartDay, periodRange]);

  const refreshData = useCallback(async () => {
    const { loadedTrend, loadedTxs } = await fetchData();
    setTrend(loadedTrend);
    setTransactions(loadedTxs);
  }, [fetchData]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { loadedTrend, loadedTxs } = await fetchData();
      if (!cancelled) {
        setTrend(loadedTrend);
        setTransactions(loadedTxs);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchData]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
    } finally {
      setRefreshing(false);
    }
  };

  const selectedPoint = trend.find((p) => p.monthKey === selectedMonthKey) ?? trend[trend.length - 1];
  const periodTotalCents = useMemo(
    () => transactions.reduce((sum, tx) => sum + tx.amountCents, 0),
    [transactions],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* Top Bar */}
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
        <BrutalSurface onPress={onBack} accessibilityLabel="Back to analytics">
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

        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text
            numberOfLines={1}
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.heading,
              color: colors.inkPrimary,
            }}
          >
            {categoryName}
          </Text>
          <Text
            style={{
              fontFamily: FONT_FAMILY.monoMedium,
              fontSize: 10,
              color: colors.inkPrimary,
            }}
          >
            {periodRange.label}
          </Text>
        </View>

        <View
          style={{
            width: MIN_TOUCH_TARGET,
            height: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: categoryColor,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.bodyLarge,
              color: colors.inkOnAccent,
            }}
          >
            {categoryGlyph(categoryIcon)}
          </Text>
        </View>
      </View>

      <FlatList
        data={transactions}
        keyExtractor={(item) => String(item.id)}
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
        ListHeaderComponent={
          <View style={{ gap: SPACING.md }}>
            {/* Period Total Card */}
            <BrutalCard>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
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
                    {`${periodRange.label.toUpperCase()} TOTAL`}
                  </Text>
                  <MoneyText cents={periodTotalCents} style={{ fontSize: FONT_SIZE.title }} />
                </View>
                <BrutalBadge label={`${transactions.length} TX`} variant={type} />
              </View>
            </BrutalCard>

            {/* 6-Month Bar Chart Trend */}
            <BrutalCard>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: SPACING.xs,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.body,
                    color: colors.inkPrimary,
                  }}
                >
                  6-MONTH TREND
                </Text>
                {selectedPoint ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.monoBold,
                        fontSize: FONT_SIZE.caption,
                        color: colors.inkPrimary,
                      }}
                    >
                      {selectedPoint.monthKey}:
                    </Text>
                    <MoneyText
                      cents={selectedPoint.totalCents}
                      style={{ fontSize: FONT_SIZE.caption }}
                    />
                  </View>
                ) : null}
              </View>

              <BrutalBarChart
                points={trend.map((p) => ({
                  key: p.monthKey,
                  label: p.label,
                  valueCents: p.totalCents,
                  color: categoryColor,
                }))}
                selectedKey={selectedMonthKey}
                onSelectBar={setSelectedMonthKey}
                testID="category-six-month-bar-chart"
              />
            </BrutalCard>

            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.heading,
                color: colors.inkPrimary,
              }}
            >
              Transactions
            </Text>
          </View>
        }
        ListEmptyComponent={
          <BrutalCard>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              No transactions in this category for {periodRange.label}.
            </Text>
          </BrutalCard>
        }
        renderItem={({ item }) => (
          <BrutalCard onPress={() => setEditingTx(item)}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: SPACING.sm,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.body,
                    color: colors.inkPrimary,
                  }}
                >
                  {item.note?.trim() || item.categoryName || item.accountName}
                </Text>
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.monoMedium,
                    fontSize: FONT_SIZE.caption,
                    color: colors.inkPrimary,
                  }}
                >
                  {`${item.dateIso.slice(0, 10)} · ${item.accountName}`}
                </Text>
              </View>

              <MoneyText cents={item.amountCents} style={{ fontSize: FONT_SIZE.bodyLarge }} />
            </View>
          </BrutalCard>
        )}
      />

      <TransactionComposerScreen
        visible={editingTx !== null}
        onClose={() => setEditingTx(null)}
        db={db}
        editingTransaction={editingTx}
        onSaved={async () => {
          await refreshData();
          onDataChanged?.();
        }}
      />
    </View>
  );
}
