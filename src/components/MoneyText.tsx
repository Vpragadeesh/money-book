import { Text, type StyleProp, type TextStyle } from 'react-native';

import { formatCents } from '../lib/money';
import { usePrivacy } from '../theme/PrivacyContext';
import { useBrutalTheme } from '../theme/ThemeContext';
import { FONT_FAMILY, FONT_SIZE, TABULAR_FONT_VARIANT } from '../theme/tokens';

export interface MoneyTextProps {
  /** Amount in integer cents. Omit when passing pre-formatted `children`. */
  cents?: number;
  children?: string;
  /** Keep value visible even when global Hide Balances is enabled. */
  unmask?: boolean;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

/** Monetary figure with JetBrains Mono + tabular figures enforced (spec §2.3). */
export function MoneyText({ cents, children, unmask = false, style, testID }: MoneyTextProps) {
  const { colors } = useBrutalTheme();
  const { hideBalances } = usePrivacy();
  const display =
    hideBalances && !unmask
      ? '••••'
      : (children ?? (cents !== undefined ? formatCents(cents) : ''));

  return (
    <Text
      testID={testID}
      style={[
        {
          fontFamily: FONT_FAMILY.monoExtraBold,
          fontVariant: [...TABULAR_FONT_VARIANT],
          fontSize: FONT_SIZE.body,
          color: colors.inkPrimary,
        },
        style,
      ]}
    >
      {display}
    </Text>
  );
}
