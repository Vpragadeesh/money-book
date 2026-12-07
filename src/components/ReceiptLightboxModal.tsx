import { useCallback, useMemo, useState } from 'react';
import { Animated, Image, Modal, PanResponder, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrutalSurface } from './BrutalSurface';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';

export interface ReceiptLightboxModalProps {
  visible: boolean;
  uri: string | null;
  onClose: () => void;
}

function LightboxBody({ uri, onClose }: { uri: string; onClose: () => void }) {
  const { colors } = useBrutalTheme();
  const [scale, setScale] = useState(1);
  const [pan] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));

  const resetPan = useCallback(() => {
    Animated.spring(pan, {
      toValue: { x: 0, y: 0 },
      useNativeDriver: true,
      bounciness: 0,
    }).start();
  }, [pan]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => scale > 1,
        onMoveShouldSetPanResponder: () => scale > 1,
        onPanResponderMove: (_, gesture) => {
          if (scale > 1) {
            pan.setValue({ x: gesture.dx, y: gesture.dy });
          }
        },
        onPanResponderRelease: () => {
          if (scale <= 1) resetPan();
        },
      }),
    [scale, pan, resetPan],
  );

  const toggleZoom = () => {
    const next = scale >= 2 ? 1 : 2;
    setScale(next);
    if (next === 1) resetPan();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#000000' }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.md,
          borderBottomColor: '#F4F1EA',
          borderBottomWidth: BORDER_WIDTH,
        }}
      >
        <BrutalSurface onPress={onClose} accessibilityLabel="Close receipt viewer">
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
            ✕ CLOSE
          </Text>
        </BrutalSurface>

        <Text
          style={{
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.bodyLarge,
            color: '#F4F1EA',
          }}
        >
          RECEIPT
        </Text>

        <BrutalSurface
          onPress={toggleZoom}
          backgroundColor={colors.accentCta}
          accessibilityLabel="Toggle receipt zoom"
        >
          <Text
            style={{
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.md,
              lineHeight: MIN_TOUCH_TARGET,
              fontFamily: FONT_FAMILY.monoBold,
              fontSize: FONT_SIZE.body,
              color: colors.inkOnAccent,
            }}
          >
            {scale}×
          </Text>
        </BrutalSurface>
      </View>

      <View
        style={{
          flex: 1,
          margin: SPACING.lg,
          borderWidth: BORDER_WIDTH,
          borderColor: '#F4F1EA',
          borderRadius: RADIUS.md,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        {...panResponder.panHandlers}
      >
        <Animated.View
          style={{
            width: '100%',
            height: '100%',
            transform: [{ translateX: pan.x }, { translateY: pan.y }, { scale }],
          }}
        >
          <Image
            source={{ uri }}
            resizeMode="contain"
            style={{ width: '100%', height: '100%' }}
          />
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}

export function ReceiptLightboxModal({ visible, uri, onClose }: ReceiptLightboxModalProps) {
  return (
    <Modal visible={visible && Boolean(uri)} animationType="fade" onRequestClose={onClose}>
      {visible && uri ? <LightboxBody key={uri} uri={uri} onClose={onClose} /> : null}
    </Modal>
  );
}
