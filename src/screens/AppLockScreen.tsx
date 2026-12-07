import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrutalButton } from '../components';
import { SecurityService } from '../db';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';

export interface AppLockScreenProps {
  securityService: SecurityService;
  pinLength: number;
  biometricEnabled: boolean;
  onUnlocked: () => void;
}

const PAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['BIO', '0', '⌫'],
] as const;

export function AppLockScreen({
  securityService,
  pinLength,
  biometricEnabled,
  onUnlocked,
}: AppLockScreenProps) {
  const { colors } = useBrutalTheme();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (!biometricEnabled) return;
    let cancelled = false;
    (async () => {
      const res = await securityService.promptBiometric('Unlock MoneyBook');
      if (!cancelled && res.success) {
        onUnlocked();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [biometricEnabled, securityService, onUnlocked]);

  const submitPin = async (candidate: string) => {
    const ok = await securityService.verifyPin(candidate);
    if (ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      setPin('');
      setError(undefined);
      onUnlocked();
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      setPin('');
      setError('Incorrect PIN — try again');
    }
  };

  const handleKey = async (key: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (key === 'BIO') {
      const res = await securityService.promptBiometric('Unlock MoneyBook');
      if (res.success) {
        onUnlocked();
      } else if (res.error) {
        setError(res.error);
      }
      return;
    }
    if (key === '⌫') {
      setError(undefined);
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    setError(undefined);
    const next = `${pin}${key}`;
    setPin(next);
    if (next.length >= pinLength) {
      await submitPin(next);
    }
  };

  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: colors.bgCanvas,
        padding: SPACING.xl,
        justifyContent: 'space-between',
      }}
    >
      <View style={{ alignItems: 'center', marginTop: SPACING.xl, gap: SPACING.md }}>
        <Text
          style={{
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.title,
            color: colors.inkPrimary,
          }}
        >
          MONEYBOOK LOCKED
        </Text>
        <Text
          style={{
            fontFamily: FONT_FAMILY.uiMedium,
            fontSize: FONT_SIZE.body,
            color: colors.inkPrimary,
          }}
        >
          Enter your {pinLength}-digit PIN to continue
        </Text>

        {/* PIN Indicators */}
        <View style={{ flexDirection: 'row', gap: SPACING.md, marginTop: SPACING.md }}>
          {Array.from({ length: pinLength }, (_, idx) => {
            const filled = idx < pin.length;
            return (
              <View
                key={idx}
                style={{
                  width: 24,
                  height: 24,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.sm,
                  backgroundColor: filled ? colors.accentCta : colors.bgSurface,
                }}
              />
            );
          })}
        </View>

        {error ? (
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.accentExpense,
            }}
          >
            {error.toUpperCase()}
          </Text>
        ) : null}
      </View>

      <View style={{ gap: SPACING.sm, marginBottom: SPACING.lg }}>
        {PAD_ROWS.map((row, rIdx) => (
          <View key={rIdx} style={{ flexDirection: 'row', gap: SPACING.sm }}>
            {row.map((key) => {
              if (key === 'BIO' && !biometricEnabled) {
                return <View key={key} style={{ flex: 1, minHeight: 60 }} />;
              }
              return (
                <Pressable
                  key={key}
                  onPress={() => handleKey(key)}
                  accessibilityRole="button"
                  accessibilityLabel={key === 'BIO' ? 'Biometric unlock' : key}
                  testID={`pin-key-${key}`}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: Math.max(MIN_TOUCH_TARGET, 60),
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor:
                      key === 'BIO'
                        ? colors.accentTransfer
                        : key === '⌫'
                          ? colors.accentExpense
                          : colors.bgSurface,
                    alignItems: 'center',
                    justifyContent: 'center',
                    transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
                  })}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoExtraBold,
                      fontSize: key === 'BIO' ? FONT_SIZE.caption : FONT_SIZE.heading,
                      color:
                        key === 'BIO' || key === '⌫' ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {key}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}

        {biometricEnabled ? (
          <View style={{ marginTop: SPACING.xs }}>
            <BrutalButton
              label="UNLOCK WITH BIOMETRICS"
              variant="primary"
              onPress={() => handleKey('BIO')}
            />
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
