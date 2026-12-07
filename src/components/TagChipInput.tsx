import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { normalizeTagName, type Tag } from '../db';
import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  BORDER_WIDTH_COMPACT,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SHADOW_OFFSET,
  SPACING,
} from '../theme/tokens';

export interface TagChipInputProps {
  selectedTags: string[];
  availableTags: Tag[];
  onChange: (tags: string[]) => void;
  onFocus?: () => void;
  testID?: string;
}

export function TagChipInput({
  selectedTags,
  availableTags,
  onChange,
  onFocus,
  testID,
}: TagChipInputProps) {
  const { colors } = useBrutalTheme();
  const [draft, setDraft] = useState('');

  const addTag = (raw: string) => {
    const clean = normalizeTagName(raw);
    if (!clean) return;
    if (!selectedTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      onChange([...selectedTags, clean]);
    }
    setDraft('');
  };

  const removeTag = (name: string) => {
    onChange(selectedTags.filter((t) => t.toLowerCase() !== name.toLowerCase()));
  };

  const cleanDraft = normalizeTagName(draft);

  const suggestions = useMemo(() => {
    const selectedLower = new Set(selectedTags.map((t) => t.toLowerCase()));
    return availableTags
      .filter((t) => {
        if (selectedLower.has(t.name.toLowerCase())) return false;
        if (!cleanDraft) return true;
        return t.name.toLowerCase().includes(cleanDraft.toLowerCase());
      })
      .slice(0, 8);
  }, [availableTags, selectedTags, cleanDraft]);

  const exactMatchExists =
    cleanDraft.length > 0 &&
    (availableTags.some((t) => t.name.toLowerCase() === cleanDraft.toLowerCase()) ||
      selectedTags.some((t) => t.toLowerCase() === cleanDraft.toLowerCase()));

  const handleTextChange = (text: string) => {
    if (text.endsWith(' ') || text.endsWith(',')) {
      const candidate = text.slice(0, -1);
      if (normalizeTagName(candidate)) {
        addTag(candidate);
        return;
      }
    }
    setDraft(text);
  };

  return (
    <View style={{ gap: SPACING.xs }}>
      <Text
        style={{
          fontFamily: FONT_FAMILY.uiBold,
          fontSize: FONT_SIZE.caption,
          color: colors.inkPrimary,
        }}
      >
        TAGS (#TRIP, #WORK, #REIMBURSABLE)
      </Text>

      {selectedTags.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }}>
          {selectedTags.map((tag) => (
            <Pressable
              key={tag}
              onPress={() => removeTag(tag)}
              accessibilityRole="button"
              accessibilityLabel={`Remove tag ${tag}`}
              style={{
                minHeight: 40,
                paddingHorizontal: SPACING.sm,
                borderWidth: BORDER_WIDTH_COMPACT,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: colors.accentSecondary,
                flexDirection: 'row',
                alignItems: 'center',
                gap: SPACING.xs,
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.monoBold,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkOnAccent,
                }}
              >
                #{tag}
              </Text>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkOnAccent,
                }}
              >
                ✕
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ marginRight: SHADOW_OFFSET, marginBottom: SHADOW_OFFSET }}>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            transform: [{ translateX: SHADOW_OFFSET }, { translateY: SHADOW_OFFSET }],
            backgroundColor: colors.inkPrimary,
            borderColor: colors.inkPrimary,
            borderWidth: BORDER_WIDTH,
            borderRadius: RADIUS.md,
          }}
        />
        <TextInput
          testID={testID}
          value={draft}
          onChangeText={handleTextChange}
          onSubmitEditing={() => addTag(draft)}
          onFocus={onFocus}
          placeholder="Type #tag and press space or enter…"
          placeholderTextColor={colors.inkPrimary}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          style={{
            minHeight: MIN_TOUCH_TARGET,
            backgroundColor: colors.bgSurface,
            borderColor: colors.inkPrimary,
            borderWidth: BORDER_WIDTH,
            borderRadius: RADIUS.md,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
            fontFamily: FONT_FAMILY.monoMedium,
            fontSize: FONT_SIZE.body,
            color: colors.inkPrimary,
          }}
        />
      </View>

      {suggestions.length > 0 || (cleanDraft && !exactMatchExists) ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: SPACING.xs, paddingVertical: 2 }}
          keyboardShouldPersistTaps="handled"
        >
          {cleanDraft && !exactMatchExists ? (
            <Pressable
              onPress={() => addTag(cleanDraft)}
              accessibilityRole="button"
              style={{
                minHeight: 40,
                paddingHorizontal: SPACING.sm,
                borderWidth: BORDER_WIDTH_COMPACT,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: colors.accentCta,
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.monoBold,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkOnAccent,
                }}
              >
                + #{cleanDraft}
              </Text>
            </Pressable>
          ) : null}

          {suggestions.map((tag) => (
            <Pressable
              key={tag.id}
              onPress={() => addTag(tag.name)}
              accessibilityRole="button"
              style={{
                minHeight: 40,
                paddingHorizontal: SPACING.sm,
                borderWidth: BORDER_WIDTH_COMPACT,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: colors.bgSurface,
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.monoMedium,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkPrimary,
                }}
              >
                #{tag.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
