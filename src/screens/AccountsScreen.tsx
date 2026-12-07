import { useCallback, useMemo, useState, useEffect } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalButton,
  BrutalCard,
  MoneyText,
} from '../components';
import {
  AccountRepository,
  type Account,
  type AccountGroup,
  type AccountGroupSection,
  type NetWorthSummary,
  type SqlDatabase,
} from '../db';
import { usePrivacy } from '../theme/PrivacyContext';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';
import { AccountDetailScreen } from './AccountDetailScreen';
import { AccountFormSheet } from './accounts/AccountFormSheet';

export interface AccountsScreenProps {
  db: SqlDatabase;
}

export function AccountsScreen({ db }: AccountsScreenProps) {
  const { colors } = useBrutalTheme();
  const { hideBalances, toggleHideBalances } = usePrivacy();
  const accountRepo = useMemo(() => new AccountRepository(db), [db]);

  const [sections, setSections] = useState<AccountGroupSection[]>([]);
  const [netWorth, setNetWorth] = useState<NetWorthSummary>({
    assetsCents: 0,
    liabilitiesCents: 0,
    netWorthCents: 0,
  });
  const [groups, setGroups] = useState<AccountGroup[]>([]);
  const [includeHidden, setIncludeHidden] = useState(false);
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Record<number, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [formVisible, setFormVisible] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [defaultGroupId, setDefaultGroupId] = useState<number | undefined>();

  const loadAccounts = useCallback(async () => {
    const [grouped, summary, allGroups] = await Promise.all([
      accountRepo.getGroupedAccounts({ includeHidden }),
      accountRepo.getNetWorthSummary(),
      accountRepo.listGroups(),
    ]);
    return { grouped, summary, allGroups };
  }, [accountRepo, includeHidden]);

  const refreshAccounts = useCallback(async () => {
    const { grouped, summary, allGroups } = await loadAccounts();
    setSections(grouped);
    setNetWorth(summary);
    setGroups(allGroups);
  }, [loadAccounts]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { grouped, summary, allGroups } = await loadAccounts();
      if (!cancelled) {
        setSections(grouped);
        setNetWorth(summary);
        setGroups(allGroups);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadAccounts]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAccounts();
    } finally {
      setRefreshing(false);
    }
  };

  const toggleGroupCollapsed = (groupId: number) => {
    setCollapsedGroupIds((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const openCreateSheet = (groupId?: number) => {
    setEditingAccount(null);
    setDefaultGroupId(groupId);
    setFormVisible(true);
  };

  if (selectedAccountId !== null) {
    return (
      <AccountDetailScreen
        db={db}
        accountId={selectedAccountId}
        accountRepo={accountRepo}
        onBack={() => setSelectedAccountId(null)}
        onAccountsChanged={refreshAccounts}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* Sticky Net Worth Banner */}
      <View
        testID="sticky-net-worth-banner"
        style={{
          backgroundColor: colors.bgSurface,
          borderBottomColor: colors.inkPrimary,
          borderBottomWidth: BORDER_WIDTH,
          paddingHorizontal: SPACING.lg,
          paddingTop: SPACING.md,
          paddingBottom: SPACING.md,
          gap: SPACING.sm,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              NET WORTH (ASSETS − LIABILITIES)
            </Text>
            <MoneyText
              cents={netWorth.netWorthCents}
              style={{ fontSize: FONT_SIZE.title }}
              testID="net-worth-value"
            />
          </View>
          <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
            <Pressable
              onPress={toggleHideBalances}
              accessibilityRole="button"
              accessibilityLabel={hideBalances ? 'Show balances' : 'Hide balances'}
              testID="accounts-hide-balances-toggle"
              style={{
                minWidth: MIN_TOUCH_TARGET,
                minHeight: MIN_TOUCH_TARGET,
                paddingHorizontal: SPACING.sm,
                justifyContent: 'center',
                alignItems: 'center',
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: hideBalances ? colors.accentCta : colors.bgCanvas,
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.caption,
                  color: hideBalances ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                {hideBalances ? 'SHOW' : 'HIDE'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setIncludeHidden((prev) => !prev)}
              accessibilityRole="button"
              accessibilityLabel="Toggle archived accounts"
              testID="toggle-archived-accounts"
              style={{
                minHeight: MIN_TOUCH_TARGET,
                paddingHorizontal: SPACING.md,
                justifyContent: 'center',
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: includeHidden ? colors.accentSecondary : colors.bgCanvas,
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.caption,
                  color: includeHidden ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                {includeHidden ? 'ARCHIVED: ON' : 'ARCHIVED: OFF'}
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View
            style={{
              flex: 1,
              paddingHorizontal: SPACING.md,
              paddingVertical: SPACING.sm,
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
              ASSETS
            </Text>
            <MoneyText
              cents={netWorth.assetsCents}
              style={{ fontSize: FONT_SIZE.body, color: colors.inkOnAccent }}
              testID="assets-value"
            />
          </View>

          <View
            style={{
              flex: 1,
              paddingHorizontal: SPACING.md,
              paddingVertical: SPACING.sm,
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
              LIABILITIES
            </Text>
            <MoneyText
              cents={netWorth.liabilitiesCents}
              style={{ fontSize: FONT_SIZE.body, color: colors.inkOnAccent }}
              testID="liabilities-value"
            />
          </View>
        </View>
      </View>

      {/* Scrollable Grouped Accounts */}
      <ScrollView
        style={{ flex: 1 }}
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
      >
        <BrutalButton
          label="+ NEW ACCOUNT"
          variant="primary"
          onPress={() => openCreateSheet()}
          testID="new-account-button"
        />

        {sections.map((section) => {
          const collapsed = Boolean(collapsedGroupIds[section.group.id]);
          const isLiability = section.group.type === 'liability';
          return (
            <View key={section.group.id} style={{ gap: SPACING.sm }}>
              <Pressable
                onPress={() => toggleGroupCollapsed(section.group.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded: !collapsed }}
                testID={`group-header-${section.group.id}`}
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
                  backgroundColor: colors.bgSurface,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.body,
                      color: colors.inkPrimary,
                    }}
                  >
                    {collapsed ? '▸' : '▾'} {section.group.name.toUpperCase()}
                  </Text>
                  <BrutalBadge
                    label={String(section.accounts.length)}
                    variant={isLiability ? 'expense' : 'income'}
                  />
                </View>

                <MoneyText cents={section.totalBalanceCents} style={{ fontSize: FONT_SIZE.body }} />
              </Pressable>

              {!collapsed ? (
                section.accounts.length === 0 ? (
                  <BrutalCard
                    onPress={() => openCreateSheet(section.group.id)}
                    accessibilityLabel={`Add account to ${section.group.name}`}
                  >
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.uiMedium,
                        fontSize: FONT_SIZE.caption,
                        color: colors.inkPrimary,
                      }}
                    >
                      {`No ${section.group.name.toLowerCase()} yet — tap to add one`}
                    </Text>
                  </BrutalCard>
                ) : (
                  <View style={{ gap: SPACING.sm }}>
                    {section.accounts.map((account) => (
                      <BrutalCard
                        key={account.id}
                        onPress={() => setSelectedAccountId(account.id)}
                        accessibilityLabel={`Open ${account.name} details`}
                        testID={`account-card-${account.id}`}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: SPACING.sm,
                          }}
                        >
                          <View style={{ flex: 1, gap: SPACING.xs }}>
                            <Text
                              numberOfLines={1}
                              style={{
                                fontFamily: FONT_FAMILY.uiBold,
                                fontSize: FONT_SIZE.bodyLarge,
                                color: colors.inkPrimary,
                              }}
                            >
                              {account.name}
                            </Text>
                            <View
                              style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}
                            >
                              <Text
                                style={{
                                  fontFamily: FONT_FAMILY.monoMedium,
                                  fontSize: FONT_SIZE.caption,
                                  color: colors.inkPrimary,
                                }}
                              >
                                {account.currency}
                              </Text>
                              {account.isHidden ? (
                                <BrutalBadge label="ARCHIVED" variant="secondary" />
                              ) : null}
                            </View>
                          </View>

                          <MoneyText
                            cents={account.currentBalanceCents}
                            style={{ fontSize: FONT_SIZE.bodyLarge }}
                          />
                        </View>
                      </BrutalCard>
                    ))}
                  </View>
                )
              ) : null}
            </View>
          );
        })}
      </ScrollView>

      <AccountFormSheet
        visible={formVisible}
        onClose={() => setFormVisible(false)}
        groups={groups}
        account={editingAccount}
        defaultGroupId={defaultGroupId}
        accountRepo={accountRepo}
        onSaved={() => {
          refreshAccounts();
        }}
      />
    </View>
  );
}
