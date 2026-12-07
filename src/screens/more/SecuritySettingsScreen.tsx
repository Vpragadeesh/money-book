import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSurface,
  useBrutalToast,
} from '../../components';
import { SecurityService, type SecurityState, type SqlDatabase } from '../../db';
import { usePrivacy } from '../../theme/PrivacyContext';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../../theme/tokens';

export interface SecuritySettingsScreenProps {
  db: SqlDatabase;
  onBack: () => void;
  onSecurityChanged?: () => void;
}

export function SecuritySettingsScreen({
  db,
  onBack,
  onSecurityChanged,
}: SecuritySettingsScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const { hideBalances, setHideBalances } = usePrivacy();
  const securityService = useMemo(() => new SecurityService(db), [db]);

  const [state, setState] = useState<SecurityState>({
    hasPin: false,
    pinLength: 4,
    biometricEnabled: false,
    privacyBlurEnabled: true,
    hideBalances: false,
  });
  const [bioAvailable, setBioAvailable] = useState(false);
  const [pinSheetVisible, setPinSheetVisible] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const refreshState = useCallback(async () => {
    const [loaded, bioHw] = await Promise.all([
      securityService.getState(),
      securityService.isBiometricAvailable(),
    ]);
    setState(loaded);
    setBioAvailable(bioHw);
  }, [securityService]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loaded, bioHw] = await Promise.all([
        securityService.getState(),
        securityService.isBiometricAvailable(),
      ]);
      if (!cancelled) {
        setState(loaded);
        setBioAvailable(bioHw);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [securityService]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const handleSavePin = async () => {
    if (!/^\d{4,6}$/.test(newPin)) {
      showToast('PIN must be 4 to 6 digits', { variant: 'expense' });
      return;
    }
    if (newPin !== confirmPin) {
      showToast('PINs do not match', { variant: 'expense' });
      return;
    }
    await securityService.setPin(newPin);
    setNewPin('');
    setConfirmPin('');
    setPinSheetVisible(false);
    showToast('App Lock PIN saved', { variant: 'income' });
    await refreshState();
    onSecurityChanged?.();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.md,
          backgroundColor: colors.bgSurface,
          borderBottomColor: colors.inkPrimary,
          borderBottomWidth: BORDER_WIDTH,
          gap: SPACING.sm,
        }}
      >
        <BrutalSurface onPress={onBack} accessibilityLabel="Back">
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
            ← BACK
          </Text>
        </BrutalSurface>
        <Text
          style={{
            flex: 1,
            textAlign: 'center',
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.heading,
            color: colors.inkPrimary,
          }}
        >
          Security & Privacy
        </Text>
        <View style={{ width: MIN_TOUCH_TARGET }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        {/* App Lock PIN */}
        <BrutalCard>
          <View style={{ gap: SPACING.sm }}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.bodyLarge,
                  color: colors.inkPrimary,
                }}
              >
                App Lock PIN
              </Text>
              <BrutalBadge
                label={state.hasPin ? `${state.pinLength}-DIGIT ON` : 'OFF'}
                variant={state.hasPin ? 'income' : 'neutral'}
              />
            </View>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Protect cold starts and resume from background with a 4–6 digit PIN.
            </Text>
            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <View style={{ flex: 1 }}>
                <BrutalButton
                  label={state.hasPin ? 'CHANGE PIN' : 'SET PIN'}
                  variant="primary"
                  onPress={() => {
                    setNewPin('');
                    setConfirmPin('');
                    setPinSheetVisible(true);
                  }}
                />
              </View>
              {state.hasPin ? (
                <BrutalButton
                  label="REMOVE"
                  variant="expense"
                  onPress={async () => {
                    await securityService.clearPin();
                    await securityService.setBiometricEnabled(false);
                    showToast('App Lock PIN removed', { variant: 'neutral' });
                    await refreshState();
                    onSecurityChanged?.();
                  }}
                />
              ) : null}
            </View>
          </View>
        </BrutalCard>

        {/* Biometric Unlock */}
        <Pressable
          onPress={async () => {
            if (!state.hasPin) {
              showToast('Set an App Lock PIN first', { variant: 'cta' });
              return;
            }
            const next = await securityService.setBiometricEnabled(!state.biometricEnabled);
            setState((prev) => ({ ...prev, biometricEnabled: next }));
            showToast(next ? 'Biometric unlock enabled' : 'Biometric unlock disabled', {
              variant: 'cta',
            });
            onSecurityChanged?.();
          }}
          style={{
            minHeight: MIN_TOUCH_TARGET,
            padding: SPACING.lg,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: colors.bgSurface,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              Biometric Unlock
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              {bioAvailable
                ? 'Fingerprint / Face ID hardware detected'
                : 'BiometricPrompt / Face ID (requires expo-local-authentication linked)'}
            </Text>
          </View>
          <BrutalBadge
            label={state.biometricEnabled ? 'ON' : 'OFF'}
            variant={state.biometricEnabled ? 'income' : 'neutral'}
          />
        </Pressable>

        {/* App-Switcher Privacy Cover */}
        <Pressable
          onPress={async () => {
            const next = await securityService.setPrivacyBlurEnabled(!state.privacyBlurEnabled);
            setState((prev) => ({ ...prev, privacyBlurEnabled: next }));
            onSecurityChanged?.();
          }}
          style={{
            minHeight: MIN_TOUCH_TARGET,
            padding: SPACING.lg,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: colors.bgSurface,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              App-Switcher Privacy Cover
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Masks balances when switching apps or moving to background
            </Text>
          </View>
          <BrutalBadge
            label={state.privacyBlurEnabled ? 'ON' : 'OFF'}
            variant={state.privacyBlurEnabled ? 'income' : 'neutral'}
          />
        </Pressable>

        {/* Hide Balances */}
        <Pressable
          onPress={() => setHideBalances(!hideBalances)}
          style={{
            minHeight: MIN_TOUCH_TARGET,
            padding: SPACING.lg,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: colors.bgSurface,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              Hide Balances (••••)
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Mask all monetary amounts across Accounts, Ledger, Stats, and Budgets
            </Text>
          </View>
          <BrutalBadge
            label={hideBalances ? 'HIDDEN' : 'VISIBLE'}
            variant={hideBalances ? 'secondary' : 'income'}
          />
        </Pressable>
      </ScrollView>

      <BrutalBottomSheet
        visible={pinSheetVisible}
        onClose={() => setPinSheetVisible(false)}
        title="Set 4–6 Digit PIN"
      >
        <View style={{ gap: SPACING.md }}>
          <BrutalInput
            label="New PIN (4–6 digits)"
            mono
            value={newPin}
            onChangeText={setNewPin}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="••••"
          />
          <BrutalInput
            label="Confirm PIN"
            mono
            value={confirmPin}
            onChangeText={setConfirmPin}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="••••"
          />
          <BrutalButton label="SAVE PIN" variant="primary" onPress={handleSavePin} />
        </View>
      </BrutalBottomSheet>
    </View>
  );
}
