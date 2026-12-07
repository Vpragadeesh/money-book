import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';

import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSurface,
  useBrutalToast,
} from '../../components';
import { CurrencyService, type SqlDatabase } from '../../db';
import {
  DEFAULT_BASE_CURRENCY,
  DEFAULT_EXCHANGE_RATES,
  SUPPORTED_CURRENCIES,
} from '../../lib/currency';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../../theme/tokens';

export interface CurrencySettingsScreenProps {
  db: SqlDatabase;
  onBack: () => void;
}

export function CurrencySettingsScreen({ db, onBack }: CurrencySettingsScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const currencyService = useMemo(() => new CurrencyService(db), [db]);

  const [baseCurrency, setBaseCurrency] = useState<string>(DEFAULT_BASE_CURRENCY);
  const [rateInputs, setRateInputs] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const code of SUPPORTED_CURRENCIES) {
      initial[code] = String(DEFAULT_EXCHANGE_RATES[code] ?? 1);
    }
    return initial;
  });

  const loadConfig = useCallback(async () => {
    const cfg = await currencyService.getConfig();
    const nextInputs: Record<string, string> = {};
    for (const code of SUPPORTED_CURRENCIES) {
      nextInputs[code] = String(cfg.rates[code] ?? DEFAULT_EXCHANGE_RATES[code] ?? 1);
    }
    return { base: cfg.baseCurrency, nextInputs };
  }, [currencyService]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { base, nextInputs } = await loadConfig();
      if (!cancelled) {
        setBaseCurrency(base);
        setRateInputs(nextInputs);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadConfig]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const handleSelectBase = async (code: string) => {
    const saved = await currencyService.setBaseCurrency(code);
    setBaseCurrency(saved);
    showToast(`Base currency set to ${saved}`, { variant: 'cta' });
  };

  const handleSaveRates = async () => {
    try {
      for (const code of SUPPORTED_CURRENCIES) {
        const parsed = Number(rateInputs[code]);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          showToast(`Invalid rate for ${code}`, { variant: 'expense' });
          return;
        }
        await currencyService.setExchangeRate(code, parsed);
      }
      showToast('Saved exchange rates', { variant: 'income' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save rates', {
        variant: 'expense',
      });
    }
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
          Multi-Currency
        </Text>

        <View style={{ width: MIN_TOUCH_TARGET }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        <BrutalCard>
          <View style={{ gap: SPACING.sm }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              BASE DISPLAY CURRENCY
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
              {SUPPORTED_CURRENCIES.map((code) => {
                const selected = code === baseCurrency;
                return (
                  <Pressable
                    key={code}
                    onPress={() => handleSelectBase(code)}
                    style={{
                      minWidth: MIN_TOUCH_TARGET,
                      minHeight: MIN_TOUCH_TARGET,
                      paddingHorizontal: SPACING.md,
                      borderWidth: BORDER_WIDTH,
                      borderColor: colors.inkPrimary,
                      borderRadius: RADIUS.md,
                      backgroundColor: selected ? colors.accentCta : colors.bgCanvas,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.monoBold,
                        fontSize: FONT_SIZE.body,
                        color: selected ? colors.inkOnAccent : colors.inkPrimary,
                      }}
                    >
                      {code}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </BrutalCard>

        <BrutalCard>
          <View style={{ gap: SPACING.md }}>
            <View>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.body,
                  color: colors.inkPrimary,
                }}
              >
                EXCHANGE RATES (ANCHOR = INR 1.00)
              </Text>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkPrimary,
                }}
              >
                Used to convert foreign accounts into {baseCurrency} for Net Worth & Stats.
              </Text>
            </View>

            {SUPPORTED_CURRENCIES.map((code) => (
              <BrutalInput
                key={code}
                label={`${code} Rate`}
                mono
                value={rateInputs[code] ?? '1'}
                onChangeText={(text) =>
                  setRateInputs((prev) => ({ ...prev, [code]: text }))
                }
                keyboardType="decimal-pad"
              />
            ))}

            <BrutalButton label="SAVE EXCHANGE RATES" variant="primary" onPress={handleSaveRates} />
          </View>
        </BrutalCard>
      </ScrollView>
    </View>
  );
}
