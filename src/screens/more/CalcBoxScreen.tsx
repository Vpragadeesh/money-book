import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, Text, View } from 'react-native';

import {
  BrutalButton,
  BrutalCalculatorKeypad,
  BrutalCard,
  BrutalSurface,
  useBrutalToast,
} from '../../components';
import type { SqlDatabase } from '../../db';
import { applyCalculatorKey, evaluateToCents, hasPendingOperator } from '../../lib/calculator';
import { formatCents } from '../../lib/money';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, MIN_TOUCH_TARGET, SPACING } from '../../theme/tokens';
import { TransactionComposerScreen } from '../TransactionComposerScreen';

export interface CalcBoxScreenProps {
  db: SqlDatabase;
  onBack: () => void;
  onTransactionSaved?: () => void;
}

interface CalcHistoryEntry {
  expr: string;
  cents: number;
}

export function CalcBoxScreen({ db, onBack, onTransactionSaved }: CalcBoxScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [expr, setExpr] = useState('0');
  const [history, setHistory] = useState<CalcHistoryEntry[]>([]);
  const [composerVisible, setComposerVisible] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  let evaluatedCents: number | null = null;
  try {
    evaluatedCents = evaluateToCents(expr);
  } catch {
    evaluatedCents = null;
  }

  const handleKeyPress = (key: string) => {
    setExpr((prev) => applyCalculatorKey(prev, key));
  };

  const handleEvaluateAndSaveHistory = () => {
    if (evaluatedCents === null) {
      showToast('Complete or fix the expression first', { variant: 'expense' });
      return;
    }
    const previousExpr = expr;
    const resultStr = (evaluatedCents / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    if (hasPendingOperator(previousExpr)) {
      setHistory((prev) => [{ expr: previousExpr, cents: evaluatedCents! }, ...prev].slice(0, 12));
    }
    setExpr(resultStr || '0');
  };

  const handleOpenComposerWithResult = () => {
    if (evaluatedCents === null || evaluatedCents <= 0) {
      showToast('Calculate a positive amount first', { variant: 'expense' });
      return;
    }
    setComposerVisible(true);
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
          CalcBox
        </Text>

        <View style={{ width: MIN_TOUCH_TARGET }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md }}
      >
        <BrutalCard backgroundColor={colors.accentCta} testID="calcbox-display-card">
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkOnAccent,
              marginBottom: SPACING.xs,
            }}
          >
            EXPRESSION
          </Text>
          <Text
            style={{
              fontFamily: FONT_FAMILY.monoExtraBold,
              fontSize: 34,
              color: colors.inkOnAccent,
              textAlign: 'right',
            }}
            testID="calcbox-expression"
          >
            {expr}
          </Text>
          <View
            style={{
              marginTop: SPACING.xs,
              paddingTop: SPACING.xs,
              borderTopWidth: 2,
              borderTopColor: colors.inkOnAccent,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkOnAccent,
              }}
            >
              RESULT
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.monoBold,
                fontSize: FONT_SIZE.heading,
                color: colors.inkOnAccent,
              }}
              testID="calcbox-result"
            >
              {evaluatedCents !== null ? formatCents(evaluatedCents) : 'Invalid'}
            </Text>
          </View>
        </BrutalCard>

        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label="CLEAR"
              variant="neutral"
              onPress={() => setExpr('0')}
              testID="calcbox-clear"
            />
          </View>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label="USE AS ENTRY +"
              variant="income"
              onPress={handleOpenComposerWithResult}
              testID="calcbox-use-entry"
            />
          </View>
        </View>

        {history.length > 0 ? (
          <BrutalCard>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
                marginBottom: SPACING.xs,
              }}
            >
              RECENT CALCULATIONS
            </Text>
            <View style={{ gap: SPACING.xs }}>
              {history.map((item, idx) => (
                <View
                  key={`${item.expr}-${idx}`}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoMedium,
                      fontSize: FONT_SIZE.caption,
                      color: colors.inkPrimary,
                    }}
                  >
                    {item.expr}
                  </Text>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: FONT_SIZE.body,
                      color: colors.inkPrimary,
                    }}
                  >
                    = {formatCents(item.cents)}
                  </Text>
                </View>
              ))}
            </View>
          </BrutalCard>
        ) : null}
      </ScrollView>

      <BrutalCalculatorKeypad
        onKeyPress={handleKeyPress}
        onDone={handleEvaluateAndSaveHistory}
        testID="calcbox-keypad"
      />

      {evaluatedCents !== null && evaluatedCents > 0 ? (
        <TransactionComposerScreen
          visible={composerVisible}
          onClose={() => setComposerVisible(false)}
          db={db}
          initialTemplate={{ type: 'expense', amountCents: evaluatedCents }}
          onSaved={() => {
            onTransactionSaved?.();
          }}
        />
      ) : null}
    </View>
  );
}
