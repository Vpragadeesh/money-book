import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrutalBadge, BrutalCard, BrutalSurface, MoneyText } from '../components';
import {
  AccountRepository,
  CategoryRepository,
  SearchRepository,
  TagRepository,
  type Account,
  type Category,
  type SqlDatabase,
  type Tag,
  type TransactionSearchFilters,
  type TransactionSearchResult,
  type TransactionWithDetails,
} from '../db';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';
import { SearchFilterSheet } from './search/SearchFilterSheet';
import { TransactionComposerScreen } from './TransactionComposerScreen';

export interface GlobalSearchScreenProps {
  visible: boolean;
  onClose: () => void;
  db: SqlDatabase;
  onDataChanged?: () => void;
}

function countActiveFilters(filters: TransactionSearchFilters): number {
  let count = 0;
  if (filters.types && filters.types.length > 0) count += 1;
  if (filters.startDate || filters.endDate) count += 1;
  if (filters.minAmountCents !== undefined || filters.maxAmountCents !== undefined) count += 1;
  if (filters.accountIds && filters.accountIds.length > 0) count += 1;
  if (filters.categoryIds && filters.categoryIds.length > 0) count += 1;
  if (filters.tagIds && filters.tagIds.length > 0) count += 1;
  return count;
}

function GlobalSearchBody({
  onClose,
  db,
  onDataChanged,
}: Omit<GlobalSearchScreenProps, 'visible'>) {
  const { colors } = useBrutalTheme();
  const searchRepo = useMemo(() => new SearchRepository(db), [db]);
  const accountRepo = useMemo(() => new AccountRepository(db), [db]);
  const categoryRepo = useMemo(() => new CategoryRepository(db), [db]);
  const tagRepo = useMemo(() => new TagRepository(db), [db]);

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<TransactionSearchFilters>({});
  const [result, setResult] = useState<TransactionSearchResult>({
    transactions: [],
    incomeCents: 0,
    expenseCents: 0,
    netCents: 0,
    count: 0,
  });

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionWithDetails | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [loadedAccounts, loadedCategories, loadedTags] = await Promise.all([
        accountRepo.listAccounts({ includeHidden: true }),
        categoryRepo.listCategories(),
        tagRepo.listTags(),
      ]);
      if (!cancelled) {
        setAccounts(loadedAccounts);
        setCategories(loadedCategories);
        setTags(loadedTags);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accountRepo, categoryRepo, tagRepo]);

  const runSearch = useCallback(async () => {
    return searchRepo.searchTransactions({ ...filters, query });
  }, [searchRepo, filters, query]);

  const refreshSearch = useCallback(async () => {
    const res = await runSearch();
    setResult(res);
  }, [runSearch]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await runSearch();
      if (!cancelled) {
        setResult(res);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runSearch]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const activeFilterCount = countActiveFilters(filters);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* Top Search & Filter Header */}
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
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
          <BrutalSurface onPress={onClose} accessibilityLabel="Close search">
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
              ←
            </Text>
          </BrutalSurface>

          <View style={{ flex: 1 }}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search note, memo, #tag, category, account…"
              placeholderTextColor={colors.inkPrimary}
              autoFocus
              returnKeyType="search"
              testID="global-search-input"
              style={{
                minHeight: MIN_TOUCH_TARGET,
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: colors.bgCanvas,
                paddingHorizontal: SPACING.md,
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            />
          </View>

          <Pressable
            onPress={() => setFilterSheetVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Open search filters"
            testID="global-search-filters-button"
            style={{
              minWidth: MIN_TOUCH_TARGET,
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.sm,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: activeFilterCount > 0 ? colors.accentCta : colors.bgCanvas,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: activeFilterCount > 0 ? colors.inkOnAccent : colors.inkPrimary,
              }}
            >
              {activeFilterCount > 0 ? `FILTER (${activeFilterCount})` : 'FILTER'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Search Results */}
      <FlatList
        data={result.transactions}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={{
          padding: SPACING.lg,
          paddingBottom: SPACING.xl,
          gap: SPACING.sm,
        }}
        ListEmptyComponent={
          <BrutalCard>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              No matching transactions
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
                marginTop: 4,
              }}
            >
              Try searching a #tag, note, category, account, or adjusting filters.
            </Text>
          </BrutalCard>
        }
        renderItem={({ item }) => (
          <BrutalCard onPress={() => setEditingTx(item)}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: SPACING.sm,
              }}
            >
              <View style={{ flex: 1, gap: 4 }}>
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
                  {item.note?.trim() ||
                    item.categoryName ||
                    (item.type === 'transfer'
                      ? `${item.accountName} → ${item.toAccountName ?? 'Account'}`
                      : item.accountName)}
                </Text>

                <Text
                  numberOfLines={1}
                  style={{
                    fontFamily: FONT_FAMILY.uiMedium,
                    fontSize: FONT_SIZE.caption,
                    color: colors.inkPrimary,
                  }}
                >
                  {`${item.accountName}${item.categoryName ? ` · ${item.categoryName}` : ''}`}
                </Text>

                {item.tags && item.tags.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                    {item.tags.map((tag) => (
                      <Text
                        key={tag.id}
                        style={{
                          fontFamily: FONT_FAMILY.monoBold,
                          fontSize: 10,
                          color: colors.inkOnAccent,
                          backgroundColor: colors.accentSecondary,
                          paddingHorizontal: 5,
                          paddingVertical: 1,
                          borderWidth: 1,
                          borderColor: colors.inkPrimary,
                          borderRadius: RADIUS.sm,
                        }}
                      >
                        #{tag.name}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>

              <MoneyText cents={item.amountCents} style={{ fontSize: FONT_SIZE.bodyLarge }} />
            </View>
          </BrutalCard>
        )}
      />

      {/* Sticky Filtered Summary Bar */}
      <View
        testID="search-summary-footer"
        style={{
          backgroundColor: colors.bgSurface,
          borderTopColor: colors.inkPrimary,
          borderTopWidth: BORDER_WIDTH,
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.sm,
          gap: SPACING.xs,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: 10,
              color: colors.inkPrimary,
            }}
          >
            {`${result.count} MATCHING ${result.count === 1 ? 'ENTRY' : 'ENTRIES'}`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, fontSize: 10, color: colors.inkPrimary }}>
              INCOME
            </Text>
            <MoneyText cents={result.incomeCents} style={{ fontSize: FONT_SIZE.caption }} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, fontSize: 10, color: colors.inkPrimary }}>
              EXPENSE
            </Text>
            <MoneyText
              cents={result.expenseCents}
              style={{ fontSize: FONT_SIZE.caption, color: colors.accentExpense }}
            />
          </View>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, fontSize: 10, color: colors.inkPrimary }}>
              NET
            </Text>
            <MoneyText cents={result.netCents} style={{ fontSize: FONT_SIZE.caption }} />
          </View>
        </View>
      </View>

      <SearchFilterSheet
        visible={filterSheetVisible}
        onClose={() => setFilterSheetVisible(false)}
        filters={filters}
        accounts={accounts}
        categories={categories}
        tags={tags}
        onApply={setFilters}
      />

      <TransactionComposerScreen
        visible={editingTx !== null}
        onClose={() => setEditingTx(null)}
        db={db}
        editingTransaction={editingTx}
        onSaved={async () => {
          await refreshSearch();
          onDataChanged?.();
        }}
      />
    </SafeAreaView>
  );
}

export function GlobalSearchScreen({
  visible,
  onClose,
  db,
  onDataChanged,
}: GlobalSearchScreenProps) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {visible ? (
        <GlobalSearchBody onClose={onClose} db={db} onDataChanged={onDataChanged} />
      ) : null}
    </Modal>
  );
}
