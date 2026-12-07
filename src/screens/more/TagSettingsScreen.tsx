import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSurface,
  useBrutalToast,
} from '../../components';
import { TagRepository, type SqlDatabase, type TagWithUsageCount } from '../../db';
import { CATEGORY_COLORS } from '../../lib/categoryIcons';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from '../../theme/tokens';

export interface TagSettingsScreenProps {
  db: SqlDatabase;
  onBack: () => void;
  onChanged?: () => void;
}

const TAG_COLOR_SWATCHES = ['#D4A5FF', ...CATEGORY_COLORS];

export function TagSettingsScreen({ db, onBack, onChanged }: TagSettingsScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const tagRepo = useMemo(() => new TagRepository(db), [db]);

  const [tags, setTags] = useState<TagWithUsageCount[]>([]);
  const [search, setSearch] = useState('');
  const [sheetVisible, setSheetVisible] = useState(false);
  const [editingTag, setEditingTag] = useState<TagWithUsageCount | null>(null);
  const [tagName, setTagName] = useState('');
  const [tagColor, setTagColor] = useState<string | null>('#D4A5FF');
  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const loadTags = useCallback(async () => {
    const rows = await tagRepo.listTagsWithCounts(search);
    setTags(rows);
  }, [tagRepo, search]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const rows = await tagRepo.listTagsWithCounts(search);
      if (!cancelled) setTags(rows);
    })();
    return () => {
      cancelled = true;
    };
  }, [tagRepo, search]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const openCreate = () => {
    setEditingTag(null);
    setTagName('');
    setTagColor('#D4A5FF');
    setNameError(undefined);
    setSheetVisible(true);
  };

  const openEdit = (tag: TagWithUsageCount) => {
    setEditingTag(tag);
    setTagName(tag.name);
    setTagColor(tag.color ?? '#D4A5FF');
    setNameError(undefined);
    setSheetVisible(true);
  };

  const handleSave = async () => {
    if (!tagName.trim().replace(/^#+/, '').trim()) {
      setNameError('Tag name cannot be empty');
      return;
    }
    setNameError(undefined);
    setSaving(true);
    try {
      if (editingTag) {
        await tagRepo.updateTag(editingTag.id, { name: tagName, color: tagColor });
        showToast('Tag updated', { variant: 'cta' });
      } else {
        await tagRepo.createTag(tagName, tagColor);
        showToast('Tag created', { variant: 'income' });
      }
      await loadTags();
      onChanged?.();
      setSheetVisible(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Failed to save tag');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTag) return;
    setSaving(true);
    try {
      await tagRepo.deleteTag(editingTag.id);
      showToast(`Deleted #${editingTag.name}`, { variant: 'expense' });
      await loadTags();
      onChanged?.();
      setSheetVisible(false);
    } finally {
      setSaving(false);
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
          style={{
            flex: 1,
            textAlign: 'center',
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.heading,
            color: colors.inkPrimary,
          }}
        >
          Tag Settings
        </Text>

        <BrutalSurface
          onPress={openCreate}
          backgroundColor={colors.accentCta}
          accessibilityLabel="Add tag"
          testID="tag-settings-add-button"
        >
          <Text
            style={{
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.md,
              lineHeight: MIN_TOUCH_TARGET,
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.body,
              color: colors.inkOnAccent,
            }}
          >
            + TAG
          </Text>
        </BrutalSurface>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        <BrutalInput
          label="FILTER TAGS"
          value={search}
          onChangeText={setSearch}
          placeholder="Search #tags..."
          testID="tag-settings-search"
        />

        {tags.length === 0 ? (
          <BrutalCard>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
                marginBottom: SPACING.xs,
              }}
            >
              No tags found
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Create `#tags` to group trips, events, or shared bills across categories.
            </Text>
          </BrutalCard>
        ) : (
          tags.map((tag) => (
            <BrutalCard
              key={tag.id}
              onPress={() => openEdit(tag)}
              accessibilityLabel={`Edit tag ${tag.name}`}
              testID={`tag-settings-item-${tag.id}`}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: SPACING.sm,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flex: 1 }}>
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderWidth: 2,
                      borderColor: colors.inkPrimary,
                      borderRadius: RADIUS.sm,
                      backgroundColor: tag.color ?? '#D4A5FF',
                    }}
                  />
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: FONT_SIZE.bodyLarge,
                      color: colors.inkPrimary,
                    }}
                  >
                    #{tag.name}
                  </Text>
                </View>

                <BrutalBadge label={`${tag.transactionCount} ENTRIES`} variant="secondary" />
              </View>
            </BrutalCard>
          ))
        )}
      </ScrollView>

      <BrutalBottomSheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        title={editingTag ? `Edit #${editingTag.name}` : 'New Tag'}
        testID="tag-settings-sheet"
      >
        <View style={{ gap: SPACING.md }}>
          <BrutalInput
            label="TAG NAME"
            value={tagName}
            onChangeText={setTagName}
            placeholder="e.g. travel, work, split"
            error={nameError}
            testID="tag-name-input"
          />

          <View style={{ gap: SPACING.xs }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              TAG COLOR
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
              {TAG_COLOR_SWATCHES.map((swatch) => {
                const selected = tagColor === swatch;
                return (
                  <Pressable
                    key={swatch}
                    onPress={() => setTagColor(swatch)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={{
                      width: 40,
                      height: 40,
                      borderWidth: selected ? 4 : 2,
                      borderColor: colors.inkPrimary,
                      borderRadius: RADIUS.sm,
                      backgroundColor: swatch,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {selected ? (
                      <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkOnAccent }}>
                        ✓
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
            {editingTag ? (
              <View style={{ flex: 1 }}>
                <BrutalButton
                  label="DELETE"
                  variant="expense"
                  onPress={handleDelete}
                  disabled={saving}
                  testID="tag-delete-button"
                />
              </View>
            ) : (
              <View style={{ flex: 1 }}>
                <BrutalButton label="CANCEL" variant="neutral" onPress={() => setSheetVisible(false)} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <BrutalButton
                label={editingTag ? 'SAVE' : 'CREATE'}
                variant="primary"
                onPress={handleSave}
                disabled={saving}
                testID="tag-save-button"
              />
            </View>
          </View>
        </View>
      </BrutalBottomSheet>
    </View>
  );
}
