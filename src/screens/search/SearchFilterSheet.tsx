import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import {
  BrutalBottomSheet,
  BrutalButton,
  BrutalInput,
  useBrutalToast,
} from '../../components';
import type {
  Account,
  Category,
  Tag,
  TransactionSearchFilters,
  TransactionType,
} from '../../db';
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
import { CustomDateRangeSheet } from '../analytics/CustomDateRangeSheet';

export interface SearchFilterSheetProps {
  visible: boolean;
  onClose: () => void;
  filters: TransactionSearchFilters;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  onApply: (next: TransactionSearchFilters) => void;
}

function toggleId(list: number[], id: number): number[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

function SearchFilterBody({
  onClose,
  filters,
  accounts,
  categories,
  tags,
  onApply,
}: Omit<SearchFilterSheetProps, 'visible'>) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [types, setTypes] = useState<TransactionType[]>(filters.types ?? []);
  const [startDate, setStartDate] = useState<string | undefined>(filters.startDate);
  const [endDate, setEndDate] = useState<string | undefined>(filters.endDate);
  const [minText, setMinText] = useState(() =>
    filters.minAmountCents !== undefined
      ? formatCents(filters.minAmountCents).replace(/,/g, '')
      : '',
  );
  const [maxText, setMaxText] = useState(() =>
    filters.maxAmountCents !== undefined
      ? formatCents(filters.maxAmountCents).replace(/,/g, '')
      : '',
  );
  const [accountIds, setAccountIds] = useState<number[]>(filters.accountIds ?? []);
  const [categoryIds, setCategoryIds] = useState<number[]>(filters.categoryIds ?? []);
  const [tagIds, setTagIds] = useState<number[]>(filters.tagIds ?? []);
  const [rangePickerVisible, setRangePickerVisible] = useState(false);

  const toggleType = (type: TransactionType) => {
    setTypes((prev) =>
      prev.includes(type) ? prev.filter((item) => item !== type) : [...prev, type],
    );
  };

  const handleApply = () => {
    let minAmountCents: number | undefined;
    let maxAmountCents: number | undefined;
    if (minText.trim()) {
      try {
        minAmountCents = parseCents(minText);
      } catch {
        showToast('Invalid minimum amount', { variant: 'expense' });
        return;
      }
    }
    if (maxText.trim()) {
      try {
        maxAmountCents = parseCents(maxText);
      } catch {
        showToast('Invalid maximum amount', { variant: 'expense' });
        return;
      }
    }

    onApply({
      ...filters,
      types: types.length > 0 ? types : undefined,
      startDate,
      endDate,
      minAmountCents,
      maxAmountCents,
      accountIds: accountIds.length > 0 ? accountIds : undefined,
      categoryIds: categoryIds.length > 0 ? categoryIds : undefined,
      tagIds: tagIds.length > 0 ? tagIds : undefined,
    });
    onClose();
  };

  const handleClear = () => {
    onApply({ query: filters.query });
    onClose();
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ maxHeight: 540 }}
        contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.sm }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Transaction Type */}
        <View style={{ gap: SPACING.xs }}>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            TRANSACTION TYPE
          </Text>
          <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
            {(['expense', 'income', 'transfer'] as const).map((type) => {
              const selected = types.includes(type);
              return (
                <Pressable
                  key={type}
                  onPress={() => toggleType(type)}
                  style={{
                    flex: 1,
                    minHeight: MIN_TOUCH_TARGET,
                    borderWidth: BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: selected ? colors.accentCta : colors.bgSurface,
                    alignItems: 'center',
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
                    {type.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Date Range */}
        <View style={{ gap: SPACING.xs }}>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            DATE RANGE
          </Text>
          <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
            <View style={{ flex: 1 }}>
              <BrutalButton
                label={
                  startDate && endDate ? `${startDate} → ${endDate}` : 'PICK DATE RANGE'
                }
                variant="neutral"
                onPress={() => setRangePickerVisible(true)}
              />
            </View>
            {startDate || endDate ? (
              <BrutalButton
                label="CLEAR"
                variant="expense"
                onPress={() => {
                  setStartDate(undefined);
                  setEndDate(undefined);
                }}
              />
            ) : null}
          </View>
        </View>

        {/* Amount Range */}
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <BrutalInput
              label="Min Amount"
              mono
              value={minText}
              onChangeText={setMinText}
              keyboardType="decimal-pad"
              placeholder="0.00"
            />
          </View>
          <View style={{ flex: 1 }}>
            <BrutalInput
              label="Max Amount"
              mono
              value={maxText}
              onChangeText={setMaxText}
              keyboardType="decimal-pad"
              placeholder="Any"
            />
          </View>
        </View>

        {/* Accounts */}
        {accounts.length > 0 ? (
          <View style={{ gap: SPACING.xs }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              ACCOUNTS
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
              {accounts.map((acc) => {
                const selected = accountIds.includes(acc.id);
                return (
                  <Pressable
                    key={acc.id}
                    onPress={() => setAccountIds((prev) => toggleId(prev, acc.id))}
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
                      {acc.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Categories */}
        {categories.length > 0 ? (
          <View style={{ gap: SPACING.xs }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              CATEGORIES
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
              {categories.map((cat) => {
                const selected = categoryIds.includes(cat.id);
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setCategoryIds((prev) => toggleId(prev, cat.id))}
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
            </View>
          </View>
        ) : null}

        {/* Tags */}
        {tags.length > 0 ? (
          <View style={{ gap: SPACING.xs }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              #TAGS
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
              {tags.map((tag) => {
                const selected = tagIds.includes(tag.id);
                return (
                  <Pressable
                    key={tag.id}
                    onPress={() => setTagIds((prev) => toggleId(prev, tag.id))}
                    style={{
                      minHeight: MIN_TOUCH_TARGET,
                      paddingHorizontal: SPACING.sm,
                      borderWidth: BORDER_WIDTH,
                      borderColor: colors.inkPrimary,
                      borderRadius: RADIUS.md,
                      backgroundColor: selected ? colors.accentSecondary : colors.bgSurface,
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
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <BrutalButton label="CLEAR ALL" variant="neutral" onPress={handleClear} />
          </View>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label="APPLY FILTERS"
              variant="primary"
              onPress={handleApply}
              testID="apply-search-filters"
            />
          </View>
        </View>
      </ScrollView>

      <CustomDateRangeSheet
        visible={rangePickerVisible}
        onClose={() => setRangePickerVisible(false)}
        initialStartDate={startDate ?? '2026-01-01'}
        initialEndDate={endDate ?? '2026-12-31'}
        onConfirm={(s, e) => {
          setStartDate(s);
          setEndDate(e);
        }}
      />
    </KeyboardAvoidingView>
  );
}

export function SearchFilterSheet({
  visible,
  onClose,
  filters,
  accounts,
  categories,
  tags,
  onApply,
}: SearchFilterSheetProps) {
  return (
    <BrutalBottomSheet
      visible={visible}
      onClose={onClose}
      title="Filter Transactions"
      testID="search-filter-sheet"
    >
      {visible ? (
        <SearchFilterBody
          key={JSON.stringify(filters)}
          onClose={onClose}
          filters={filters}
          accounts={accounts}
          categories={categories}
          tags={tags}
          onApply={onApply}
        />
      ) : null}
    </BrutalBottomSheet>
  );
}
