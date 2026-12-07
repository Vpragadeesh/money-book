import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalCard,
  MoneyText,
} from '../../components';
import type { DailyTotal, TransactionWithDetails, WeeklyStartDay } from '../../db';
import { formatCents } from '../../lib/money';
import {
  enumeratePeriodDates,
  formatDayHeader,
  parseDateKey,
  type PeriodRange,
} from '../../lib/periods';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../../theme/tokens';

export interface CalendarViewProps {
  periodRange: PeriodRange;
  dailyTotals: DailyTotal[];
  transactions: TransactionWithDetails[];
  weeklyStartDay?: WeeklyStartDay;
  refreshing: boolean;
  onRefresh: () => void;
  onAddForDate: (dateKey: string) => void;
  onEditTransaction: (tx: TransactionWithDetails) => void;
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function compactCents(cents: number): string {
  if (cents >= 100_000_00) {
    return `${Math.round(cents / 100_000)}k`;
  }
  if (cents % 100 === 0) {
    return String(cents / 100);
  }
  return (cents / 100).toFixed(0);
}

export function CalendarView({
  periodRange,
  dailyTotals,
  transactions,
  weeklyStartDay = 0,
  refreshing,
  onRefresh,
  onAddForDate,
  onEditTransaction,
}: CalendarViewProps) {
  const { colors } = useBrutalTheme();
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const weekdayHeaders = useMemo(
    () => [...WEEKDAYS.slice(weeklyStartDay), ...WEEKDAYS.slice(0, weeklyStartDay)],
    [weeklyStartDay],
  );

  const totalsByDate = useMemo(
    () => new Map(dailyTotals.map((item) => [item.dateKey, item])),
    [dailyTotals],
  );

  const transactionsByDate = useMemo(() => {
    const map = new Map<string, TransactionWithDetails[]>();
    for (const tx of transactions) {
      const key = tx.dateIso.slice(0, 10);
      const bucket = map.get(key);
      if (bucket) {
        bucket.push(tx);
      } else {
        map.set(key, [tx]);
      }
    }
    return map;
  }, [transactions]);

  const rows = useMemo(() => {
    const dates = enumeratePeriodDates(periodRange);
    if (dates.length === 0) return [];
    const { year, month, day } = parseDateKey(dates[0]);
    const rawWeekday = new Date(year, month - 1, day).getDay();
    const leadingBlanks = (rawWeekday - weeklyStartDay + 7) % 7;
    const cells: (string | null)[] = Array.from({ length: leadingBlanks }, () => null);
    cells.push(...dates);
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    const chunked: (string | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      chunked.push(cells.slice(i, i + 7));
    }
    return chunked;
  }, [periodRange, weeklyStartDay]);

  const selectedDayTransactions = selectedDateKey
    ? (transactionsByDate.get(selectedDateKey) ?? [])
    : [];

  return (
    <>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: SPACING.md, paddingBottom: 100, gap: SPACING.xs }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.inkPrimary}
          />
        }
      >
        <View style={{ flexDirection: 'row', marginBottom: SPACING.xs }}>
          {weekdayHeaders.map((day) => (
            <Text
              key={day}
              style={{
                flex: 1,
                textAlign: 'center',
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: 10,
                color: colors.inkPrimary,
              }}
            >
              {day}
            </Text>
          ))}
        </View>

        {rows.map((week, rowIdx) => (
          <View key={rowIdx} style={{ flexDirection: 'row', gap: 4 }}>
            {week.map((dateKey, colIdx) => {
              if (!dateKey) {
                return <View key={colIdx} style={{ flex: 1, minHeight: 58 }} />;
              }
              const summary = totalsByDate.get(dateKey);
              const dayNum = Number(dateKey.slice(8, 10));
              const isSelected = dateKey === selectedDateKey;
              const hasActivity = Boolean(summary && summary.transactionCount > 0);
              return (
                <Pressable
                  key={dateKey}
                  onPress={() => setSelectedDateKey(dateKey)}
                  accessibilityRole="button"
                  accessibilityLabel={`View entries for ${dateKey}`}
                  testID={`calendar-day-${dateKey}`}
                  style={{
                    flex: 1,
                    minHeight: Math.max(MIN_TOUCH_TARGET, 58),
                    padding: 4,
                    borderWidth: isSelected ? BORDER_WIDTH : 2,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.sm,
                    backgroundColor: isSelected
                      ? colors.accentCta
                      : hasActivity
                        ? colors.bgSurface
                        : colors.bgCanvas,
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: 11,
                      color: isSelected ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {dayNum}
                  </Text>
                  <View style={{ gap: 1 }}>
                    {summary && summary.incomeCents > 0 ? (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: FONT_FAMILY.monoBold,
                          fontSize: 9,
                          color: isSelected
                            ? colors.inkOnAccent
                            : colors.accentIncome === '#C6F135'
                              ? '#2E7D32'
                              : colors.accentIncome,
                        }}
                      >
                        +{compactCents(summary.incomeCents)}
                      </Text>
                    ) : null}
                    {summary && summary.expenseCents > 0 ? (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontFamily: FONT_FAMILY.monoBold,
                          fontSize: 9,
                          color: isSelected ? colors.inkOnAccent : colors.accentExpense,
                        }}
                      >
                        -{compactCents(summary.expenseCents)}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <BrutalBottomSheet
        visible={selectedDateKey !== null}
        onClose={() => setSelectedDateKey(null)}
        title={selectedDateKey ? formatDayHeader(selectedDateKey) : ''}
        testID="calendar-day-sheet"
      >
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: SPACING.sm }}>
          {selectedDayTransactions.length === 0 ? (
            <BrutalCard>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.body,
                  color: colors.inkPrimary,
                }}
              >
                No entries on this day yet.
              </Text>
            </BrutalCard>
          ) : (
            selectedDayTransactions.map((tx) => (
              <BrutalCard
                key={tx.id}
                onPress={() => {
                  setSelectedDateKey(null);
                  onEditTransaction(tx);
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: SPACING.sm,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <BrutalBadge label={tx.type.toUpperCase()} variant={tx.type} />
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: FONT_FAMILY.uiBold,
                        fontSize: FONT_SIZE.body,
                        color: colors.inkPrimary,
                      }}
                    >
                      {tx.note?.trim() || tx.categoryName || tx.accountName}
                    </Text>
                  </View>
                  <MoneyText>{formatCents(tx.amountCents)}</MoneyText>
                </View>
              </BrutalCard>
            ))
          )}

          {selectedDateKey ? (
            <View style={{ marginTop: SPACING.xs }}>
              <BrutalButton
                label="+ ADD ENTRY FOR THIS DAY"
                variant="primary"
                onPress={() => {
                  const targetDate = selectedDateKey;
                  setSelectedDateKey(null);
                  onAddForDate(targetDate);
                }}
                testID="calendar-day-add-button"
              />
            </View>
          ) : null}
        </ScrollView>
      </BrutalBottomSheet>
    </>
  );
}
