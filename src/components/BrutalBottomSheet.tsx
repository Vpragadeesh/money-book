import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';

export interface BrutalBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  testID?: string;
}

/** Bottom sheet on bgSurface with a 3dp top border, sliding up over a dim backdrop. */
export function BrutalBottomSheet({
  visible,
  onClose,
  title,
  children,
  testID,
}: BrutalBottomSheetProps) {
  const { colors } = useBrutalTheme();
  const insets = useSafeAreaInsets();
  const [slide] = useState(() => new Animated.Value(400));
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) return;
    Animated.parallel([
      Animated.timing(slide, { toValue: 0, duration: 220, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }),
    ]).start();
  }, [visible, slide, fade]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={{ flex: 1, opacity: fade, backgroundColor: colors.backdrop }}>
        <Pressable style={{ flex: 1 }} accessibilityLabel="Close sheet" onPress={onClose} />
      </Animated.View>
      <Animated.View
        testID={testID}
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          left: 0,
          transform: [{ translateY: slide }],
          backgroundColor: colors.bgSurface,
          borderTopColor: colors.inkPrimary,
          borderTopWidth: BORDER_WIDTH,
          borderTopLeftRadius: RADIUS.lg,
          borderTopRightRadius: RADIUS.lg,
          paddingHorizontal: SPACING.lg,
          paddingTop: SPACING.md,
          paddingBottom: Math.max(insets.bottom, SPACING.md),
        }}
      >
        <View
          style={{
            alignSelf: 'center',
            width: 48,
            height: 6,
            backgroundColor: colors.inkPrimary,
            marginBottom: SPACING.md,
          }}
        />
        {title ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: SPACING.md,
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.heading,
                color: colors.inkPrimary,
              }}
            >
              {title}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={{
                minWidth: MIN_TOUCH_TARGET,
                minHeight: MIN_TOUCH_TARGET,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.bodyLarge,
                  color: colors.inkPrimary,
                }}
              >
                ✕
              </Text>
            </Pressable>
          </View>
        ) : null}
        {children}
      </Animated.View>
    </Modal>
  );
}
