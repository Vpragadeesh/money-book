import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalCard,
  BrutalInput,
  MoneyText,
  useBrutalToast,
} from '../../components';
import type { Account, AccountRepository, ReconcileBalanceResult } from '../../db';
import { formatCents, parseCents } from '../../lib/money';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../../theme/tokens';

export interface ReconcileBalanceSheetProps {
  visible: boolean;
  onClose: () => void;
  account: Account;
  accountRepo: AccountRepository;
  onReconciled: (result: ReconcileBalanceResult) => void;
}

function ReconcileBalanceBody({
  onClose,
  account,
  accountRepo,
  onReconciled,
}: Omit<ReconcileBalanceSheetProps, 'visible'>) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [targetText, setTargetText] = useState(
    formatCents(Math.abs(account.currentBalanceCents)).replace(/,/g, ''),
  );
  const [isNegative, setIsNegative] = useState(account.currentBalanceCents < 0);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  let parsedTargetCents: number | null = null;
  try {
    const unsignedRaw = (targetText.trim() || '0').replace(/^-/, '');
    const mag = parseCents(unsignedRaw);
    parsedTargetCents = isNegative && mag !== 0 ? -mag : mag;
  } catch {
    parsedTargetCents = null;
  }

  const deltaCents =
    parsedTargetCents !== null ? parsedTargetCents - account.currentBalanceCents : null;

  const handleReconcile = async () => {
    if (parsedTargetCents === null) {
      setError('Enter a valid statement balance');
      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      const result = await accountRepo.reconcileBalance(account.id, parsedTargetCents, {
        note: note.trim() || undefined,
      });
      if (result.deltaCents === 0) {
        showToast('Balance already matches', { variant: 'neutral' });
      } else {
        showToast(`Adjusted ${formatCents(result.deltaCents)}`, {
          variant: result.deltaCents > 0 ? 'income' : 'expense',
        });
      }
      onReconciled(result);
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to adjust balance', {
        variant: 'expense',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ maxHeight: 480 }}
        contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.sm }}
        keyboardShouldPersistTaps="handled"
      >
        <BrutalCard>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            RECORDED LEDGER BALANCE
          </Text>
          <MoneyText cents={account.currentBalanceCents} style={{ fontSize: FONT_SIZE.heading }} />
        </BrutalCard>

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.sm }}>
          <Pressable
            onPress={() => setIsNegative((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel="Toggle statement balance sign"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              marginBottom: error ? 20 : 4,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: isNegative ? colors.accentExpense : colors.accentIncome,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.monoExtraBold,
                fontSize: FONT_SIZE.heading,
                color: colors.inkOnAccent,
              }}
            >
              {isNegative ? '−' : '+'}
            </Text>
          </Pressable>
          <View style={{ flex: 1 }}>
            <BrutalInput
              label="Actual Statement Balance"
              mono
              value={targetText}
              onChangeText={(text) => {
                if (text.startsWith('-')) {
                  setIsNegative(true);
                  setTargetText(text.slice(1));
                } else {
                  setTargetText(text);
                }
              }}
              keyboardType="decimal-pad"
              error={error}
              testID="reconcile-target-input"
            />
          </View>
        </View>

        {deltaCents !== null ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: SPACING.md,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
            }}
          >
            <BrutalBadge
              label={
                deltaCents === 0
                  ? 'NO CHANGE'
                  : deltaCents > 0
                    ? 'RECONCILE INCOME'
                    : 'RECONCILE EXPENSE'
              }
              variant={deltaCents === 0 ? 'neutral' : deltaCents > 0 ? 'income' : 'expense'}
            />
            <MoneyText
              cents={deltaCents}
              style={{ fontSize: FONT_SIZE.bodyLarge }}
              testID="reconcile-delta-preview"
            />
          </View>
        ) : null}

        <BrutalInput
          label="Adjustment Note (Optional)"
          value={note}
          onChangeText={setNote}
          placeholder="Balance reconciliation"
          testID="reconcile-note-input"
        />

        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <BrutalButton label="CANCEL" variant="neutral" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label="POST ADJUSTMENT"
              variant="primary"
              onPress={handleReconcile}
              disabled={submitting || deltaCents === null}
              testID="reconcile-submit-button"
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function ReconcileBalanceSheet({
  visible,
  onClose,
  account,
  accountRepo,
  onReconciled,
}: ReconcileBalanceSheetProps) {
  return (
    <BrutalBottomSheet
      visible={visible}
      onClose={onClose}
      title="Adjust Balance"
      testID="reconcile-balance-sheet"
    >
      {visible ? (
        <ReconcileBalanceBody
          key={`${account.id}-${account.currentBalanceCents}`}
          onClose={onClose}
          account={account}
          accountRepo={accountRepo}
          onReconciled={onReconciled}
        />
      ) : null}
    </BrutalBottomSheet>
  );
}
