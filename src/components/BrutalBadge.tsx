import { Text, View } from 'react-native';

import { useBrutalTheme } from '../theme/ThemeContext';
import { BORDER_WIDTH_COMPACT, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '../theme/tokens';

export type BrutalBadgeVariant =
  'income' | 'expense' | 'transfer' | 'cta' | 'secondary' | 'neutral';

export interface BrutalBadgeProps {
  label: string;
  variant?: BrutalBadgeVariant;
  testID?: string;
}

/** Compact 2dp-border tag (spec §2.2). Colour is never the only signal: label text carries meaning. */
export function BrutalBadge({ label, variant = 'neutral', testID }: BrutalBadgeProps) {
  const { colors } = useBrutalTheme();

  const backgroundColor =
    variant === 'income'
      ? colors.accentIncome
      : variant === 'expense'
        ? colors.accentExpense
        : variant === 'transfer'
          ? colors.accentTransfer
          : variant === 'cta'
            ? colors.accentCta
            : variant === 'secondary'
              ? colors.accentSecondary
              : colors.bgSurface;

  return (
    <View
      testID={testID}
      style={{
        alignSelf: 'flex-start',
        backgroundColor,
        borderColor: colors.inkPrimary,
        borderWidth: BORDER_WIDTH_COMPACT,
        borderRadius: RADIUS.md,
        paddingHorizontal: SPACING.sm,
        paddingVertical: SPACING.xs,
      }}
    >
      <Text
        style={{
          fontFamily: FONT_FAMILY.uiBold,
          fontSize: FONT_SIZE.caption,
          color: variant === 'neutral' ? colors.inkPrimary : colors.inkOnAccent,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
