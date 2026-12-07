import { Text, View } from 'react-native';

import { BrutalBadge, BrutalCard, MoneyText } from '../../components';
import type { CategoryBreakdownItem } from '../../db';
import { categoryGlyph } from '../../lib/categoryIcons';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '../../theme/tokens';

export interface RankedCategoryListProps {
  items: CategoryBreakdownItem[];
  selectedSliceId: string | null;
  onSelectCategory: (item: CategoryBreakdownItem) => void;
}

export function categorySliceId(categoryId: number | null): string {
  return categoryId === null ? 'uncat' : `cat-${categoryId}`;
}

export function RankedCategoryList({
  items,
  selectedSliceId,
  onSelectCategory,
}: RankedCategoryListProps) {
  const { colors } = useBrutalTheme();

  return (
    <View style={{ gap: SPACING.sm }}>
      {items.map((item) => {
        const sliceId = categorySliceId(item.categoryId);
        const highlighted = selectedSliceId === sliceId;
        const barWidthPct = `${Math.max(4, Math.min(100, item.percentage))}%` as const;

        return (
          <BrutalCard
            key={sliceId}
            backgroundColor={highlighted ? colors.accentCta : colors.bgSurface}
            onPress={() => onSelectCategory(item)}
            accessibilityLabel={`Drill down into ${item.categoryName}`}
            testID={`ranked-category-${sliceId}`}
          >
            <View style={{ gap: SPACING.sm }}>
              {/* Top Row: Category Badge + Percentage Pill + Amount */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: SPACING.sm,
                }}
              >
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                  <View
                    style={{
                      width: 30,
                      height: 30,
                      borderWidth: 2,
                      borderColor: colors.inkPrimary,
                      borderRadius: RADIUS.sm,
                      backgroundColor: item.categoryColor,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.uiBold,
                        fontSize: FONT_SIZE.body,
                        color: colors.inkOnAccent,
                      }}
                    >
                      {categoryGlyph(item.categoryIcon)}
                    </Text>
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        fontFamily: FONT_FAMILY.uiBold,
                        fontSize: FONT_SIZE.body,
                        color: highlighted ? colors.inkOnAccent : colors.inkPrimary,
                      }}
                    >
                      {item.categoryName}
                    </Text>
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.monoMedium,
                        fontSize: 10,
                        color: highlighted ? colors.inkOnAccent : colors.inkPrimary,
                      }}
                    >
                      {`${item.transactionCount} ${item.transactionCount === 1 ? 'ENTRY' : 'ENTRIES'}`}
                    </Text>
                  </View>
                </View>

                <BrutalBadge label={`${item.percentage.toFixed(1)}%`} variant="neutral" />

                <MoneyText
                  cents={item.totalCents}
                  style={{
                    fontSize: FONT_SIZE.body,
                    color: highlighted ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                />
              </View>

              {/* Chunky Neo-Brutalist Progress Bar */}
              <View
                style={{
                  height: 14,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.sm,
                  backgroundColor: colors.bgCanvas,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    width: barWidthPct,
                    height: '100%',
                    backgroundColor: item.categoryColor,
                    borderRightWidth: item.percentage < 100 ? 2 : 0,
                    borderRightColor: colors.inkPrimary,
                  }}
                />
              </View>
            </View>
          </BrutalCard>
        );
      })}
    </View>
  );
}
