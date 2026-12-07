import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { SPACING } from '../theme/tokens';
import { BrutalSurface } from './BrutalSurface';

export interface BrutalCardProps {
  children: ReactNode;
  onPress?: () => void;
  backgroundColor?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

export function BrutalCard({
  children,
  onPress,
  backgroundColor,
  style,
  accessibilityLabel,
  testID,
}: BrutalCardProps) {
  return (
    <BrutalSurface
      onPress={onPress}
      backgroundColor={backgroundColor}
      accessibilityLabel={accessibilityLabel}
      style={style}
      testID={testID}
    >
      <View style={{ padding: SPACING.lg }}>{children}</View>
    </BrutalSurface>
  );
}
