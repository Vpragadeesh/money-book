import { Text, type StyleProp, type ViewStyle } from 'react-native';

import { useBrutalTheme } from '../theme/ThemeContext';
import { FONT_FAMILY, FONT_SIZE, MIN_TOUCH_TARGET, SPACING } from '../theme/tokens';
import { BrutalSurface } from './BrutalSurface';

export type BrutalButtonVariant =
  'primary' | 'income' | 'expense' | 'transfer' | 'secondary' | 'neutral';

export interface BrutalButtonProps {
  label: string;
  onPress?: () => void;
  variant?: BrutalButtonVariant;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function BrutalButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  style,
  testID,
}: BrutalButtonProps) {
  const { colors } = useBrutalTheme();

  const backgroundColor =
    variant === 'primary'
      ? colors.accentCta
      : variant === 'income'
        ? colors.accentIncome
        : variant === 'expense'
          ? colors.accentExpense
          : variant === 'transfer'
            ? colors.accentTransfer
            : variant === 'secondary'
              ? colors.accentSecondary
              : colors.bgSurface;

  return (
    <BrutalSurface
      onPress={onPress}
      disabled={disabled}
      backgroundColor={backgroundColor}
      accessibilityLabel={label}
      style={style}
      testID={testID}
    >
      <Text
        style={{
          minHeight: MIN_TOUCH_TARGET,
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.md,
          textAlign: 'center',
          textAlignVertical: 'center',
          fontFamily: FONT_FAMILY.uiBold,
          fontSize: FONT_SIZE.body,
          // Bright accent fills always take dark ink; inkPrimary flips to
          // near-white in dark mode and would be unreadable on yellow/lime.
          color: variant === 'neutral' ? colors.inkPrimary : colors.inkOnAccent,
        }}
      >
        {label}
      </Text>
    </BrutalSurface>
  );
}
