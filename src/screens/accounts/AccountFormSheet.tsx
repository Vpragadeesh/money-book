import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalInput,
  useBrutalToast,
} from '../../components';
import type { Account, AccountGroup, AccountRepository } from '../../db';
import { DEFAULT_BASE_CURRENCY, SUPPORTED_CURRENCIES } from '../../lib/currency';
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

export interface AccountFormSheetProps {
  visible: boolean;
  onClose: () => void;
  groups: AccountGroup[];
  account: Account | null;
  defaultGroupId?: number;
  accountRepo: AccountRepository;
  onSaved: (account: Account, mode: 'create' | 'update') => void;
}

function stripGrouping(formatted: string): string {
  return formatted.replace(/,/g, '');
}

function parseOptionalDay(raw: string, label: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 1 || num > 31) {
    throw new Error(`${label} must be between 1 and 31`);
  }
  return num;
}

function AccountFormBody({
  onClose,
  groups,
  account,
  defaultGroupId,
  accountRepo,
  onSaved,
}: Omit<AccountFormSheetProps, 'visible'>) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [name, setName] = useState(account?.name ?? '');
  const [groupId, setGroupId] = useState<number>(
    account?.groupId ?? defaultGroupId ?? groups[0]?.id ?? 1,
  );
  const [currency, setCurrency] = useState(account?.currency ?? DEFAULT_BASE_CURRENCY);
  const [balanceText, setBalanceText] = useState(
    account ? stripGrouping(formatCents(Math.abs(account.initialBalanceCents))) : '0.00',
  );
  const [isNegative, setIsNegative] = useState(
    account ? account.initialBalanceCents < 0 : false,
  );
  const [isHidden, setIsHidden] = useState(account?.isHidden ?? false);

  const [creditLimitText, setCreditLimitText] = useState(() =>
    account?.creditLimitCents != null
      ? stripGrouping(formatCents(account.creditLimitCents))
      : '',
  );
  const [statementDayText, setStatementDayText] = useState(() =>
    account?.statementDay != null ? String(account.statementDay) : '',
  );
  const [paymentDayText, setPaymentDayText] = useState(() =>
    account?.paymentDay != null ? String(account.paymentDay) : '',
  );
  const [linkedAccountId, setLinkedAccountId] = useState<number | null>(
    account?.linkedAccountId ?? null,
  );
  const [assetAccounts, setAssetAccounts] = useState<Account[]>([]);

  const [nameError, setNameError] = useState<string | undefined>();
  const [balanceError, setBalanceError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const all = await accountRepo.listAccounts({ includeHidden: false });
      if (!cancelled) {
        setAssetAccounts(
          all.filter((a) => a.groupType === 'asset' && a.id !== account?.id),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accountRepo, account?.id]);

  const selectedGroup = groups.find((g) => g.id === groupId);
  const isCreditCardGroup = selectedGroup?.name === 'Credit Cards';

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Account name is required');
      return;
    }
    setNameError(undefined);

    let parsedCents: number;
    try {
      const unsignedRaw = (balanceText.trim() || '0').replace(/^-/, '');
      const magnitude = parseCents(unsignedRaw);
      parsedCents = isNegative && magnitude !== 0 ? -magnitude : magnitude;
    } catch {
      setBalanceError('Enter a valid amount like 1250.00');
      return;
    }
    setBalanceError(undefined);

    let creditLimitCents: number | null = null;
    let statementDay: number | null = null;
    let paymentDay: number | null = null;

    if (isCreditCardGroup) {
      if (creditLimitText.trim()) {
        try {
          creditLimitCents = parseCents(creditLimitText);
        } catch {
          showToast('Invalid credit limit amount', { variant: 'expense' });
          return;
        }
      }
      try {
        statementDay = parseOptionalDay(statementDayText, 'Statement closing day');
        paymentDay = parseOptionalDay(paymentDayText, 'Payment due day');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Invalid card cycle day', {
          variant: 'expense',
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      if (account) {
        const updated = await accountRepo.updateAccount(account.id, {
          name: trimmedName,
          groupId,
          currency,
          initialBalanceCents: parsedCents,
          isHidden,
          creditLimitCents: isCreditCardGroup ? creditLimitCents : null,
          statementDay: isCreditCardGroup ? statementDay : null,
          paymentDay: isCreditCardGroup ? paymentDay : null,
          linkedAccountId: isCreditCardGroup ? linkedAccountId : null,
        });
        showToast(`Updated ${updated.name}`, { variant: 'cta' });
        onSaved(updated, 'update');
      } else {
        const created = await accountRepo.createAccount({
          name: trimmedName,
          groupId,
          currency,
          initialBalanceCents: parsedCents,
          isHidden: false,
          creditLimitCents: isCreditCardGroup ? creditLimitCents : null,
          statementDay: isCreditCardGroup ? statementDay : null,
          paymentDay: isCreditCardGroup ? paymentDay : null,
          linkedAccountId: isCreditCardGroup ? linkedAccountId : null,
        });
        showToast(`Added ${created.name}`, { variant: 'income' });
        onSaved(created, 'create');
      }
      onClose();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to save account', {
        variant: 'expense',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ maxHeight: 540 }}
        contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.sm }}
        keyboardShouldPersistTaps="handled"
      >
        <BrutalInput
          label="Account Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. HDFC Checking, Cash Wallet"
          error={nameError}
          testID="account-name-input"
        />

        <View>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
              marginBottom: SPACING.xs,
            }}
          >
            ACCOUNT GROUP
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
            {groups.map((group) => {
              const selected = group.id === groupId;
              return (
                <Pressable
                  key={group.id}
                  onPress={() => setGroupId(group.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    minHeight: MIN_TOUCH_TARGET,
                    paddingHorizontal: SPACING.md,
                    paddingVertical: SPACING.sm,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: selected ? colors.accentCta : colors.bgSurface,
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.caption,
                      color: selected ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {group.name.toUpperCase()}
                  </Text>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiMedium,
                      fontSize: 10,
                      color: selected ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {group.type.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Currency Selector */}
        <View>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
              marginBottom: SPACING.xs,
            }}
          >
            CURRENCY
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: SPACING.xs }}
          >
            {SUPPORTED_CURRENCIES.map((code) => {
              const selected = currency === code;
              return (
                <Pressable
                  key={code}
                  onPress={() => setCurrency(code)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    minWidth: MIN_TOUCH_TARGET,
                    minHeight: MIN_TOUCH_TARGET,
                    paddingHorizontal: SPACING.sm,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: selected ? colors.accentTransfer : colors.bgSurface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: FONT_SIZE.caption,
                      color: selected ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {code}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.sm }}>
          <Pressable
            onPress={() => setIsNegative((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel="Toggle balance sign"
            testID="balance-sign-toggle"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              marginBottom: balanceError || selectedGroup?.type === 'liability' ? 20 : 4,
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
              label="Initial Balance"
              mono
              value={balanceText}
              onChangeText={(text) => {
                if (text.startsWith('-')) {
                  setIsNegative(true);
                  setBalanceText(text.slice(1));
                } else {
                  setBalanceText(text);
                }
              }}
              keyboardType="decimal-pad"
              placeholder="0.00"
              error={balanceError}
              hint={
                selectedGroup?.type === 'liability'
                  ? 'Tap − for amount owed (e.g. −500.00)'
                  : undefined
              }
              testID="account-initial-balance-input"
            />
          </View>
        </View>

        {/* Credit Card Billing Configuration */}
        {isCreditCardGroup ? (
          <View
            style={{
              gap: SPACING.md,
              padding: SPACING.md,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              CREDIT CARD BILLING CYCLE
            </Text>

            <BrutalInput
              label="Credit Limit"
              mono
              value={creditLimitText}
              onChangeText={setCreditLimitText}
              keyboardType="decimal-pad"
              placeholder="e.g. 100000.00"
              testID="cc-limit-input"
            />

            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <View style={{ flex: 1 }}>
                <BrutalInput
                  label="Statement Day"
                  mono
                  value={statementDayText}
                  onChangeText={setStatementDayText}
                  keyboardType="number-pad"
                  placeholder="1–31"
                  maxLength={2}
                  testID="cc-statement-day-input"
                />
              </View>
              <View style={{ flex: 1 }}>
                <BrutalInput
                  label="Payment Due Day"
                  mono
                  value={paymentDayText}
                  onChangeText={setPaymentDayText}
                  keyboardType="number-pad"
                  placeholder="1–31"
                  maxLength={2}
                  testID="cc-payment-day-input"
                />
              </View>
            </View>

            {assetAccounts.length > 0 ? (
              <View style={{ gap: SPACING.xs }}>
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.caption,
                    color: colors.inkPrimary,
                  }}
                >
                  LINKED SETTLEMENT BANK
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
                  {assetAccounts.map((asset) => {
                    const selected = linkedAccountId === asset.id;
                    return (
                      <Pressable
                        key={asset.id}
                        onPress={() =>
                          setLinkedAccountId((prev) => (prev === asset.id ? null : asset.id))
                        }
                        style={{
                          minHeight: MIN_TOUCH_TARGET,
                          paddingHorizontal: SPACING.sm,
                          borderWidth: BORDER_WIDTH,
                          borderColor: colors.inkPrimary,
                          borderRadius: RADIUS.md,
                          backgroundColor: selected ? colors.accentCta : colors.bgSurface,
                          justifyContent: 'center',
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONT_FAMILY.uiBold,
                            fontSize: FONT_SIZE.caption,
                            color: selected ? colors.inkOnAccent : colors.inkPrimary,
                          }}
                        >
                          {asset.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {account ? (
          <Pressable
            onPress={() => setIsHidden((prev) => !prev)}
            accessibilityRole="switch"
            accessibilityState={{ checked: isHidden }}
            testID="account-archive-toggle"
            style={{
              minHeight: MIN_TOUCH_TARGET,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: SPACING.md,
              paddingVertical: SPACING.sm,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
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
                Hide / Archive Account
              </Text>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkPrimary,
                }}
              >
                Hides closed accounts without losing history
              </Text>
            </View>
            <BrutalBadge
              label={isHidden ? 'ARCHIVED' : 'ACTIVE'}
              variant={isHidden ? 'secondary' : 'income'}
            />
          </Pressable>
        ) : null}

        <View style={{ flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs }}>
          <View style={{ flex: 1 }}>
            <BrutalButton label="CANCEL" variant="neutral" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label={account ? 'SAVE' : 'CREATE'}
              variant="primary"
              onPress={handleSave}
              disabled={submitting}
              testID="account-save-button"
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AccountFormSheet({
  visible,
  onClose,
  groups,
  account,
  defaultGroupId,
  accountRepo,
  onSaved,
}: AccountFormSheetProps) {
  return (
    <BrutalBottomSheet
      visible={visible}
      onClose={onClose}
      title={account ? 'Edit Account' : 'New Account'}
      testID="account-form-sheet"
    >
      {visible ? (
        <AccountFormBody
          key={account ? `edit-${account.id}` : `new-${defaultGroupId ?? 'default'}`}
          onClose={onClose}
          groups={groups}
          account={account}
          defaultGroupId={defaultGroupId}
          accountRepo={accountRepo}
          onSaved={onSaved}
        />
      ) : null}
    </BrutalBottomSheet>
  );
}
