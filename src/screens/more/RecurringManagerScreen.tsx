import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSurface,
  MoneyText,
  useBrutalToast,
} from '../../components';
import {
  AccountRepository,
  CategoryRepository,
  RecurrenceService,
  type Account,
  type Category,
  type RecurrenceFrequency,
  type RecurringRule,
  type SqlDatabase,
} from '../../db';
import { formatCents, parseCents } from '../../lib/money';
import { todayDateKey } from '../../lib/periods';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../../theme/tokens';

export interface RecurringManagerScreenProps {
  db: SqlDatabase;
  onBack: () => void;
}

const FREQUENCIES: { value: RecurrenceFrequency; label: string }[] = [
  { value: 'daily', label: 'DAILY' },
  { value: 'weekly', label: 'WEEKLY' },
  { value: 'monthly', label: 'MONTHLY' },
  { value: 'end_of_month', label: 'END OF MONTH' },
  { value: 'yearly', label: 'YEARLY' },
];

function AddRuleBody({
  accounts,
  categories,
  recurrenceService,
  onSaved,
  onClose,
}: {
  accounts: Account[];
  categories: Category[];
  recurrenceService: RecurrenceService;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [planKind, setPlanKind] = useState<'recurring' | 'emi'>('recurring');
  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [amountText, setAmountText] = useState('');
  const [accountId, setAccountId] = useState<number | null>(accounts[0]?.id ?? null);
  const [categoryId, setCategoryId] = useState<number | null>(
    categories.find((c) => c.type === 'expense')?.id ?? null,
  );
  const [frequency, setFrequency] = useState<RecurrenceFrequency>('monthly');
  const [monthsText, setMonthsText] = useState('6');
  const [startDate, setStartDate] = useState(() => todayDateKey());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const matchingCategories = categories.filter((c) => c.type === txType && c.parentId === null);

  const handleCreate = async () => {
    if (!accountId) {
      showToast('Create an account first', { variant: 'expense' });
      return;
    }
    let amountCents: number;
    try {
      amountCents = parseCents(amountText);
      if (amountCents <= 0) throw new Error('non-positive');
    } catch {
      showToast('Enter a valid amount > 0', { variant: 'expense' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate.trim())) {
      showToast('Use YYYY-MM-DD date format', { variant: 'expense' });
      return;
    }

    setSaving(true);
    try {
      if (planKind === 'emi') {
        const months = Number(monthsText.trim());
        if (!Number.isInteger(months) || months < 2 || months > 120) {
          showToast('EMI months must be between 2 and 120', { variant: 'expense' });
          setSaving(false);
          return;
        }
        await recurrenceService.createInstallmentPlan({
          template: {
            type: txType,
            accountId,
            categoryId,
            note: note.trim() || 'Installment EMI',
          },
          totalAmountCents: amountCents,
          months,
          firstDueDate: startDate.trim(),
        });
        showToast(`Created ${months}-month EMI plan`, { variant: 'income' });
      } else {
        await recurrenceService.createRecurringRule({
          template: {
            type: txType,
            amountCents,
            accountId,
            categoryId,
            note: note.trim() || 'Recurring entry',
          },
          frequency,
          nextRunDate: startDate.trim(),
        });
        showToast('Created recurring rule', { variant: 'income' });
      }
      await onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create rule', {
        variant: 'expense',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ maxHeight: 540 }}
        contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.sm }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
          {(['recurring', 'emi'] as const).map((kind) => {
            const active = planKind === kind;
            return (
              <Pressable
                key={kind}
                onPress={() => setPlanKind(kind)}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: active ? colors.accentCta : colors.bgSurface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.caption,
                    color: active ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {kind === 'recurring' ? 'RECURRING' : 'EMI INSTALLMENT'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
          {(['expense', 'income'] as const).map((t) => {
            const active = txType === t;
            return (
              <Pressable
                key={t}
                onPress={() => {
                  setTxType(t);
                  const first = categories.find((c) => c.type === t && c.parentId === null);
                  setCategoryId(first?.id ?? null);
                }}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: active
                    ? t === 'expense'
                      ? colors.accentExpense
                      : colors.accentIncome
                    : colors.bgSurface,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.caption,
                    color: active ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {t.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <BrutalInput
          label={planKind === 'emi' ? 'Total Purchase Amount' : 'Amount'}
          mono
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />

        {planKind === 'emi' ? (
          <BrutalInput
            label="Number of Monthly Installments"
            mono
            value={monthsText}
            onChangeText={setMonthsText}
            keyboardType="number-pad"
            placeholder="6"
          />
        ) : (
          <View style={{ gap: SPACING.xs }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              FREQUENCY
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
              {FREQUENCIES.map((freq) => {
                const selected = frequency === freq.value;
                return (
                  <Pressable
                    key={freq.value}
                    onPress={() => setFrequency(freq.value)}
                    style={{
                      minHeight: MIN_TOUCH_TARGET,
                      paddingHorizontal: SPACING.sm,
                      borderWidth: BORDER_WIDTH,
                      borderColor: colors.inkPrimary,
                      borderRadius: RADIUS.md,
                      backgroundColor: selected ? colors.accentTransfer : colors.bgSurface,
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
                      {freq.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <BrutalInput
          label="First / Next Run Date"
          mono
          value={startDate}
          onChangeText={setStartDate}
          placeholder="YYYY-MM-DD"
        />

        <View style={{ gap: SPACING.xs }}>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            ACCOUNT
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: SPACING.xs }}
          >
            {accounts.map((acc) => {
              const selected = acc.id === accountId;
              return (
                <Pressable
                  key={acc.id}
                  onPress={() => setAccountId(acc.id)}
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
                    {acc.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={{ gap: SPACING.xs }}>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            CATEGORY
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: SPACING.xs }}
          >
            {matchingCategories.map((cat) => {
              const selected = cat.id === categoryId;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setCategoryId(cat.id)}
                  style={{
                    minHeight: MIN_TOUCH_TARGET,
                    paddingHorizontal: SPACING.sm,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: selected
                      ? (cat.color ?? colors.accentCta)
                      : colors.bgSurface,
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
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <BrutalInput label="Note" value={note} onChangeText={setNote} placeholder="Rent, Netflix, Phone…" />

        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <BrutalButton label="CANCEL" variant="neutral" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label="CREATE"
              variant="primary"
              onPress={handleCreate}
              disabled={saving}
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function RecurringManagerScreen({ db, onBack }: RecurringManagerScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const recurrenceService = useMemo(() => new RecurrenceService(db), [db]);
  const accountRepo = useMemo(() => new AccountRepository(db), [db]);
  const categoryRepo = useMemo(() => new CategoryRepository(db), [db]);

  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [addVisible, setAddVisible] = useState(false);

  const fetchData = useCallback(async () => {
    const [loadedRules, loadedAccounts, loadedCategories] = await Promise.all([
      recurrenceService.listRules(),
      accountRepo.listAccounts({ includeHidden: false }),
      categoryRepo.listCategories(),
    ]);
    return { loadedRules, loadedAccounts, loadedCategories };
  }, [recurrenceService, accountRepo, categoryRepo]);

  const refreshData = useCallback(async () => {
    const { loadedRules, loadedAccounts, loadedCategories } = await fetchData();
    setRules(loadedRules);
    setAccounts(loadedAccounts);
    setCategories(loadedCategories);
  }, [fetchData]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { loadedRules, loadedAccounts, loadedCategories } = await fetchData();
      if (!cancelled) {
        setRules(loadedRules);
        setAccounts(loadedAccounts);
        setCategories(loadedCategories);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchData]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const handleRunDue = async () => {
    const res = await recurrenceService.processDueRecurrences();
    if (res.postedTransactions.length === 0) {
      showToast('No recurring entries due today', { variant: 'neutral' });
    } else {
      showToast(`Posted ${res.postedTransactions.length} due entry(s)`, { variant: 'income' });
      await refreshData();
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
          numberOfLines={1}
          style={{
            flex: 1,
            textAlign: 'center',
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.bodyLarge,
            color: colors.inkPrimary,
          }}
        >
          Recurring & EMI
        </Text>

        <BrutalSurface
          onPress={() => setAddVisible(true)}
          backgroundColor={colors.accentCta}
          accessibilityLabel="Add recurring rule"
        >
          <Text
            style={{
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.md,
              lineHeight: MIN_TOUCH_TARGET,
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkOnAccent,
            }}
          >
            + ADD
          </Text>
        </BrutalSurface>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        <BrutalButton label="POST DUE ENTRIES NOW" variant="secondary" onPress={handleRunDue} />

        {rules.length === 0 ? (
          <BrutalCard>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              No recurring rules or EMI installment plans yet. Tap + ADD to automate fixed entries.
            </Text>
          </BrutalCard>
        ) : (
          rules.map((rule) => {
            const isComplete =
              rule.installmentsTotal !== null && rule.installmentsDone >= rule.installmentsTotal;
            return (
              <BrutalCard key={rule.id}>
                <View style={{ gap: SPACING.sm }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
                      <BrutalBadge
                        label={rule.frequency.replace(/_/g, ' ').toUpperCase()}
                        variant="transfer"
                      />
                      {rule.installmentsTotal !== null ? (
                        <BrutalBadge
                          label={
                            isComplete
                              ? `COMPLETED ${rule.installmentsDone}/${rule.installmentsTotal}`
                              : `EMI ${rule.installmentsDone}/${rule.installmentsTotal}`
                          }
                          variant={isComplete ? 'income' : 'cta'}
                        />
                      ) : null}
                    </View>
                    <MoneyText cents={rule.template.amountCents} />
                  </View>

                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.bodyLarge,
                      color: colors.inkPrimary,
                    }}
                  >
                    {rule.template.note || 'Recurring entry'}
                  </Text>

                  <View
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
                      {isComplete
                        ? `Total: ${formatCents(rule.template.totalAmountCents ?? rule.template.amountCents)}`
                        : `Next: ${rule.nextRunDate}`}
                    </Text>
                    <BrutalButton
                      label="DELETE"
                      variant="expense"
                      onPress={async () => {
                        await recurrenceService.deleteRule(rule.id);
                        showToast('Rule deleted', { variant: 'expense' });
                        await refreshData();
                      }}
                    />
                  </View>
                </View>
              </BrutalCard>
            );
          })
        )}
      </ScrollView>

      <BrutalBottomSheet
        visible={addVisible}
        onClose={() => setAddVisible(false)}
        title="New Schedule / EMI"
      >
        {addVisible ? (
          <AddRuleBody
            accounts={accounts}
            categories={categories}
            recurrenceService={recurrenceService}
            onSaved={refreshData}
            onClose={() => setAddVisible(false)}
          />
        ) : null}
      </BrutalBottomSheet>
    </View>
  );
}
