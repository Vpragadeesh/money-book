import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalCard,
  BrutalSurface,
  MoneyText,
  useBrutalToast,
} from '../components';
import {
  BudgetRepository,
  LedgerRepository,
  NoteRepository,
  SettingsRepository,
  TagRepository,
  type CreateNoteInput,
  type DailyTotal,
  type MonthlyBudgetsOverview,
  type MonthlyTotal,
  type Note,
  type PeriodSummary,
  type SqlDatabase,
  type Tag,
  type TotalTabSummary,
  type TransactionWithDetails,
  type UpdateNoteInput,
  type WeeklyStartDay,
} from '../db';
import { formatCents } from '../lib/money';
import {
  applyCarryOverToSummary,
  formatDayHeader,
  formatMonthKey,
  getPeriodKeyForDate,
  getPeriodRange,
  shiftMonthKey,
  todayDateKey,
} from '../lib/periods';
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
import { CategoryManagerScreen } from './CategoryManagerScreen';
import { GlobalSearchScreen } from './GlobalSearchScreen';
import { CalendarView } from './ledger/CalendarView';
import { MonthlyView } from './ledger/MonthlyView';
import { NoteView } from './ledger/NoteView';
import { SwipeableTransactionRow } from './ledger/SwipeableTransactionRow';
import { TotalView } from './ledger/TotalView';
import { BookmarksScreen } from './more/BookmarksScreen';
import { TransactionComposerScreen } from './TransactionComposerScreen';

export interface LedgerScreenProps {
  db: SqlDatabase;
  initialSubView?: LedgerSubView;
  onOpenBudgets?: () => void;
}

export type LedgerSubView = 'daily' | 'calendar' | 'monthly' | 'total' | 'note';

const SUB_VIEW_TABS: { id: LedgerSubView; label: string }[] = [
  { id: 'daily', label: 'DAILY' },
  { id: 'calendar', label: 'CAL' },
  { id: 'monthly', label: 'MONTH' },
  { id: 'total', label: 'TOTAL' },
  { id: 'note', label: 'NOTE' },
];

type DailyListItem =
  | {
      kind: 'header';
      key: string;
      dateKey: string;
      incomeCents: number;
      expenseCents: number;
    }
  | {
      kind: 'tx';
      key: string;
      tx: TransactionWithDetails;
    };

export function LedgerScreen({ db, initialSubView, onOpenBudgets }: LedgerScreenProps) {
  const { colors } = useBrutalTheme();
  const { hideBalances, toggleHideBalances } = usePrivacy();
  const { showToast } = useBrutalToast();

  const budgetRepo = useMemo(() => new BudgetRepository(db), [db]);
  const ledgerRepo = useMemo(() => new LedgerRepository(db), [db]);
  const noteRepo = useMemo(() => new NoteRepository(db), [db]);
  const settingsRepo = useMemo(() => new SettingsRepository(db), [db]);
  const tagRepo = useMemo(() => new TagRepository(db), [db]);

  const [subView, setSubView] = useState<LedgerSubView>(initialSubView ?? 'daily');
  const [monthStartDay, setMonthStartDay] = useState<number>(1);
  const [weeklyStartDay, setWeeklyStartDay] = useState<WeeklyStartDay>(0);
  const [carryOverEnabled, setCarryOverEnabled] = useState<boolean>(false);
  const [monthKey, setMonthKey] = useState<string>(() => formatMonthKey(new Date().getFullYear(), new Date().getMonth() + 1));
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());

  const [summary, setSummary] = useState<PeriodSummary>({
    incomeCents: 0,
    expenseCents: 0,
    netCents: 0,
  });
  const [carryOverCents, setCarryOverCents] = useState<number>(0);
  const [transactions, setTransactions] = useState<TransactionWithDetails[]>([]);
  const [dailyTotals, setDailyTotals] = useState<DailyTotal[]>([]);
  const [monthlyTotals, setMonthlyTotals] = useState<MonthlyTotal[]>([]);
  const [totalSummary, setTotalSummary] = useState<TotalTabSummary>({
    expenseCents: 0,
    prevExpenseCents: 0,
    comparedExpensePct: null,
    transferCents: 0,
    byGroup: [],
  });
  const [budgetOverview, setBudgetOverview] = useState<MonthlyBudgetsOverview | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [composerVisible, setComposerVisible] = useState(false);
  const [noteComposerVisible, setNoteComposerVisible] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionWithDetails | null>(null);
  const [composerInitialDate, setComposerInitialDate] = useState<string | undefined>();
  const [startDaySheetVisible, setStartDaySheetVisible] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [searchVisible, setSearchVisible] = useState(false);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);

  const periodRange = useMemo(
    () => getPeriodRange(monthKey, monthStartDay),
    [monthKey, monthStartDay],
  );

  // Sync monthKey and configuration settings on first load
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [startDay, weekDay, carryOver] = await Promise.all([
        settingsRepo.getMonthStartDay(),
        settingsRepo.getWeeklyStartDay(),
        settingsRepo.getCarryOverEnabled(),
      ]);
      if (!cancelled) {
        setMonthStartDay(startDay);
        setWeeklyStartDay(weekDay);
        setCarryOverEnabled(carryOver);
        const currentKey = getPeriodKeyForDate(todayDateKey(), startDay);
        setMonthKey(currentKey);
        setSelectedYear(Number(currentKey.slice(0, 4)));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsRepo]);

  const fetchLedgerData = useCallback(async () => {
    const range = getPeriodRange(monthKey, monthStartDay);
    const prevRange = getPeriodRange(shiftMonthKey(monthKey, -1), monthStartDay);
    const tagFilter = selectedTagId !== null ? { tagId: selectedTagId } : {};
    const [
      periodSummary,
      txs,
      daily,
      yearly,
      tags,
      carryNet,
      totalBreakdown,
      budgets,
      periodNotes,
      pinnedNotes,
    ] = await Promise.all([
      ledgerRepo.getPeriodSummary(range.startIso, range.endIsoExclusive, tagFilter),
      ledgerRepo.listTransactionsInRange(range.startIso, range.endIsoExclusive, tagFilter),
      ledgerRepo.getDailyTotalsInRange(range.startIso, range.endIsoExclusive, tagFilter),
      ledgerRepo.getMonthlyTotalsForYear(selectedYear, monthStartDay),
      tagRepo.listTags(),
      ledgerRepo.getCarryOverNetBefore(range.startIso, tagFilter),
      ledgerRepo.getTotalTabBreakdown(
        range.startIso,
        range.endIsoExclusive,
        prevRange.startIso,
        prevRange.endIsoExclusive,
      ),
      budgetRepo.getMonthlyBudgetsProgress(monthKey, { monthStartDay }),
      noteRepo.listNotes({ startIso: range.startIso, endIsoExclusive: range.endIsoExclusive }),
      noteRepo.listNotes(),
    ]);

    const seenNoteIds = new Set(periodNotes.map((n: Note) => n.id));
    const mergedNotes = [
      ...pinnedNotes.filter((n: Note) => n.isPinned && !seenNoteIds.has(n.id)),
      ...periodNotes,
    ];

    return {
      periodSummary,
      txs,
      daily,
      yearly,
      tags,
      carryNet,
      totalBreakdown,
      budgets,
      mergedNotes,
    };
  }, [budgetRepo, ledgerRepo, noteRepo, tagRepo, monthKey, monthStartDay, selectedYear, selectedTagId]);

  const refreshLedger = useCallback(async () => {
    const [data, weekDay, carryOver] = await Promise.all([
      fetchLedgerData(),
      settingsRepo.getWeeklyStartDay(),
      settingsRepo.getCarryOverEnabled(),
    ]);
    setWeeklyStartDay(weekDay);
    setCarryOverEnabled(carryOver);
    setSummary(data.periodSummary);
    setTransactions(data.txs);
    setDailyTotals(data.daily);
    setMonthlyTotals(data.yearly);
    setAvailableTags(data.tags);
    setCarryOverCents(data.carryNet);
    setTotalSummary(data.totalBreakdown);
    setBudgetOverview(data.budgets);
    setNotes(data.mergedNotes);
  }, [fetchLedgerData, settingsRepo]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const data = await fetchLedgerData();
      if (!cancelled) {
        setSummary(data.periodSummary);
        setTransactions(data.txs);
        setDailyTotals(data.daily);
        setMonthlyTotals(data.yearly);
        setAvailableTags(data.tags);
        setCarryOverCents(data.carryNet);
        setTotalSummary(data.totalBreakdown);
        setBudgetOverview(data.budgets);
        setNotes(data.mergedNotes);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchLedgerData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshLedger();
    } finally {
      setRefreshing(false);
    }
  };

  const shiftPeriod = useCallback(
    (delta: number) => {
      if (subView === 'monthly') {
        setSelectedYear((y) => y + delta);
      } else {
        setMonthKey((prev) => {
          const next = shiftMonthKey(prev, delta);
          setSelectedYear(Number(next.slice(0, 4)));
          return next;
        });
      }
    },
    [subView],
  );

  const swipeResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 36 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.8,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -48) {
            shiftPeriod(1);
          } else if (gesture.dx > 48) {
            shiftPeriod(-1);
          }
        },
      }),
    [shiftPeriod],
  );

  const dailyListItems = useMemo<DailyListItem[]>(() => {
    const totalsByDate = new Map(dailyTotals.map((d) => [d.dateKey, d]));
    const items: DailyListItem[] = [];
    let currentDay: string | null = null;

    for (const tx of transactions) {
      const dayKey = tx.dateIso.slice(0, 10);
      if (dayKey !== currentDay) {
        currentDay = dayKey;
        const dayTotal = totalsByDate.get(dayKey);
        items.push({
          kind: 'header',
          key: `hdr-${dayKey}`,
          dateKey: dayKey,
          incomeCents: dayTotal?.incomeCents ?? 0,
          expenseCents: dayTotal?.expenseCents ?? 0,
        });
      }
      items.push({ kind: 'tx', key: `tx-${tx.id}`, tx });
    }
    return items;
  }, [transactions, dailyTotals]);

  const openComposerNew = (presetDateKey?: string) => {
    setEditingTx(null);
    setComposerInitialDate(presetDateKey);
    setComposerVisible(true);
  };

  const openComposerEdit = (tx: TransactionWithDetails) => {
    setEditingTx(tx);
    setComposerInitialDate(undefined);
    setComposerVisible(true);
  };

  const handleDuplicate = async (tx: TransactionWithDetails) => {
    try {
      await ledgerRepo.duplicateTransaction(tx.id);
      showToast('Entry duplicated', { variant: 'transfer' });
      await refreshLedger();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to duplicate', {
        variant: 'expense',
      });
    }
  };

  const handleDelete = async (tx: TransactionWithDetails) => {
    try {
      await ledgerRepo.deleteTransaction(tx.id);
      showToast('Entry deleted', { variant: 'expense' });
      await refreshLedger();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete', {
        variant: 'expense',
      });
    }
  };

  const handleSelectStartDay = async (day: number) => {
    const saved = await settingsRepo.setMonthStartDay(day);
    setMonthStartDay(saved);
    const alignedKey = getPeriodKeyForDate(todayDateKey(), saved);
    setMonthKey(alignedKey);
    setSelectedYear(Number(alignedKey.slice(0, 4)));
    setStartDaySheetVisible(false);
    showToast(`Month start day set to ${saved}`, { variant: 'cta' });
  };

  const handleToggleCarryOver = async () => {
    const next = await settingsRepo.setCarryOverEnabled(!carryOverEnabled);
    setCarryOverEnabled(next);
    showToast(
      next ? 'Carry-over enabled: balances carry to next month' : 'Carry-over disabled',
      { variant: 'cta' },
    );
  };

  const displayedSummary = useMemo(
    () =>
      subView === 'daily' || subView === 'calendar'
        ? applyCarryOverToSummary(summary, carryOverCents, carryOverEnabled)
        : summary,
    [subView, summary, carryOverCents, carryOverEnabled],
  );

  const handleCreateNote = async (input: CreateNoteInput) => {
    await noteRepo.createNote(input);
    await refreshLedger();
  };

  const handleUpdateNote = async (id: number, input: UpdateNoteInput) => {
    await noteRepo.updateNote(id, input);
    await refreshLedger();
  };

  const handleDeleteNote = async (id: number) => {
    await noteRepo.deleteNote(id);
    await refreshLedger();
  };

  if (categoryManagerOpen) {
    return (
      <CategoryManagerScreen
        db={db}
        onBack={() => setCategoryManagerOpen(false)}
        onChanged={refreshLedger}
      />
    );
  }

  if (bookmarksOpen) {
    return (
      <BookmarksScreen
        db={db}
        onBack={() => {
          setBookmarksOpen(false);
          refreshLedger().catch(() => undefined);
        }}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* Top Header: Month Switcher + Settings + Summary Strip */}
      <View
        style={{
          backgroundColor: colors.bgSurface,
          borderBottomColor: colors.inkPrimary,
          borderBottomWidth: BORDER_WIDTH,
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.md,
          gap: SPACING.sm,
        }}
      >
        {/* Period Switcher Row */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
          <Pressable
            onPress={() => shiftPeriod(-1)}
            accessibilityRole="button"
            accessibilityLabel="Previous period"
            testID="ledger-prev-period"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, fontSize: FONT_SIZE.body, color: colors.inkPrimary }}>
              ‹
            </Text>
          </Pressable>

          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.bodyLarge,
                color: colors.inkPrimary,
              }}
              testID="ledger-period-label"
            >
              {subView === 'monthly' ? String(selectedYear) : periodRange.label}
            </Text>
            {subView !== 'monthly' && periodRange.rangeLabel ? (
              <Text
                style={{
                  fontFamily: FONT_FAMILY.monoMedium,
                  fontSize: 10,
                  color: colors.inkPrimary,
                }}
              >
                {periodRange.rangeLabel}
              </Text>
            ) : null}
          </View>

          <Pressable
            onPress={() => shiftPeriod(1)}
            accessibilityRole="button"
            accessibilityLabel="Next period"
            testID="ledger-next-period"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, fontSize: FONT_SIZE.body, color: colors.inkPrimary }}>
              ›
            </Text>
          </Pressable>

          <Pressable
            onPress={toggleHideBalances}
            accessibilityRole="button"
            accessibilityLabel={hideBalances ? 'Show balances' : 'Hide balances'}
            testID="ledger-hide-balances-toggle"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.xs,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: hideBalances ? colors.accentCta : colors.bgCanvas,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: 10,
                color: hideBalances ? colors.inkOnAccent : colors.inkPrimary,
              }}
            >
              {hideBalances ? 'SHOW' : 'HIDE'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setBookmarksOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Quick Bookmarks"
            testID="ledger-bookmarks-button"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.accentSecondary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkOnAccent,
              }}
            >
              ★
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setSearchVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Search transactions"
            testID="ledger-search-button"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.accentCta,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkOnAccent,
              }}
            >
              ⌕
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setStartDaySheetVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Configure month start day"
            testID="ledger-start-day-button"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.sm,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: monthStartDay === 1 ? colors.bgCanvas : colors.accentSecondary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.monoBold,
                fontSize: 11,
                color: monthStartDay === 1 ? colors.inkPrimary : colors.inkOnAccent,
              }}
            >
              D{monthStartDay}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setCategoryManagerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Manage categories"
            testID="ledger-categories-button"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.sm,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: 11,
                color: colors.inkPrimary,
              }}
            >
              CATS
            </Text>
          </Pressable>
        </View>

        {/* Top Summary Strip */}
        <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
          <View
            style={{
              flex: 1,
              paddingHorizontal: SPACING.sm,
              paddingVertical: SPACING.xs,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.accentIncome,
            }}
          >
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, fontSize: 10, color: colors.inkOnAccent }}>
              INCOME
            </Text>
            <MoneyText
              cents={displayedSummary.incomeCents}
              style={{ fontSize: FONT_SIZE.caption, color: colors.inkOnAccent }}
              testID="ledger-summary-income"
            />
          </View>

          <View
            style={{
              flex: 1,
              paddingHorizontal: SPACING.sm,
              paddingVertical: SPACING.xs,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.accentExpense,
            }}
          >
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, fontSize: 10, color: colors.inkOnAccent }}>
              EXPENSE
            </Text>
            <MoneyText
              cents={displayedSummary.expenseCents}
              style={{ fontSize: FONT_SIZE.caption, color: colors.inkOnAccent }}
              testID="ledger-summary-expense"
            />
          </View>

          <View
            style={{
              flex: 1,
              paddingHorizontal: SPACING.sm,
              paddingVertical: SPACING.xs,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
            }}
          >
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, fontSize: 10, color: colors.inkPrimary }}>
              NET TOTAL
            </Text>
            <MoneyText
              cents={displayedSummary.netCents}
              style={{ fontSize: FONT_SIZE.caption }}
              testID="ledger-summary-net"
            />
          </View>
        </View>

        {/* Segmented Sub-View Switcher */}
        <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
          {SUB_VIEW_TABS.map((tab) => {
            const active = subView === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setSubView(tab.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                testID={`ledger-view-${tab.id}`}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: active ? colors.accentCta : colors.bgCanvas,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: 11,
                    color: active ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Quick-Filter #tag Rail (Daily View) */}
      {subView === 'daily' && availableTags.length > 0 ? (
        <View
          style={{
            backgroundColor: colors.bgSurface,
            borderBottomColor: colors.inkPrimary,
            borderBottomWidth: 2,
          }}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: SPACING.lg,
              paddingVertical: SPACING.xs,
              gap: SPACING.xs,
            }}
          >
            <Pressable
              onPress={() => setSelectedTagId(null)}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedTagId === null }}
              style={{
                minHeight: 38,
                paddingHorizontal: SPACING.sm,
                borderWidth: 2,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: selectedTagId === null ? colors.accentCta : colors.bgCanvas,
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.monoBold,
                  fontSize: FONT_SIZE.caption,
                  color: selectedTagId === null ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                ALL TAGS
              </Text>
            </Pressable>

            {availableTags.map((tag) => {
              const selected = selectedTagId === tag.id;
              return (
                <Pressable
                  key={tag.id}
                  onPress={() => setSelectedTagId((prev) => (prev === tag.id ? null : tag.id))}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    minHeight: 38,
                    paddingHorizontal: SPACING.sm,
                    borderWidth: 2,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: selected ? colors.accentSecondary : colors.bgCanvas,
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
                    #{tag.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Active Sub-View with Horizontal Swipe Navigation */}
      <View style={{ flex: 1 }} {...swipeResponder.panHandlers}>
        {subView === 'daily' ? (
          <FlatList
            data={dailyListItems}
            keyExtractor={(item) => item.key}
            initialNumToRender={16}
            maxToRenderPerBatch={16}
            windowSize={9}
            removeClippedSubviews
            contentContainerStyle={{
              padding: SPACING.lg,
              paddingBottom: 100,
              gap: SPACING.sm,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={colors.inkPrimary}
              />
            }
            ListEmptyComponent={
              <BrutalCard>
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.body,
                    color: colors.inkPrimary,
                    marginBottom: SPACING.xs,
                  }}
                >
                  No entries in {periodRange.label}
                </Text>
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiMedium,
                    fontSize: FONT_SIZE.caption,
                    color: colors.inkPrimary,
                  }}
                >
                  Tap the Acid Yellow + button below to log an expense, income, or transfer.
                </Text>
              </BrutalCard>
            }
            ListFooterComponent={
              carryOverEnabled ? (
                <BrutalCard testID="daily-carry-over-card">
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: SPACING.sm,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.uiBold,
                          fontSize: FONT_SIZE.body,
                          color: colors.inkPrimary,
                        }}
                      >
                        Carry-over
                      </Text>
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.monoMedium,
                          fontSize: FONT_SIZE.caption,
                          color: colors.inkPrimary,
                        }}
                      >
                        Net before {periodRange.startDate}
                      </Text>
                    </View>
                    <MoneyText
                      cents={carryOverCents}
                      style={{
                        fontSize: FONT_SIZE.bodyLarge,
                        color: carryOverCents >= 0 ? colors.accentIncome : colors.accentExpense,
                      }}
                      testID="daily-carry-over-amount"
                    />
                  </View>
                </BrutalCard>
              ) : undefined
            }
            renderItem={({ item }) => {
              if (item.kind === 'header') {
                return (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingTop: SPACING.sm,
                      paddingBottom: 2,
                      borderBottomColor: colors.inkPrimary,
                      borderBottomWidth: 2,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.uiBold,
                        fontSize: FONT_SIZE.caption,
                        color: colors.inkPrimary,
                      }}
                    >
                      {formatDayHeader(item.dateKey)}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                      {item.incomeCents > 0 ? (
                        <BrutalBadge label={`+${formatCents(item.incomeCents)}`} variant="income" />
                      ) : null}
                      {item.expenseCents > 0 ? (
                        <BrutalBadge label={`-${formatCents(item.expenseCents)}`} variant="expense" />
                      ) : null}
                    </View>
                  </View>
                );
              }
              return (
                <SwipeableTransactionRow
                  transaction={item.tx}
                  onPress={openComposerEdit}
                  onDuplicate={handleDuplicate}
                  onDelete={handleDelete}
                />
              );
            }}
          />
        ) : subView === 'calendar' ? (
          <CalendarView
            periodRange={periodRange}
            dailyTotals={dailyTotals}
            transactions={transactions}
            weeklyStartDay={weeklyStartDay}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onAddForDate={(dateKey) => openComposerNew(dateKey)}
            onEditTransaction={openComposerEdit}
          />
        ) : subView === 'monthly' ? (
          <MonthlyView
            monthlyTotals={monthlyTotals}
            monthStartDay={monthStartDay}
            selectedMonthKey={monthKey}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onSelectMonth={(pickedKey) => {
              setMonthKey(pickedKey);
              setSelectedYear(Number(pickedKey.slice(0, 4)));
              setSubView('daily');
            }}
          />
        ) : subView === 'total' ? (
          <TotalView
            db={db}
            periodRange={periodRange}
            totalSummary={totalSummary}
            budgetOverview={budgetOverview}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onOpenBudgets={onOpenBudgets}
          />
        ) : (
          <NoteView
            periodRange={periodRange}
            notes={notes}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            composerVisible={noteComposerVisible}
            onCloseComposer={() => setNoteComposerVisible(false)}
            onCreateNote={handleCreateNote}
            onUpdateNote={handleUpdateNote}
            onDeleteNote={handleDeleteNote}
            onOpenNewNote={() => setNoteComposerVisible(true)}
          />
        )}
      </View>

      {/* Persistent Acid Yellow + FAB */}
      <View
        style={{
          position: 'absolute',
          right: SPACING.lg,
          bottom: SPACING.lg,
        }}
      >
        <BrutalSurface
          onPress={subView === 'note' ? () => setNoteComposerVisible(true) : () => openComposerNew()}
          backgroundColor={colors.accentCta}
          borderRadius={RADIUS.lg}
          accessibilityLabel={subView === 'note' ? 'Add note' : 'Add transaction'}
          testID="ledger-add-fab"
        >
          <View
            style={{
              width: 56,
              height: 56,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.monoExtraBold,
                fontSize: FONT_SIZE.title,
                color: colors.inkOnAccent,
              }}
            >
              +
            </Text>
          </View>
        </BrutalSurface>
      </View>

      {/* Transaction Composer Modal */}
      <TransactionComposerScreen
        visible={composerVisible}
        onClose={() => setComposerVisible(false)}
        db={db}
        editingTransaction={editingTx}
        initialDateKey={composerInitialDate}
        onSaved={refreshLedger}
      />

      <GlobalSearchScreen
        visible={searchVisible}
        onClose={() => setSearchVisible(false)}
        db={db}
        onDataChanged={refreshLedger}
      />

      {/* Period Options & Month Start Day Picker Sheet */}
      <BrutalBottomSheet
        visible={startDaySheetVisible}
        onClose={() => setStartDaySheetVisible(false)}
        title="Period Options"
        testID="month-start-day-sheet"
      >
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: SPACING.md }}>
          <Pressable
            onPress={handleToggleCarryOver}
            accessibilityRole="switch"
            accessibilityState={{ checked: carryOverEnabled }}
            testID="ledger-carry-over-toggle"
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
              backgroundColor: carryOverEnabled ? colors.accentCta : colors.bgSurface,
              gap: SPACING.sm,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.body,
                  color: carryOverEnabled ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                Carry-over to Next Month
              </Text>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.caption,
                  color: carryOverEnabled ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                Carry prior months&apos; net balance into this month&apos;s totals
              </Text>
            </View>
            <BrutalBadge
              label={carryOverEnabled ? 'ON' : 'OFF'}
              variant={carryOverEnabled ? 'neutral' : 'secondary'}
            />
          </Pressable>

          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            MONTH START DAY
          </Text>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiMedium,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            Choose day 1 for calendar months, or your salary payday (e.g. 25) to align monthly cycles.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => {
              const selected = day === monthStartDay;
              return (
                <Pressable
                  key={day}
                  onPress={() => handleSelectStartDay(day)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    minWidth: MIN_TOUCH_TARGET,
                    minHeight: MIN_TOUCH_TARGET,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.sm,
                    backgroundColor: selected ? colors.accentCta : colors.bgSurface,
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
                    {day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </BrutalBottomSheet>
    </View>
  );
}
