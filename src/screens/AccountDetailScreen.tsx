import { useCallback, useEffect, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';

import {
  BrutalBadge,
  BrutalButton,
  BrutalCard,
  BrutalSurface,
  MoneyText,
} from '../components';
import type {
  Account,
  AccountGroup,
  AccountMonthlyNetFlow,
  AccountRepository,
  SqlDatabase,
  TransactionTemplate,
  TransactionWithDetails,
} from '../db';
import type { CreditCardSummary } from '../lib/creditCard';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';
import { AccountFormSheet } from './accounts/AccountFormSheet';
import { ReconcileBalanceSheet } from './accounts/ReconcileBalanceSheet';
import { TransactionComposerScreen } from './TransactionComposerScreen';

export interface AccountDetailScreenProps {
  db: SqlDatabase;
  accountId: number;
  accountRepo: AccountRepository;
  onBack: () => void;
  onAccountsChanged: () => void;
}

function currentMonthKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function signedAmountForAccount(tx: TransactionWithDetails, accountId: number): number {
  if (tx.type === 'income') return tx.amountCents;
  if (tx.type === 'expense') return -tx.amountCents;
  if (tx.toAccountId === accountId) return tx.amountCents;
  return -(tx.amountCents + tx.feeCents);
}

function transactionTitle(tx: TransactionWithDetails, accountId: number): string {
  if (tx.note?.trim()) return tx.note.trim();
  if (tx.type === 'transfer') {
    return tx.toAccountId === accountId
      ? `Transfer from ${tx.accountName}`
      : `Transfer to ${tx.toAccountName ?? 'Account'}`;
  }
  if (tx.categoryName) return tx.categoryName;
  return tx.type === 'income' ? 'Income' : 'Expense';
}

export function AccountDetailScreen({
  db,
  accountId,
  accountRepo,
  onBack,
  onAccountsChanged,
}: AccountDetailScreenProps) {
  const { colors } = useBrutalTheme();
  const [account, setAccount] = useState<Account | null>(null);
  const [ccSummary, setCcSummary] = useState<CreditCardSummary | null>(null);
  const [groups, setGroups] = useState<AccountGroup[]>([]);
  const [monthKey, setMonthKey] = useState<string>(currentMonthKey);
  const [filterMode, setFilterMode] = useState<'month' | 'all'>('month');
  const [netFlow, setNetFlow] = useState<AccountMonthlyNetFlow>({
    monthKey: currentMonthKey(),
    inflowCents: 0,
    outflowCents: 0,
    netFlowCents: 0,
  });
  const [transactions, setTransactions] = useState<TransactionWithDetails[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  const [reconcileVisible, setReconcileVisible] = useState(false);
  const [payBillTemplate, setPayBillTemplate] = useState<Partial<TransactionTemplate> | null>(
    null,
  );

  const fetchDetailData = useCallback(async () => {
    const [loadedAccount, loadedCcSummary, loadedGroups, loadedFlow, loadedTransactions] =
      await Promise.all([
        accountRepo.getAccountById(accountId),
        accountRepo.getCreditCardSummary(accountId),
        accountRepo.listGroups(),
        accountRepo.getAccountMonthlyNetFlow(accountId, monthKey),
        accountRepo.getAccountTransactions(accountId, {
          monthKey: filterMode === 'month' ? monthKey : undefined,
        }),
      ]);
    return {
      loadedAccount,
      loadedCcSummary,
      loadedGroups,
      loadedFlow,
      loadedTransactions,
    };
  }, [accountRepo, accountId, monthKey, filterMode]);

  const refreshDetailData = useCallback(async () => {
    const {
      loadedAccount,
      loadedCcSummary,
      loadedGroups,
      loadedFlow,
      loadedTransactions,
    } = await fetchDetailData();
    setAccount(loadedAccount);
    setCcSummary(loadedCcSummary);
    setGroups(loadedGroups);
    setNetFlow(loadedFlow);
    setTransactions(loadedTransactions);
  }, [fetchDetailData]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        loadedAccount,
        loadedCcSummary,
        loadedGroups,
        loadedFlow,
        loadedTransactions,
      } = await fetchDetailData();
      if (!cancelled) {
        setAccount(loadedAccount);
        setCcSummary(loadedCcSummary);
        setGroups(loadedGroups);
        setNetFlow(loadedFlow);
        setTransactions(loadedTransactions);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchDetailData]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshDetailData();
    } finally {
      setRefreshing(false);
    }
  };

  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bgCanvas, padding: SPACING.lg }}>
        <BrutalButton label="← BACK" variant="neutral" onPress={onBack} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* Top Bar */}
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
        <BrutalSurface onPress={onBack} accessibilityLabel="Back to accounts" testID="detail-back">
          <Text
            style={{
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.md,
              textAlignVertical: 'center',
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
          numberOfLines={1}
          style={{
            flex: 1,
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.heading,
            color: colors.inkPrimary,
            textAlign: 'center',
          }}
        >
          {account.name}
        </Text>

        <BrutalSurface
          onPress={() => setEditVisible(true)}
          backgroundColor={colors.accentCta}
          accessibilityLabel="Edit account"
          testID="detail-edit-button"
        >
          <Text
            style={{
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.md,
              textAlignVertical: 'center',
              lineHeight: MIN_TOUCH_TARGET,
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkOnAccent,
            }}
          >
            EDIT
          </Text>
        </BrutalSurface>
      </View>

      <FlatList
        data={transactions}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{
          padding: SPACING.lg,
          paddingBottom: SPACING.xxl,
          gap: SPACING.md,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.inkPrimary}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: SPACING.md, marginBottom: SPACING.xs }}>
            {/* Balance Card */}
            <BrutalCard>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: SPACING.xs,
                  marginBottom: SPACING.sm,
                }}
              >
                <BrutalBadge label={account.groupName.toUpperCase()} variant="neutral" />
                <BrutalBadge
                  label={account.groupType.toUpperCase()}
                  variant={account.groupType === 'asset' ? 'income' : 'expense'}
                />
                {account.isHidden ? <BrutalBadge label="ARCHIVED" variant="secondary" /> : null}
              </View>

              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkPrimary,
                }}
              >
                CURRENT BALANCE ({account.currency})
              </Text>
              <MoneyText
                cents={account.currentBalanceCents}
                style={{ fontSize: FONT_SIZE.title, marginTop: SPACING.xs }}
                testID="detail-current-balance"
              />

              {account.groupType === 'liability' && account.currentBalanceCents < 0 ? (
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiMedium,
                    fontSize: FONT_SIZE.caption,
                    color: colors.accentExpense,
                    marginTop: SPACING.xs,
                  }}
                >
                  Liability owed on this account
                </Text>
              ) : null}

              <View style={{ marginTop: SPACING.md }}>
                <BrutalButton
                  label="ADJUST BALANCE"
                  variant="secondary"
                  onPress={() => setReconcileVisible(true)}
                  testID="detail-reconcile-button"
                />
              </View>
            </BrutalCard>

            {/* Credit Card Billing Cycle Card */}
            {ccSummary ? (
              <BrutalCard testID="credit-card-cycle-card">
                <View style={{ gap: SPACING.sm }}>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.caption,
                      color: colors.inkPrimary,
                    }}
                  >
                    STATEMENT CYCLE · CLOSED {ccSummary.lastClosingDate}
                  </Text>

                  <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                    <View
                      style={{
                        flex: 1,
                        padding: SPACING.sm,
                        borderWidth: BORDER_WIDTH,
                        borderColor: colors.inkPrimary,
                        borderRadius: RADIUS.md,
                        backgroundColor: colors.accentExpense,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.uiBold,
                          fontSize: 10,
                          color: colors.inkOnAccent,
                        }}
                      >
                        PAYABLE BILL
                      </Text>
                      <MoneyText
                        cents={ccSummary.payableCents}
                        style={{ fontSize: FONT_SIZE.bodyLarge, color: colors.inkOnAccent }}
                        testID="cc-payable-amount"
                      />
                    </View>
                    <View
                      style={{
                        flex: 1,
                        padding: SPACING.sm,
                        borderWidth: BORDER_WIDTH,
                        borderColor: colors.inkPrimary,
                        borderRadius: RADIUS.md,
                        backgroundColor: colors.bgCanvas,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.uiBold,
                          fontSize: 10,
                          color: colors.inkPrimary,
                        }}
                      >
                        OUTSTANDING (UNBILLED)
                      </Text>
                      <MoneyText
                        cents={ccSummary.unbilledCents}
                        style={{ fontSize: FONT_SIZE.bodyLarge }}
                        testID="cc-unbilled-amount"
                      />
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.monoMedium,
                        fontSize: FONT_SIZE.caption,
                        color: colors.inkPrimary,
                      }}
                    >
                      Next Close: {ccSummary.nextClosingDate}
                    </Text>
                    {ccSummary.paymentDueDate ? (
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.monoBold,
                          fontSize: FONT_SIZE.caption,
                          color: colors.inkPrimary,
                        }}
                      >
                        Due: {ccSummary.paymentDueDate}
                      </Text>
                    ) : null}
                  </View>

                  {ccSummary.availableCreditCents !== null ? (
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.monoMedium,
                        fontSize: FONT_SIZE.caption,
                        color: colors.inkPrimary,
                      }}
                    >
                      Available Credit: {(ccSummary.availableCreditCents / 100).toFixed(2)}
                    </Text>
                  ) : null}

                  <BrutalButton
                    label="PAY BILL"
                    variant="primary"
                    disabled={ccSummary.payableCents <= 0}
                    onPress={() =>
                      setPayBillTemplate({
                        type: 'transfer',
                        amountCents: ccSummary.payableCents,
                        accountId: ccSummary.linkedAccountId ?? undefined,
                        toAccountId: account.id,
                        note: `${account.name} Bill Payment`,
                      })
                    }
                    testID="cc-pay-bill-button"
                  />
                </View>
              </BrutalCard>
            ) : null}

            {/* Monthly Net Flow */}
            <BrutalCard>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: SPACING.md,
                }}
              >
                <Pressable
                  onPress={() => setMonthKey((m) => shiftMonthKey(m, -1))}
                  accessibilityRole="button"
                  accessibilityLabel="Previous month"
                  style={{
                    minWidth: MIN_TOUCH_TARGET,
                    minHeight: MIN_TOUCH_TARGET,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.bgCanvas,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.body,
                      color: colors.inkPrimary,
                    }}
                  >
                    ‹
                  </Text>
                </Pressable>

                <View style={{ alignItems: 'center' }}>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.caption,
                      color: colors.inkPrimary,
                    }}
                  >
                    MONTHLY NET FLOW
                  </Text>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: FONT_SIZE.bodyLarge,
                      color: colors.inkPrimary,
                    }}
                  >
                    {monthKey}
                  </Text>
                </View>

                <Pressable
                  onPress={() => setMonthKey((m) => shiftMonthKey(m, 1))}
                  accessibilityRole="button"
                  accessibilityLabel="Next month"
                  style={{
                    minWidth: MIN_TOUCH_TARGET,
                    minHeight: MIN_TOUCH_TARGET,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.bgCanvas,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.body,
                      color: colors.inkPrimary,
                    }}
                  >
                    ›
                  </Text>
                </Pressable>
              </View>

              <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                <View
                  style={{
                    flex: 1,
                    padding: SPACING.sm,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: colors.accentIncome,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: 10,
                      color: colors.inkOnAccent,
                    }}
                  >
                    INFLOW
                  </Text>
                  <MoneyText
                    cents={netFlow.inflowCents}
                    style={{ fontSize: FONT_SIZE.caption, color: colors.inkOnAccent }}
                  />
                </View>
                <View
                  style={{
                    flex: 1,
                    padding: SPACING.sm,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: colors.accentExpense,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: 10,
                      color: colors.inkOnAccent,
                    }}
                  >
                    OUTFLOW
                  </Text>
                  <MoneyText
                    cents={netFlow.outflowCents}
                    style={{ fontSize: FONT_SIZE.caption, color: colors.inkOnAccent }}
                  />
                </View>
                <View
                  style={{
                    flex: 1,
                    padding: SPACING.sm,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: colors.bgCanvas,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: 10,
                      color: colors.inkPrimary,
                    }}
                  >
                    NET FLOW
                  </Text>
                  <MoneyText
                    cents={netFlow.netFlowCents}
                    style={{ fontSize: FONT_SIZE.caption }}
                  />
                </View>
              </View>
            </BrutalCard>

            {/* History Filter Header */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: SPACING.xs,
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.heading,
                  color: colors.inkPrimary,
                }}
              >
                History
              </Text>
              <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
                {(['month', 'all'] as const).map((mode) => {
                  const active = filterMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => setFilterMode(mode)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={{
                        minHeight: MIN_TOUCH_TARGET,
                        paddingHorizontal: SPACING.md,
                        justifyContent: 'center',
                        borderWidth: BORDER_WIDTH,
                        borderColor: colors.inkPrimary,
                        borderRadius: RADIUS.md,
                        backgroundColor: active ? colors.accentCta : colors.bgSurface,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.uiBold,
                          fontSize: FONT_SIZE.caption,
                          color: active ? colors.inkOnAccent : colors.inkPrimary,
                        }}
                      >
                        {mode === 'month' ? monthKey : 'ALL'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          <BrutalCard>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              {filterMode === 'month'
                ? `No transactions recorded in ${monthKey} for this account.`
                : 'No transactions recorded for this account yet.'}
            </Text>
          </BrutalCard>
        }
        renderItem={({ item }) => {
          const signedCents = signedAmountForAccount(item, account.id);
          return (
            <BrutalCard>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: SPACING.sm,
                }}
              >
                <View style={{ flex: 1, gap: SPACING.xs }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                    <BrutalBadge label={item.type.toUpperCase()} variant={item.type} />
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.monoMedium,
                        fontSize: FONT_SIZE.caption,
                        color: colors.inkPrimary,
                      }}
                    >
                      {item.dateIso.slice(0, 10)}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.body,
                      color: colors.inkPrimary,
                    }}
                  >
                    {transactionTitle(item, account.id)}
                  </Text>
                  {item.type === 'transfer' && item.feeCents > 0 && item.accountId === account.id ? (
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.uiMedium,
                        fontSize: FONT_SIZE.caption,
                        color: colors.inkPrimary,
                      }}
                    >
                      Includes transfer fee
                    </Text>
                  ) : null}
                </View>

                <MoneyText cents={signedCents} style={{ fontSize: FONT_SIZE.bodyLarge }} />
              </View>
            </BrutalCard>
          );
        }}
      />

      <AccountFormSheet
        visible={editVisible}
        onClose={() => setEditVisible(false)}
        groups={groups}
        account={account}
        accountRepo={accountRepo}
        onSaved={async () => {
          await refreshDetailData();
          onAccountsChanged();
        }}
      />

      <ReconcileBalanceSheet
        visible={reconcileVisible}
        onClose={() => setReconcileVisible(false)}
        account={account}
        accountRepo={accountRepo}
        onReconciled={async () => {
          await refreshDetailData();
          onAccountsChanged();
        }}
      />

      <TransactionComposerScreen
        visible={payBillTemplate !== null}
        onClose={() => setPayBillTemplate(null)}
        db={db}
        initialTemplate={payBillTemplate ?? undefined}
        onSaved={async () => {
          await refreshDetailData();
          onAccountsChanged();
        }}
      />
    </View>
  );
}
