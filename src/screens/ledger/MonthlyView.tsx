import { FlatList, RefreshControl, Text, View } from 'react-native';

import { BrutalBadge, BrutalCard, MoneyText } from '../../components';
import type { MonthlyTotal } from '../../db';
import { getPeriodRange } from '../../lib/periods';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { FONT_FAMILY, FONT_SIZE, SPACING } from '../../theme/tokens';

export interface MonthlyViewProps {
  monthlyTotals: MonthlyTotal[];
  monthStartDay: number;
  selectedMonthKey: string;
  refreshing: boolean;
  onRefresh: () => void;
  onSelectMonth: (monthKey: string) => void;
}

export function MonthlyView({
  monthlyTotals,
  monthStartDay,
  selectedMonthKey,
  refreshing,
  onRefresh,
  onSelectMonth,
}: MonthlyViewProps) {
  const { colors } = useBrutalTheme();

  return (
    <FlatList
      data={monthlyTotals}
      keyExtractor={(item) => item.monthKey}
      contentContainerStyle={{
        padding: SPACING.lg,
        paddingBottom: 100,
        gap: SPACING.sm,
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.inkPrimary}
        />
      }
      renderItem={({ item }) => {
        const range = getPeriodRange(item.monthKey, monthStartDay);
        const active = item.monthKey === selectedMonthKey;
        return (
          <BrutalCard
            backgroundColor={active ? colors.accentCta : colors.bgSurface}
            onPress={() => onSelectMonth(item.monthKey)}
            accessibilityLabel={`Open ${range.label} daily ledger`}
            testID={`monthly-row-${item.monthKey}`}
          >
            <View style={{ gap: SPACING.sm }}>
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
                      fontSize: FONT_SIZE.bodyLarge,
                      color: active ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {range.label}
                  </Text>
                  {range.rangeLabel ? (
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.monoMedium,
                        fontSize: FONT_SIZE.caption,
                        color: active ? colors.inkOnAccent : colors.inkPrimary,
                      }}
                    >
                      {range.rangeLabel}
                    </Text>
                  ) : null}
                </View>

                <BrutalBadge label={`${item.transactionCount} TX`} variant="neutral" />
              </View>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm }}>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: 10,
                      color: active ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    INCOME
                  </Text>
                  <MoneyText
                    cents={item.incomeCents}
                    style={{
                      fontSize: FONT_SIZE.caption,
                      color: active ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: 10,
                      color: active ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    EXPENSE
                  </Text>
                  <MoneyText
                    cents={item.expenseCents}
                    style={{
                      fontSize: FONT_SIZE.caption,
                      color: active ? colors.inkOnAccent : colors.accentExpense,
                    }}
                  />
                </View>
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: 10,
                      color: active ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    NET
                  </Text>
                  <MoneyText
                    cents={item.netCents}
                    style={{
                      fontSize: FONT_SIZE.caption,
                      color: active ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  />
                </View>
              </View>
            </View>
          </BrutalCard>
        );
      }}
    />
  );
}
