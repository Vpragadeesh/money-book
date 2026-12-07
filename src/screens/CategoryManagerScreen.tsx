import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  PanResponder,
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
  useBrutalToast,
} from '../components';
import {
  CategoryRepository,
  SettingsRepository,
  type Category,
  type CategoryType,
  type SqlDatabase,
} from '../db';
import { CATEGORY_COLORS, CATEGORY_ICONS, categoryGlyph } from '../lib/categoryIcons';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';

export interface CategoryManagerScreenProps {
  db: SqlDatabase;
  initialType?: CategoryType;
  onBack: () => void;
  onChanged?: () => void;
}

const ROW_STEP_HEIGHT = 76;

interface CategoryFormBodyProps {
  type: CategoryType;
  category: Category | null;
  parentOptions: Category[];
  subcategoriesEnabled: boolean;
  categoryRepo: CategoryRepository;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

function CategoryFormBody({
  type,
  category,
  parentOptions,
  subcategoriesEnabled,
  categoryRepo,
  onSaved,
  onClose,
}: CategoryFormBodyProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(category?.icon ?? 'other');
  const [color, setColor] = useState<string | null>(category?.color ?? CATEGORY_COLORS[0]);
  const [parentId, setParentId] = useState<number | null>(category?.parentId ?? null);
  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError('Category name is required');
      return;
    }
    setNameError(undefined);
    setSaving(true);
    try {
      if (category) {
        await categoryRepo.updateCategory(category.id, {
          name: trimmed,
          icon,
          color,
          parentId: subcategoriesEnabled ? parentId : category.parentId,
        });
        showToast(`Updated ${trimmed}`, { variant: 'cta' });
      } else {
        await categoryRepo.createCategory({
          name: trimmed,
          type,
          icon,
          color,
          parentId: subcategoriesEnabled ? parentId : null,
        });
        showToast(`Added ${trimmed}`, { variant: 'income' });
      }
      await onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save category', {
        variant: 'expense',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!category) return;
    setSaving(true);
    try {
      await categoryRepo.deleteCategory(category.id);
      showToast(`Deleted ${category.name}`, { variant: 'expense' });
      await onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete category', {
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
        <BrutalInput
          label="Category Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Groceries, Salary"
          error={nameError}
          testID="category-name-input"
        />

        {subcategoriesEnabled && parentOptions.length > 0 ? (
          <View>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
                marginBottom: SPACING.xs,
              }}
            >
              PARENT CATEGORY (OPTIONAL)
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
              <Pressable
                onPress={() => setParentId(null)}
                style={{
                  minHeight: MIN_TOUCH_TARGET,
                  paddingHorizontal: SPACING.md,
                  justifyContent: 'center',
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: parentId === null ? colors.accentCta : colors.bgSurface,
                }}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.caption,
                    color: parentId === null ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  TOP LEVEL
                </Text>
              </Pressable>
              {parentOptions
                .filter((p) => p.id !== category?.id)
                .map((parent) => {
                  const selected = parentId === parent.id;
                  return (
                    <Pressable
                      key={parent.id}
                      onPress={() => setParentId(parent.id)}
                      style={{
                        minHeight: MIN_TOUCH_TARGET,
                        paddingHorizontal: SPACING.md,
                        justifyContent: 'center',
                        borderWidth: BORDER_WIDTH,
                        borderColor: colors.inkPrimary,
                        borderRadius: RADIUS.md,
                        backgroundColor: selected ? colors.accentCta : colors.bgSurface,
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONT_FAMILY.uiBold,
                          fontSize: FONT_SIZE.caption,
                          color: selected ? colors.inkOnAccent : colors.inkPrimary,
                        }}
                      >
                        {parent.name}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
          </View>
        ) : null}

        <View>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
              marginBottom: SPACING.xs,
            }}
          >
            GEOMETRIC ICON
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
            {CATEGORY_ICONS.map((item) => {
              const selected = icon === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setIcon(item.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    minWidth: MIN_TOUCH_TARGET,
                    minHeight: MIN_TOUCH_TARGET,
                    paddingHorizontal: SPACING.sm,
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
                      fontSize: FONT_SIZE.bodyLarge,
                      color: selected ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {item.glyph}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
              marginBottom: SPACING.xs,
            }}
          >
            TAG COLOR
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
            {CATEGORY_COLORS.map((hex) => {
              const selected = color === hex;
              return (
                <Pressable
                  key={hex}
                  onPress={() => setColor(hex)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    width: MIN_TOUCH_TARGET,
                    height: MIN_TOUCH_TARGET,
                    borderWidth: selected ? 4 : BORDER_WIDTH,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.md,
                    backgroundColor: hex,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {selected ? (
                    <Text
                      style={{
                        fontFamily: FONT_FAMILY.uiBold,
                        fontSize: FONT_SIZE.body,
                        color: colors.inkOnAccent,
                      }}
                    >
                      ✓
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs }}>
          {category ? (
            <View style={{ flex: 1 }}>
              <BrutalButton
                label="DELETE"
                variant="expense"
                onPress={handleDelete}
                disabled={saving}
              />
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              <BrutalButton label="CANCEL" variant="neutral" onPress={onClose} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <BrutalButton
              label={category ? 'SAVE' : 'CREATE'}
              variant="primary"
              onPress={handleSave}
              disabled={saving}
              testID="category-save-button"
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

interface ReorderableRowProps {
  category: Category;
  index: number;
  total: number;
  isSubcategory: boolean;
  onPress: () => void;
  onMoveByDelta: (fromIndex: number, deltaSteps: number) => void;
  onDragActiveChange: (active: boolean) => void;
}

function ReorderableCategoryRow({
  category,
  index,
  total,
  isSubcategory,
  onPress,
  onMoveByDelta,
  onDragActiveChange,
}: ReorderableRowProps) {
  const { colors } = useBrutalTheme();
  const [dragging, setDragging] = useState(false);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          setDragging(true);
          onDragActiveChange(true);
        },
        onPanResponderRelease: (_, gesture) => {
          setDragging(false);
          onDragActiveChange(false);
          const steps = Math.round(gesture.dy / ROW_STEP_HEIGHT);
          if (steps !== 0) {
            onMoveByDelta(index, steps);
          }
        },
        onPanResponderTerminate: () => {
          setDragging(false);
          onDragActiveChange(false);
        },
      }),
    [index, onMoveByDelta, onDragActiveChange],
  );

  return (
    <View
      style={{
        marginLeft: isSubcategory ? SPACING.lg : 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.xs,
      }}
    >
      <View
        {...panResponder.panHandlers}
        accessibilityLabel={`Drag to reorder ${category.name}`}
        style={{
          minWidth: MIN_TOUCH_TARGET,
          minHeight: MIN_TOUCH_TARGET,
          borderWidth: BORDER_WIDTH,
          borderColor: colors.inkPrimary,
          borderRadius: RADIUS.md,
          backgroundColor: dragging ? colors.accentCta : colors.bgSurface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          style={{
            fontFamily: FONT_FAMILY.monoBold,
            fontSize: FONT_SIZE.body,
            color: dragging ? colors.inkOnAccent : colors.inkPrimary,
          }}
        >
          ⋮⋮
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        <BrutalCard onPress={onPress} accessibilityLabel={`Edit ${category.name}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm }}>
            <View
              style={{
                width: 34,
                height: 34,
                borderWidth: 2,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.sm,
                backgroundColor: category.color ?? colors.bgCanvas,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.body,
                  color: category.color ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                {categoryGlyph(category.icon)}
              </Text>
            </View>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              {isSubcategory ? `↳ ${category.name}` : category.name}
            </Text>
          </View>
        </BrutalCard>
      </View>

      <View style={{ flexDirection: 'row', gap: 4 }}>
        <Pressable
          onPress={() => onMoveByDelta(index, -1)}
          disabled={index === 0}
          accessibilityRole="button"
          accessibilityLabel={`Move ${category.name} up`}
          style={{
            minWidth: MIN_TOUCH_TARGET,
            minHeight: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: colors.bgSurface,
            opacity: index === 0 ? 0.4 : 1,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>▲</Text>
        </Pressable>
        <Pressable
          onPress={() => onMoveByDelta(index, 1)}
          disabled={index === total - 1}
          accessibilityRole="button"
          accessibilityLabel={`Move ${category.name} down`}
          style={{
            minWidth: MIN_TOUCH_TARGET,
            minHeight: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: colors.bgSurface,
            opacity: index === total - 1 ? 0.4 : 1,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>▼</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function CategoryManagerScreen({
  db,
  initialType = 'expense',
  onBack,
  onChanged,
}: CategoryManagerScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const categoryRepo = useMemo(() => new CategoryRepository(db), [db]);
  const settingsRepo = useMemo(() => new SettingsRepository(db), [db]);

  const [activeType, setActiveType] = useState<CategoryType>(initialType);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategoriesEnabled, setSubcategoriesEnabled] = useState(false);
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const fetchState = useCallback(async () => {
    const [cats, subsEnabled] = await Promise.all([
      categoryRepo.listCategories({ type: activeType }),
      settingsRepo.getSubcategoriesEnabled(),
    ]);
    return { cats, subsEnabled };
  }, [categoryRepo, settingsRepo, activeType]);

  const refreshState = useCallback(async () => {
    const { cats, subsEnabled } = await fetchState();
    setCategories(cats);
    setSubcategoriesEnabled(subsEnabled);
    onChanged?.();
  }, [fetchState, onChanged]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { cats, subsEnabled } = await fetchState();
      if (!cancelled) {
        setCategories(cats);
        setSubcategoriesEnabled(subsEnabled);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchState]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const toggleSubcategories = async () => {
    const next = await settingsRepo.setSubcategoriesEnabled(!subcategoriesEnabled);
    setSubcategoriesEnabled(next);
    showToast(next ? 'Sub-Categories enabled' : 'Sub-Categories disabled', { variant: 'cta' });
    onChanged?.();
  };

  const visibleCategories = useMemo(() => {
    if (!subcategoriesEnabled) {
      return categories.filter((c) => c.parentId === null);
    }
    const topLevel = categories.filter((c) => c.parentId === null);
    const childrenByParent = new Map<number, Category[]>();
    for (const c of categories) {
      if (c.parentId !== null) {
        const list = childrenByParent.get(c.parentId) ?? [];
        list.push(c);
        childrenByParent.set(c.parentId, list);
      }
    }
    const ordered: Category[] = [];
    for (const parent of topLevel) {
      ordered.push(parent);
      const children = childrenByParent.get(parent.id);
      if (children) ordered.push(...children);
    }
    return ordered;
  }, [categories, subcategoriesEnabled]);

  const moveByDelta = useCallback(
    async (fromIndex: number, deltaSteps: number) => {
      const targetIndex = Math.max(0, Math.min(visibleCategories.length - 1, fromIndex + deltaSteps));
      if (targetIndex === fromIndex) return;
      const nextList = [...visibleCategories];
      const [moved] = nextList.splice(fromIndex, 1);
      nextList.splice(targetIndex, 0, moved);
      setCategories(nextList);
      await categoryRepo.reorderCategories(nextList.map((c) => c.id));
      onChanged?.();
    },
    [visibleCategories, categoryRepo, onChanged],
  );

  const parentOptions = useMemo(
    () => categories.filter((c) => c.parentId === null),
    [categories],
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      {/* Header */}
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
          style={{
            flex: 1,
            textAlign: 'center',
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.heading,
            color: colors.inkPrimary,
          }}
        >
          Categories
        </Text>

        <BrutalSurface
          onPress={() => {
            setEditingCategory(null);
            setSheetVisible(true);
          }}
          backgroundColor={colors.accentCta}
          accessibilityLabel="Add category"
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
        scrollEnabled={scrollEnabled}
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        {/* Global Sub-Category Toggle */}
        <Pressable
          onPress={toggleSubcategories}
          accessibilityRole="switch"
          accessibilityState={{ checked: subcategoriesEnabled }}
          style={{
            minHeight: MIN_TOUCH_TARGET,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: SPACING.md,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: colors.bgSurface,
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
              Sub-Categories
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Group nested categories under top-level parents
            </Text>
          </View>
          <BrutalBadge
            label={subcategoriesEnabled ? 'ENABLED' : 'DISABLED'}
            variant={subcategoriesEnabled ? 'income' : 'neutral'}
          />
        </Pressable>

        {/* Expense / Income Toggle */}
        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          {(['expense', 'income'] as const).map((type) => {
            const active = activeType === type;
            return (
              <Pressable
                key={type}
                onPress={() => setActiveType(type)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  flex: 1,
                  minHeight: MIN_TOUCH_TARGET,
                  borderWidth: BORDER_WIDTH,
                  borderColor: colors.inkPrimary,
                  borderRadius: RADIUS.md,
                  backgroundColor: active
                    ? type === 'expense'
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
                    fontSize: FONT_SIZE.body,
                    color: active ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {type.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text
          style={{
            fontFamily: FONT_FAMILY.uiMedium,
            fontSize: FONT_SIZE.caption,
            color: colors.inkPrimary,
          }}
        >
          Drag ⋮⋮ or tap ▲ / ▼ to reorder. Tap a category to edit.
        </Text>

        <View style={{ gap: SPACING.sm }}>
          {visibleCategories.map((cat, idx) => (
            <ReorderableCategoryRow
              key={cat.id}
              category={cat}
              index={idx}
              total={visibleCategories.length}
              isSubcategory={cat.parentId !== null}
              onPress={() => {
                setEditingCategory(cat);
                setSheetVisible(true);
              }}
              onMoveByDelta={moveByDelta}
              onDragActiveChange={(dragging) => setScrollEnabled(!dragging)}
            />
          ))}
        </View>
      </ScrollView>

      <BrutalBottomSheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        title={editingCategory ? 'Edit Category' : 'New Category'}
      >
        {sheetVisible ? (
          <CategoryFormBody
            key={editingCategory ? `cat-${editingCategory.id}` : `new-${activeType}`}
            type={activeType}
            category={editingCategory}
            parentOptions={parentOptions}
            subcategoriesEnabled={subcategoriesEnabled}
            categoryRepo={categoryRepo}
            onSaved={refreshState}
            onClose={() => setSheetVisible(false)}
          />
        ) : null}
      </BrutalBottomSheet>
    </View>
  );
}
