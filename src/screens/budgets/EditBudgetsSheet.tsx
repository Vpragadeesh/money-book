import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';

import {
  BrutalBottomSheet,
  BrutalButton,
  BrutalInput,
  useBrutalToast,
} from '../../components';
import type { BudgetProgress, BudgetRepository, Category } from '../../db';
import { categoryGlyph } from '../../lib/categoryIcons';
import { formatCents, parseCents } from '../../lib/money';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '../../theme/tokens';

export interface EditBudgetsSheetProps {
  visible: boolean;
  onClose: () => void;
  monthKey: string;
  monthLabel: string;
  overallBudget: BudgetProgress | null;
  categoryBudgets: BudgetProgress[];
  expenseCategories: Category[];
  budgetRepo: BudgetRepository;
  onSaved: () => void;
}

function centsToInput(cents: number | undefined): string {
  if (cents === undefined) return '';
  return formatCents(cents).replace(/,/g, '');
}

function EditBudgetsBody({
  onClose,
  monthKey,
  monthLabel,
  overallBudget,
  categoryBudgets,
  expenseCategories,
  budgetRepo,
  onSaved,
}: Omit<EditBudgetsSheetProps, 'visible'>) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [overallText, setOverallText] = useState(() => centsToInput(overallBudget?.limitCents));
  const [categoryTexts, setCategoryTexts] = useState<Record<number, string>>(() => {
    const existingMap = new Map(categoryBudgets.map((b) => [b.categoryId, b.limitCents]));
    const initial: Record<number, string> = {};
    for (const cat of expenseCategories) {
      initial[cat.id] = centsToInput(existingMap.get(cat.id));
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    // Validate all non-empty inputs before writing
    let parsedOverall: number | null = null;
    if (overallText.trim()) {
      try {
        parsedOverall = parseCents(overallText);
        if (parsedOverall < 0) throw new Error('negative');
      } catch {
        showToast('Invalid overall budget amount', { variant: 'expense' });
        return;
      }
    }

    const parsedCategories: { category: Category; cents: number | null }[] = [];
    for (const cat of expenseCategories) {
      const raw = (categoryTexts[cat.id] ?? '').trim();
      if (!raw) {
        parsedCategories.push({ category: cat, cents: null });
        continue;
      }
      try {
        const cents = parseCents(raw);
        if (cents < 0) throw new Error('negative');
        parsedCategories.push({ category: cat, cents });
      } catch {
        showToast(`Invalid limit for ${cat.name}`, { variant: 'expense' });
        return;
      }
    }

    setSaving(true);
    try {
      if (parsedOverall !== null) {
        await budgetRepo.upsertBudget({
          categoryId: null,
          monthKey,
          limitCents: parsedOverall,
        });
      } else if (overallBudget) {
        await budgetRepo.deleteBudget(overallBudget.id);
      }

      const existingByCat = new Map(categoryBudgets.map((b) => [b.categoryId, b]));
      for (const { category, cents } of parsedCategories) {
        const existing = existingByCat.get(category.id);
        if (cents !== null) {
          await budgetRepo.upsertBudget({
            categoryId: category.id,
            monthKey,
            limitCents: cents,
          });
        } else if (existing) {
          await budgetRepo.deleteBudget(existing.id);
        }
      }

      showToast(`Saved ${monthLabel} budgets`, { variant: 'income' });
      onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save budgets', {
        variant: 'expense',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ maxHeight: 520 }}
        contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.sm }}
        keyboardShouldPersistTaps="handled"
      >
        <Text
          style={{
            fontFamily: FONT_FAMILY.uiMedium,
            fontSize: FONT_SIZE.caption,
            color: colors.inkPrimary,
          }}
        >
          Leave any field blank to remove its limit for {monthLabel}.
        </Text>

        <BrutalInput
          label="Overall Monthly Cap"
          mono
          value={overallText}
          onChangeText={setOverallText}
          keyboardType="decimal-pad"
          placeholder="e.g. 2500.00"
          testID="budget-overall-input"
        />

        <View
          style={{
            borderTopWidth: BORDER_WIDTH,
            borderTopColor: colors.inkPrimary,
            paddingTop: SPACING.md,
            gap: SPACING.md,
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            CATEGORY LIMITS
          </Text>
          {expenseCategories.map((cat) => (
            <View
              key={cat.id}
              style={{ flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.sm }}
            >
              <View
                style={{
                  width: 40,
                  height: 48,
                  marginBottom: 4,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: cat.color ?? colors.bgCanvas,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.bodyLarge,
                    color: cat.color ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {categoryGlyph(cat.icon)}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <BrutalInput
                  label={cat.name}
                  mono
                  value={categoryTexts[cat.id] ?? ''}
                  onChangeText={(text) =>
                    setCategoryTexts((prev) => ({ ...prev, [cat.id]: text }))
                  }
                  keyboardType="decimal-pad"
                  placeholder="No limit"
                />
              </View>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          <View style={{ flex: 1 }}>
            <BrutalButton label="CANCEL" variant="neutral" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <BrutalButton
              label="SAVE BUDGETS"
              variant="primary"
              onPress={handleSave}
              disabled={saving}
              testID="save-budgets-button"
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function EditBudgetsSheet({
  visible,
  onClose,
  monthKey,
  monthLabel,
  overallBudget,
  categoryBudgets,
  expenseCategories,
  budgetRepo,
  onSaved,
}: EditBudgetsSheetProps) {
  return (
    <BrutalBottomSheet
      visible={visible}
      onClose={onClose}
      title={`Edit Budgets · ${monthLabel}`}
      testID="edit-budgets-sheet"
    >
      {visible ? (
        <EditBudgetsBody
          key={monthKey}
          onClose={onClose}
          monthKey={monthKey}
          monthLabel={monthLabel}
          overallBudget={overallBudget}
          categoryBudgets={categoryBudgets}
          expenseCategories={expenseCategories}
          budgetRepo={budgetRepo}
          onSaved={onSaved}
        />
      ) : null}
    </BrutalBottomSheet>
  );
}
