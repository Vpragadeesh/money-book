import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalCalculatorKeypad,
  BrutalCard,
  BrutalInput,
  BrutalSurface,
  MoneyText,
  ReceiptLightboxModal,
  TagChipInput,
  useBrutalToast,
} from '../components';
import {
  AccountRepository,
  BookmarkRepository,
  BudgetRepository,
  CategoryRepository,
  LedgerRepository,
  SettingsRepository,
  TagRepository,
  type Account,
  type Bookmark,
  type Category,
  type SqlDatabase,
  type Tag,
  type TransactionTemplate,
  type TransactionType,
  type TransactionWithDetails,
} from '../db';
import {
  applyCalculatorKey,
  evaluateToCents,
  hasPendingOperator,
} from '../lib/calculator';
import { categoryGlyph } from '../lib/categoryIcons';
import { formatCents } from '../lib/money';
import {
  buildLocalDateIso,
  currentTimeHM,
  formatTimeHM,
  todayDateKey,
} from '../lib/periods';
import { acquireAndCompressReceipt } from '../lib/receipts';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';
import { CategoryManagerScreen } from './CategoryManagerScreen';
import { DateTimePickerSheet } from './ledger/DateTimePickerSheet';

export interface TransactionComposerScreenProps {
  visible: boolean;
  onClose: () => void;
  db: SqlDatabase;
  editingTransaction?: TransactionWithDetails | null;
  initialDateKey?: string;
  initialTemplate?: Partial<TransactionTemplate>;
  onSaved: () => void;
}

function centsToExpr(cents: number): string {
  if (cents === 0) return '0';
  const raw = (cents / 100).toFixed(2);
  return raw.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

function ComposerBody({
  onClose,
  db,
  editingTransaction,
  initialDateKey,
  initialTemplate,
  onSaved,
}: Omit<TransactionComposerScreenProps, 'visible'>) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const accountRepo = useMemo(() => new AccountRepository(db), [db]);
  const bookmarkRepo = useMemo(() => new BookmarkRepository(db), [db]);
  const budgetRepo = useMemo(() => new BudgetRepository(db), [db]);
  const categoryRepo = useMemo(() => new CategoryRepository(db), [db]);
  const ledgerRepo = useMemo(() => new LedgerRepository(db), [db]);
  const settingsRepo = useMemo(() => new SettingsRepository(db), [db]);
  const tagRepo = useMemo(() => new TagRepository(db), [db]);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [subcategoriesEnabled, setSubcategoriesEnabled] = useState(false);

  const [txType, setTxType] = useState<TransactionType>(
    editingTransaction?.type ?? initialTemplate?.type ?? 'expense',
  );
  const [amountExpr, setAmountExpr] = useState(
    editingTransaction
      ? centsToExpr(editingTransaction.amountCents)
      : initialTemplate?.amountCents
        ? centsToExpr(initialTemplate.amountCents)
        : '0',
  );
  const [feeExpr, setFeeExpr] = useState(
    editingTransaction
      ? centsToExpr(editingTransaction.feeCents)
      : initialTemplate?.feeCents
        ? centsToExpr(initialTemplate.feeCents)
        : '0',
  );
  const [keypadTarget, setKeypadTarget] = useState<'amount' | 'fee' | null>('amount');

  const [accountId, setAccountId] = useState<number | null>(
    editingTransaction?.accountId ?? initialTemplate?.accountId ?? null,
  );
  const [toAccountId, setToAccountId] = useState<number | null>(
    editingTransaction?.toAccountId ?? initialTemplate?.toAccountId ?? null,
  );
  const [categoryId, setCategoryId] = useState<number | null>(
    editingTransaction?.categoryId ?? initialTemplate?.categoryId ?? null,
  );

  const [dateKey, setDateKey] = useState(
    editingTransaction
      ? editingTransaction.dateIso.slice(0, 10)
      : (initialDateKey ?? todayDateKey()),
  );
  const [timeHM, setTimeHM] = useState(
    editingTransaction ? formatTimeHM(editingTransaction.dateIso) : currentTimeHM(),
  );
  const [note, setNote] = useState(editingTransaction?.note ?? initialTemplate?.note ?? '');
  const [memo, setMemo] = useState(editingTransaction?.memo ?? initialTemplate?.memo ?? '');
  const [selectedTags, setSelectedTags] = useState<string[]>(
    editingTransaction?.tags?.map((t) => t.name) ?? initialTemplate?.tagNames ?? [],
  );
  const [receiptPath, setReceiptPath] = useState<string | null>(
    editingTransaction?.receiptPath ?? null,
  );
  const [lightboxVisible, setLightboxVisible] = useState(false);

  const [dateSheetVisible, setDateSheetVisible] = useState(false);
  const [accountPickerFor, setAccountPickerFor] = useState<'from' | 'to' | null>(null);
  const [categorySheetVisible, setCategorySheetVisible] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const fetchFormMetadata = useCallback(async () => {
    const [loadedAccounts, loadedCategories, subsEnabled, loadedTags, loadedBookmarks] =
      await Promise.all([
        accountRepo.listAccounts({ includeHidden: false }),
        categoryRepo.listCategories(),
        settingsRepo.getSubcategoriesEnabled(),
        tagRepo.listTags(),
        bookmarkRepo.listBookmarks(),
      ]);
    return {
      loadedAccounts,
      loadedCategories,
      subsEnabled,
      loadedTags,
      loadedBookmarks,
    };
  }, [accountRepo, bookmarkRepo, categoryRepo, settingsRepo, tagRepo]);

  const reloadCategories = useCallback(async () => {
    const { loadedAccounts, loadedCategories, subsEnabled, loadedTags, loadedBookmarks } =
      await fetchFormMetadata();
    setAccounts(loadedAccounts);
    setCategories(loadedCategories);
    setSubcategoriesEnabled(subsEnabled);
    setAvailableTags(loadedTags);
    setBookmarks(loadedBookmarks);
  }, [fetchFormMetadata]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { loadedAccounts, loadedCategories, subsEnabled, loadedTags, loadedBookmarks } =
        await fetchFormMetadata();
      if (cancelled) return;
      setAccounts(loadedAccounts);
      setCategories(loadedCategories);
      setSubcategoriesEnabled(subsEnabled);
      setAvailableTags(loadedTags);
      setBookmarks(loadedBookmarks);

      // Sensible defaults for fast one-handed entry
      if (!editingTransaction) {
        if (loadedAccounts.length > 0) {
          setAccountId((prev) => prev ?? loadedAccounts[0].id);
        }
        if (loadedAccounts.length > 1) {
          setToAccountId((prev) => prev ?? loadedAccounts[1].id);
        }
        if (!initialTemplate?.type || initialTemplate.type !== 'transfer') {
          const targetType = initialTemplate?.type ?? 'expense';
          const defaultCat = loadedCategories.find(
            (c) => c.type === targetType && c.parentId === null,
          );
          if (defaultCat) {
            setCategoryId((prev) => prev ?? defaultCat.id);
          }
        }
      } else if (!editingTransaction.tags) {
        const txTags = await tagRepo.getTransactionTags(editingTransaction.id);
        if (!cancelled) {
          setSelectedTags(txTags.map((t) => t.name));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchFormMetadata, editingTransaction, initialTemplate, tagRepo]);

  const handleTypeChange = (nextType: TransactionType) => {
    setTxType(nextType);
    if (nextType === 'transfer') {
      setCategoryId(null);
      if (!toAccountId && accounts.length > 1) {
        const other = accounts.find((a) => a.id !== accountId);
        if (other) setToAccountId(other.id);
      }
    } else {
      const matchingCats = categories.filter((c) => c.type === nextType);
      const currentValid = matchingCats.some((c) => c.id === categoryId);
      if (!currentValid) {
        setCategoryId(matchingCats[0]?.id ?? null);
      }
    }
  };

  const handleKeypadPress = (key: string) => {
    if (keypadTarget === 'fee') {
      setFeeExpr((prev) => applyCalculatorKey(prev, key));
    } else {
      setAmountExpr((prev) => applyCalculatorKey(prev, key));
    }
  };

  const evaluatePreview = (expr: string): number | null => {
    try {
      return evaluateToCents(expr);
    } catch {
      return null;
    }
  };

  const amountPreviewCents = evaluatePreview(amountExpr);
  const feePreviewCents = evaluatePreview(feeExpr);

  const selectedAccount = accounts.find((a) => a.id === accountId) ?? null;
  const selectedToAccount = accounts.find((a) => a.id === toAccountId) ?? null;
  const selectedCategory = categories.find((c) => c.id === categoryId) ?? null;

  const filteredCategories = useMemo(() => {
    if (txType === 'transfer') return [];
    const byType = categories.filter((c) => c.type === txType);
    if (!subcategoriesEnabled) {
      return byType.filter((c) => c.parentId === null);
    }
    const parents = byType.filter((c) => c.parentId === null);
    const childrenMap = new Map<number, Category[]>();
    for (const c of byType) {
      if (c.parentId !== null) {
        const list = childrenMap.get(c.parentId) ?? [];
        list.push(c);
        childrenMap.set(c.parentId, list);
      }
    }
    const ordered: Category[] = [];
    for (const parent of parents) {
      ordered.push(parent);
      const kids = childrenMap.get(parent.id);
      if (kids) ordered.push(...kids);
    }
    return ordered;
  }, [categories, txType, subcategoriesEnabled]);

  const persistTransaction = async (continueAfterSave: boolean) => {
    let resolvedAmountCents: number;
    try {
      resolvedAmountCents = evaluateToCents(amountExpr);
    } catch {
      showToast('Invalid amount expression', { variant: 'expense' });
      return;
    }
    if (resolvedAmountCents <= 0) {
      showToast('Amount must be greater than 0', { variant: 'expense' });
      return;
    }

    if (!accountId) {
      showToast('Create or select an account first', { variant: 'expense' });
      return;
    }

    let resolvedFeeCents = 0;
    if (txType === 'transfer') {
      try {
        resolvedFeeCents = evaluateToCents(feeExpr || '0');
      } catch {
        showToast('Invalid fee expression', { variant: 'expense' });
        return;
      }
      if (resolvedFeeCents < 0) {
        showToast('Fee cannot be negative', { variant: 'expense' });
        return;
      }
      if (!toAccountId) {
        showToast('Select a destination account', { variant: 'expense' });
        return;
      }
      if (toAccountId === accountId) {
        showToast('Source and destination accounts must differ', { variant: 'expense' });
        return;
      }
    }

    setSaving(true);
    try {
      const dateIso = buildLocalDateIso(dateKey, timeHM);
      const payload = {
        type: txType,
        amountCents: resolvedAmountCents,
        feeCents: txType === 'transfer' ? resolvedFeeCents : 0,
        accountId,
        toAccountId: txType === 'transfer' ? toAccountId : null,
        categoryId: txType === 'transfer' ? null : categoryId,
        dateIso,
        note: note.trim() || null,
        memo: memo.trim() || null,
        receiptPath,
        tagNames: selectedTags,
      };

      if (editingTransaction) {
        await ledgerRepo.updateTransaction(editingTransaction.id, payload);
        showToast('Entry updated', { variant: 'cta' });
        onSaved();
        onClose();
      } else {
        await ledgerRepo.createTransaction(payload);

        let budgetToastShown = false;
        if (txType === 'expense' && (await settingsRepo.getBudgetAlertsEnabled())) {
          const monthStartDay = await settingsRepo.getMonthStartDay();
          const alerts = await budgetRepo.evaluateExpenseCrossedAlerts({
            categoryId,
            amountCents: resolvedAmountCents,
            dateIso,
            monthStartDay,
          });
          if (alerts.length > 0) {
            const top = alerts.find((a) => a.threshold === 'over') ?? alerts[0];
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
              () => undefined,
            );
            showToast(
              top.threshold === 'over'
                ? `OVER BUDGET: ${top.categoryName} (${top.percentUsed}%)`
                : `NEARING LIMIT: ${top.categoryName} (${top.percentUsed}%)`,
              { variant: top.threshold === 'over' ? 'expense' : 'cta', durationMs: 3600 },
            );
            budgetToastShown = true;
          }
        }

        if (!budgetToastShown) {
          showToast(`Saved ${formatCents(resolvedAmountCents)}`, { variant: txType });
        }
        onSaved();
        if (continueAfterSave) {
          setAmountExpr('0');
          setFeeExpr('0');
          setNote('');
          setMemo('');
          setSelectedTags([]);
          setReceiptPath(null);
          setKeypadTarget('amount');
          const refreshedTags = await tagRepo.listTags();
          setAvailableTags(refreshedTags);
        } else {
          onClose();
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save entry', {
        variant: 'expense',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTransaction) return;
    setSaving(true);
    try {
      await ledgerRepo.deleteTransaction(editingTransaction.id);
      showToast('Entry deleted', { variant: 'expense' });
      onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete entry', {
        variant: 'expense',
      });
    } finally {
      setSaving(false);
    }
  };

  if (categoryManagerOpen) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
        <CategoryManagerScreen
          db={db}
          onBack={() => setCategoryManagerOpen(false)}
          onChanged={reloadCategories}
        />
        <ReceiptLightboxModal
        visible={lightboxVisible}
        uri={receiptPath}
        onClose={() => setLightboxVisible(false)}
      />
    </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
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
        <BrutalSurface onPress={onClose} accessibilityLabel="Close composer">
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
            flex: 1,
            textAlign: 'center',
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.heading,
            color: colors.inkPrimary,
          }}
        >
          {editingTransaction ? 'Edit Entry' : 'New Entry'}
        </Text>

        {editingTransaction ? (
          <BrutalSurface
            onPress={handleDelete}
            backgroundColor={colors.accentExpense}
            accessibilityLabel="Delete entry"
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
              DELETE
            </Text>
          </BrutalSurface>
        ) : (
          <View style={{ width: MIN_TOUCH_TARGET }} />
        )}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.lg }}
        keyboardShouldPersistTaps="handled"
      >
        {/* 1-Tap Bookmarks Quick-Bar */}
        {bookmarks.length > 0 && !editingTransaction ? (
          <View style={{ gap: 4 }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: 10,
                color: colors.inkPrimary,
              }}
            >
              BOOKMARKS (1-TAP FILL)
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: SPACING.xs }}
            >
              {bookmarks.map((bm) => (
                <Pressable
                  key={bm.id}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => undefined);
                    setTxType(bm.template.type);
                    setAmountExpr(centsToExpr(bm.template.amountCents));
                    setFeeExpr(centsToExpr(bm.template.feeCents ?? 0));
                    setAccountId(bm.template.accountId);
                    setToAccountId(bm.template.toAccountId ?? null);
                    setCategoryId(bm.template.categoryId ?? null);
                    setNote(bm.template.note ?? bm.label);
                    setMemo(bm.template.memo ?? '');
                    setSelectedTags(bm.template.tagNames ?? []);
                    showToast(`Applied ★ ${bm.label}`, { variant: 'secondary' });
                  }}
                  style={{
                    minHeight: 40,
                    paddingHorizontal: SPACING.sm,
                    borderWidth: 2,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: colors.accentSecondary,
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.caption,
                      color: colors.inkOnAccent,
                    }}
                  >
                    ★ {bm.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* 3-Way Segmented Type Switcher */}
        <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
          {(['expense', 'income', 'transfer'] as const).map((type) => {
            const active = txType === type;
            const activeBg =
              type === 'expense'
                ? colors.accentExpense
                : type === 'income'
                  ? colors.accentIncome
                  : colors.accentTransfer;
            return (
              <Pressable
                key={type}
                onPress={() => handleTypeChange(type)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                testID={`composer-type-${type}`}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: active ? activeBg : colors.bgSurface,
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
                  {type.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Amount Display (focuses custom keypad) */}
        <BrutalCard
          onPress={() => setKeypadTarget('amount')}
          backgroundColor={keypadTarget === 'amount' ? colors.accentCta : colors.bgSurface}
          accessibilityLabel="Amount input"
          testID="composer-amount-display"
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: keypadTarget === 'amount' ? colors.inkOnAccent : colors.inkPrimary,
              }}
            >
              AMOUNT {keypadTarget === 'amount' ? '· KEYPAD ACTIVE' : '· TAP TO EDIT'}
            </Text>
            {hasPendingOperator(amountExpr) && amountPreviewCents !== null ? (
              <BrutalBadge label={`= ${formatCents(amountPreviewCents)}`} variant="neutral" />
            ) : null}
          </View>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              fontFamily: FONT_FAMILY.monoExtraBold,
              fontSize: FONT_SIZE.title,
              color: keypadTarget === 'amount' ? colors.inkOnAccent : colors.inkPrimary,
              marginTop: SPACING.xs,
            }}
          >
            {amountExpr}
          </Text>
        </BrutalCard>

        {/* Date & Time + Account Pickers */}
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <BrutalCard
              onPress={() => {
                setKeypadTarget(null);
                setDateSheetVisible(true);
              }}
              accessibilityLabel="Pick date and time"
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkPrimary,
                }}
              >
                DATE & TIME
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: FONT_FAMILY.monoBold,
                  fontSize: FONT_SIZE.body,
                  color: colors.inkPrimary,
                  marginTop: SPACING.xs,
                }}
              >
                {`${dateKey} · ${timeHM}`}
              </Text>
            </BrutalCard>
          </View>
        </View>

        {/* Account & Category / Transfer Destination */}
        <BrutalCard
          onPress={() => {
            setKeypadTarget(null);
            setAccountPickerFor('from');
          }}
          accessibilityLabel={txType === 'transfer' ? 'Select source account' : 'Select account'}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            {txType === 'transfer' ? 'FROM ACCOUNT' : 'ACCOUNT'}
          </Text>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: SPACING.xs,
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.bodyLarge,
                color: colors.inkPrimary,
              }}
            >
              {selectedAccount ? selectedAccount.name : 'No accounts available'}
            </Text>
            {selectedAccount ? <MoneyText cents={selectedAccount.currentBalanceCents} /> : null}
          </View>
        </BrutalCard>

        {txType === 'transfer' ? (
          <>
            <BrutalCard
              onPress={() => {
                setKeypadTarget(null);
                setAccountPickerFor('to');
              }}
              accessibilityLabel="Select destination account"
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkPrimary,
                }}
              >
                TO ACCOUNT
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: SPACING.xs,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.bodyLarge,
                    color: colors.inkPrimary,
                  }}
                >
                  {selectedToAccount ? selectedToAccount.name : 'Select destination account'}
                </Text>
                {selectedToAccount ? (
                  <MoneyText cents={selectedToAccount.currentBalanceCents} />
                ) : null}
              </View>
            </BrutalCard>

            <BrutalCard
              onPress={() => setKeypadTarget('fee')}
              backgroundColor={keypadTarget === 'fee' ? colors.accentTransfer : colors.bgSurface}
              accessibilityLabel="Transfer fee input"
            >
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
                    fontSize: FONT_SIZE.caption,
                    color: keypadTarget === 'fee' ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  TRANSFER FEE (OPTIONAL)
                </Text>
                {hasPendingOperator(feeExpr) && feePreviewCents !== null ? (
                  <BrutalBadge label={`= ${formatCents(feePreviewCents)}`} variant="neutral" />
                ) : null}
              </View>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.monoBold,
                  fontSize: FONT_SIZE.heading,
                  color: keypadTarget === 'fee' ? colors.inkOnAccent : colors.inkPrimary,
                  marginTop: SPACING.xs,
                }}
              >
                {feeExpr}
              </Text>
            </BrutalCard>
          </>
        ) : (
          <BrutalCard
            onPress={() => {
              setKeypadTarget(null);
              setCategorySheetVisible(true);
            }}
            accessibilityLabel="Select category"
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              CATEGORY
            </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: SPACING.sm,
                marginTop: SPACING.xs,
              }}
            >
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderWidth: 2,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.sm,
                  backgroundColor: selectedCategory?.color ?? colors.bgCanvas,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    color: selectedCategory?.color ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {categoryGlyph(selectedCategory?.icon)}
                </Text>
              </View>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.bodyLarge,
                  color: colors.inkPrimary,
                }}
              >
                {selectedCategory ? selectedCategory.name : 'Uncategorized'}
              </Text>
            </View>
          </BrutalCard>
        )}

        <BrutalInput
          label="Note"
          value={note}
          onChangeText={setNote}
          placeholder="Coffee, groceries, rent…"
          onFocus={() => setKeypadTarget(null)}
          testID="composer-note-input"
        />

        <BrutalInput
          label="Memo (Optional)"
          value={memo}
          onChangeText={setMemo}
          placeholder="Extra details"
          onFocus={() => setKeypadTarget(null)}
          testID="composer-memo-input"
        />

        <TagChipInput
          selectedTags={selectedTags}
          availableTags={availableTags}
          onChange={setSelectedTags}
          onFocus={() => setKeypadTarget(null)}
          testID="composer-tags-input"
        />

        {/* Receipt Attachment */}
        <View
          style={{
            padding: SPACING.md,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: colors.bgSurface,
            gap: SPACING.sm,
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            RECEIPT ATTACHMENT
          </Text>
          {receiptPath ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
              <Pressable onPress={() => setLightboxVisible(true)}>
                <Image
                  source={{ uri: receiptPath }}
                  style={{
                    width: 56,
                    height: 56,
                    borderWidth: 2,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.sm,
                    backgroundColor: colors.bgCanvas,
                  }}
                />
              </Pressable>
              <View style={{ flex: 1, flexDirection: 'row', gap: SPACING.xs }}>
                <View style={{ flex: 1 }}>
                  <BrutalButton
                    label="VIEW"
                    variant="secondary"
                    onPress={() => setLightboxVisible(true)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <BrutalButton
                    label="REMOVE"
                    variant="expense"
                    onPress={() => setReceiptPath(null)}
                  />
                </View>
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
              <View style={{ flex: 1 }}>
                <BrutalButton
                  label="CAMERA"
                  variant="neutral"
                  onPress={async () => {
                    const res = await acquireAndCompressReceipt('camera');
                    if (res.ok && res.uri) {
                      setReceiptPath(res.uri);
                      showToast('Receipt attached', { variant: 'income' });
                    } else if (res.reason && res.reason !== 'Cancelled') {
                      showToast(res.reason, { variant: 'expense' });
                    }
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <BrutalButton
                  label="GALLERY"
                  variant="neutral"
                  onPress={async () => {
                    const res = await acquireAndCompressReceipt('library');
                    if (res.ok && res.uri) {
                      setReceiptPath(res.uri);
                      showToast('Receipt attached', { variant: 'income' });
                    } else if (res.reason && res.reason !== 'Cancelled') {
                      showToast(res.reason, { variant: 'expense' });
                    }
                  }}
                />
              </View>
            </View>
          )}
        </View>

        {/* Save Actions */}
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          {!editingTransaction ? (
            <View style={{ flex: 1 }}>
              <BrutalButton
                label="SAVE & CONTINUE"
                variant="neutral"
                onPress={() => persistTransaction(true)}
                disabled={saving}
                testID="composer-save-continue"
              />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <BrutalButton
              label={editingTransaction ? 'UPDATE ENTRY' : 'SAVE'}
              variant="primary"
              onPress={() => persistTransaction(false)}
              disabled={saving}
              testID="composer-save"
            />
          </View>
        </View>

        {!editingTransaction ? (
          <BrutalButton
            label="★ SAVE AS BOOKMARK"
            variant="secondary"
            onPress={async () => {
              let amountCents: number;
              try {
                amountCents = evaluateToCents(amountExpr);
              } catch {
                showToast('Enter a valid amount first', { variant: 'expense' });
                return;
              }
              if (amountCents <= 0 || !accountId) {
                showToast('Set an account and amount > 0 first', { variant: 'expense' });
                return;
              }
              const label =
                note.trim() ||
                selectedCategory?.name ||
                (txType === 'transfer' ? 'Transfer' : 'Quick Entry');
              const created = await bookmarkRepo.createBookmark({
                label,
                template: {
                  type: txType,
                  amountCents,
                  feeCents: txType === 'transfer' ? (evaluatePreview(feeExpr) ?? 0) : 0,
                  accountId,
                  toAccountId: txType === 'transfer' ? toAccountId : null,
                  categoryId: txType === 'transfer' ? null : categoryId,
                  note: note.trim() || null,
                  memo: memo.trim() || null,
                  tagNames: selectedTags,
                },
              });
              setBookmarks((prev) => [...prev, created]);
              showToast(`Saved bookmark ★ ${created.label}`, { variant: 'secondary' });
            }}
          />
        ) : null}
      </ScrollView>

      {keypadTarget !== null ? (
        <BrutalCalculatorKeypad
          onKeyPress={handleKeypadPress}
          onDone={() => setKeypadTarget(null)}
          testID="composer-calculator-keypad"
        />
      ) : null}

      <DateTimePickerSheet
        visible={dateSheetVisible}
        onClose={() => setDateSheetVisible(false)}
        initialDateKey={dateKey}
        initialTimeHM={timeHM}
        onConfirm={(nextDate, nextTime) => {
          setDateKey(nextDate);
          setTimeHM(nextTime);
        }}
      />

      {/* Account Picker Bottom Sheet */}
      <BrutalBottomSheet
        visible={accountPickerFor !== null}
        onClose={() => setAccountPickerFor(null)}
        title={accountPickerFor === 'to' ? 'To Account' : 'Select Account'}
      >
        <ScrollView style={{ maxHeight: 400 }} contentContainerStyle={{ gap: SPACING.sm }}>
          {accounts.length === 0 ? (
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              No active accounts found. Create an account in the Accounts tab first.
            </Text>
          ) : (
            accounts.map((acc) => {
              const isSelected =
                accountPickerFor === 'to' ? acc.id === toAccountId : acc.id === accountId;
              return (
                <BrutalCard
                  key={acc.id}
                  backgroundColor={isSelected ? colors.accentCta : colors.bgSurface}
                  onPress={() => {
                    if (accountPickerFor === 'to') {
                      setToAccountId(acc.id);
                    } else {
                      setAccountId(acc.id);
                    }
                    setAccountPickerFor(null);
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <View>
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.uiBold,
                          fontSize: FONT_SIZE.body,
                          color: isSelected ? colors.inkOnAccent : colors.inkPrimary,
                        }}
                      >
                        {acc.name}
                      </Text>
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.uiMedium,
                          fontSize: FONT_SIZE.caption,
                          color: isSelected ? colors.inkOnAccent : colors.inkPrimary,
                        }}
                      >
                        {acc.groupName}
                      </Text>
                    </View>
                    <MoneyText
                      cents={acc.currentBalanceCents}
                      style={{
                        color: isSelected ? colors.inkOnAccent : colors.inkPrimary,
                      }}
                    />
                  </View>
                </BrutalCard>
              );
            })
          )}
        </ScrollView>
      </BrutalBottomSheet>

      {/* Category Grid Bottom Sheet */}
      <BrutalBottomSheet
        visible={categorySheetVisible}
        onClose={() => setCategorySheetVisible(false)}
        title="Category"
      >
        <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ gap: SPACING.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
            {filteredCategories.map((cat) => {
              const selected = cat.id === categoryId;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => {
                    setCategoryId(cat.id);
                    setCategorySheetVisible(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    minWidth: '47%',
                    flexGrow: 1,
                    minHeight: MIN_TOUCH_TARGET,
                    padding: SPACING.sm,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: selected ? colors.accentCta : colors.bgSurface,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: SPACING.xs,
                  }}
                >
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderWidth: 2,
                      borderColor: colors.inkPrimary,
                      borderRadius: RADIUS.sm,
                      backgroundColor: cat.color ?? colors.bgCanvas,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.uiBold,
                        color: cat.color ? colors.inkOnAccent : colors.inkPrimary,
                      }}
                    >
                      {categoryGlyph(cat.icon)}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.caption,
                      color: selected ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {cat.parentId !== null ? `↳ ${cat.name}` : cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <BrutalButton
            label="MANAGE CATEGORIES"
            variant="secondary"
            onPress={() => {
              setCategorySheetVisible(false);
              setCategoryManagerOpen(true);
            }}
          />
        </ScrollView>
      </BrutalBottomSheet>
      <ReceiptLightboxModal
        visible={lightboxVisible}
        uri={receiptPath}
        onClose={() => setLightboxVisible(false)}
      />
    </SafeAreaView>
  );
}

export function TransactionComposerScreen({
  visible,
  onClose,
  db,
  editingTransaction,
  initialDateKey,
  initialTemplate,
  onSaved,
}: TransactionComposerScreenProps) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {visible ? (
        <ComposerBody
          key={
            editingTransaction
              ? `edit-${editingTransaction.id}`
              : `new-${initialDateKey ?? 'today'}-${initialTemplate?.toAccountId ?? 'std'}`
          }
          onClose={onClose}
          db={db}
          editingTransaction={editingTransaction}
          initialDateKey={initialDateKey}
          initialTemplate={initialTemplate}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  );
}
