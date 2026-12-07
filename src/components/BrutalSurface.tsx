import * as Haptics from 'expo-haptics';
import { useState, type ReactNode } from 'react';
import { Animated, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { useBrutalTheme } from '../theme/ThemeContext';
import { BORDER_WIDTH, PRESS_OFFSET, RADIUS, SHADOW_OFFSET } from '../theme/tokens';

export interface BrutalSurfaceProps {
  children: ReactNode;
  backgroundColor?: string;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  /** When set, surface becomes pressable with tactile collapse + haptic. */
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * The one hard-shadow + press-physics primitive every other Brutal*
 * component is built on (spec §2.2):
 * - hard offset shadow: an ink layer translated (4, 4) with zero blur —
 *   native elevation blurs, so the shadow is a real view, not `elevation`.
 * - on press-in the foreground shifts (3, 3) collapsing the shadow to 1dp
 *   and fires a light haptic impact.
 * - the wrapper reserves the shadow's 4dp so neighbours never overlap it.
 */
export function BrutalSurface({
  children,
  backgroundColor,
  borderRadius = RADIUS.md,
  style,
  onPress,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: BrutalSurfaceProps) {
  const { colors } = useBrutalTheme();
  const [pressProgress] = useState(() => new Animated.Value(0));

  const animatePress = (toValue: number) => {
    Animated.timing(pressProgress, {
      toValue,
      duration: 80,
      useNativeDriver: true,
    }).start();
  };

  const handlePressIn = () => {
    if (disabled) return;
    animatePress(1);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  };

  const handlePressOut = () => animatePress(0);

  const translate = pressProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, PRESS_OFFSET],
  });

  const shadowStyle: ViewStyle = {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    transform: [{ translateX: SHADOW_OFFSET }, { translateY: SHADOW_OFFSET }],
    backgroundColor: colors.inkPrimary,
    borderColor: colors.inkPrimary,
    borderWidth: BORDER_WIDTH,
    borderRadius,
  };

  const foregroundStyle: StyleProp<ViewStyle> = {
    backgroundColor: backgroundColor ?? colors.bgSurface,
    borderColor: colors.inkPrimary,
    borderWidth: BORDER_WIDTH,
    borderRadius,
    opacity: disabled ? 0.55 : 1,
  };

  const content = onPress ? (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      testID={testID}
      style={foregroundStyle}
    >
      {children}
    </Pressable>
  ) : (
    <View style={foregroundStyle} testID={testID}>
      {children}
    </View>
  );

  return (
    <View style={[{ marginRight: SHADOW_OFFSET, marginBottom: SHADOW_OFFSET }, style]}>
      <View style={shadowStyle} pointerEvents="none" />
      <Animated.View style={{ transform: [{ translateX: translate }, { translateY: translate }] }}>
        {content}
      </Animated.View>
    </View>
  );
}
