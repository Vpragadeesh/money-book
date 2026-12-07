import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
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
  useBrutalToast,
} from '../../components';
import type { CreateNoteInput, Note, UpdateNoteInput } from '../../db';
import { formatDayHeader, todayDateKey, type PeriodRange } from '../../lib/periods';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from '../../theme/tokens';

export interface NoteViewProps {
  periodRange: PeriodRange;
  notes: Note[];
  refreshing: boolean;
  onRefresh: () => void;
  composerVisible: boolean;
  onCloseComposer: () => void;
  onCreateNote: (input: CreateNoteInput) => Promise<void>;
  onUpdateNote: (id: number, input: UpdateNoteInput) => Promise<void>;
  onDeleteNote: (id: number) => Promise<void>;
  onOpenNewNote: () => void;
}

interface NoteFormBodyProps {
  editingNote: Note | null;
  defaultDateKey: string;
  onCreateNote: (input: CreateNoteInput) => Promise<void>;
  onUpdateNote: (id: number, input: UpdateNoteInput) => Promise<void>;
  onDeleteNote: (id: number) => Promise<void>;
  onClose: () => void;
}

function NoteFormBody({
  editingNote,
  defaultDateKey,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onClose,
}: NoteFormBodyProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [title, setTitle] = useState(editingNote?.title ?? '');
  const [body, setBody] = useState(editingNote?.body ?? '');
  const [dateKey, setDateKey] = useState(
    editingNote ? editingNote.dateIso.slice(0, 10) : defaultDateKey,
  );
  const [isPinned, setIsPinned] = useState(editingNote?.isPinned ?? false);
  const [bodyError, setBodyError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!body.trim()) {
      setBodyError('Write some note text first');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())) {
      setBodyError('Date must use YYYY-MM-DD format');
      return;
    }
    setBodyError(undefined);
    setSaving(true);
    try {
      if (editingNote) {
        await onUpdateNote(editingNote.id, {
          title,
          body,
          dateIso: dateKey.trim(),
          isPinned,
        });
        showToast('Note updated', { variant: 'cta' });
      } else {
        await onCreateNote({
          title,
          body,
          dateIso: dateKey.trim(),
          isPinned,
        });
        showToast('Note saved', { variant: 'income' });
      }
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save note', { variant: 'expense' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingNote) return;
    setSaving(true);
    try {
      await onDeleteNote(editingNote.id);
      showToast('Note deleted', { variant: 'expense' });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: SPACING.md }}>
        <BrutalInput
          label="TITLE (OPTIONAL)"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Monthly Rent Checklist"
          testID="note-title-input"
        />
        <BrutalInput
          label="NOTE"
          value={body}
          onChangeText={setBody}
          placeholder="Write your note or reminder..."
          multiline
          error={bodyError}
          testID="note-body-input"
        />
        <BrutalInput
          label="DATE (YYYY-MM-DD)"
          value={dateKey}
          onChangeText={setDateKey}
          placeholder="2026-12-07"
          testID="note-date-input"
        />

        <Pressable
          onPress={() => setIsPinned((p) => !p)}
          accessibilityRole="switch"
          accessibilityState={{ checked: isPinned }}
          style={{
            minHeight: MIN_TOUCH_TARGET,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: SPACING.md,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: isPinned ? colors.accentCta : colors.bgSurface,
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.body,
              color: isPinned ? colors.inkOnAccent : colors.inkPrimary,
            }}
          >
            Pin note across months
          </Text>
          <BrutalBadge label={isPinned ? 'ON' : 'OFF'} variant={isPinned ? 'neutral' : 'secondary'} />
        </Pressable>

        <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
          {editingNote ? (
            <View style={{ flex: 1 }}>
              <BrutalButton
                label="DELETE"
                variant="expense"
                onPress={handleDelete}
                disabled={saving}
                testID="note-delete-button"
              />
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              <BrutalButton label="CANCEL" variant="neutral" onPress={onClose} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <BrutalButton
              label={editingNote ? 'UPDATE' : 'SAVE NOTE'}
              variant="primary"
              onPress={handleSave}
              disabled={saving}
              testID="note-save-button"
            />
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function NoteView({
  periodRange,
  notes,
  refreshing,
  onRefresh,
  composerVisible,
  onCloseComposer,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onOpenNewNote,
}: NoteViewProps) {
  const { colors } = useBrutalTheme();
  const [editingNote, setEditingNote] = useState<Note | null>(null);

  const sheetOpen = composerVisible || editingNote !== null;
  const today = todayDateKey();
  const defaultDateKey =
    today >= periodRange.startDate && today <= periodRange.endDate ? today : periodRange.startDate;

  const closeSheet = () => {
    setEditingNote(null);
    onCloseComposer();
  };

  return (
    <>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: SPACING.lg, paddingBottom: 110, gap: SPACING.sm }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.inkPrimary} />
        }
      >
        {notes.length === 0 ? (
          <BrutalCard onPress={onOpenNewNote} testID="note-empty-card">
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.bodyLarge,
                color: colors.inkPrimary,
                marginBottom: SPACING.xs,
              }}
            >
              No notes in {periodRange.label}
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Keep financial reminders, bill memos, or shopping notes here. Tap the + button below to add one.
            </Text>
          </BrutalCard>
        ) : (
          notes.map((item) => (
            <BrutalCard
              key={item.id}
              onPress={() => setEditingNote(item)}
              backgroundColor={item.isPinned ? colors.accentCta : colors.bgSurface}
              accessibilityLabel={`Edit note ${item.title || item.body.slice(0, 24)}`}
              testID={`note-card-${item.id}`}
            >
              <View style={{ gap: SPACING.xs }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: SPACING.xs,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: 11,
                      color: item.isPinned ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {formatDayHeader(item.dateIso)}
                  </Text>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      onUpdateNote(item.id, { isPinned: !item.isPinned }).catch(() => undefined);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={item.isPinned ? 'Unpin note' : 'Pin note'}
                  >
                    <BrutalBadge
                      label={item.isPinned ? 'PINNED' : 'PIN'}
                      variant={item.isPinned ? 'neutral' : 'secondary'}
                    />
                  </Pressable>
                </View>

                {item.title ? (
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.uiBold,
                      fontSize: FONT_SIZE.bodyLarge,
                      color: item.isPinned ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {item.title}
                  </Text>
                ) : null}

                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiMedium,
                    fontSize: FONT_SIZE.body,
                    color: item.isPinned ? colors.inkOnAccent : colors.inkPrimary,
                  }}
                >
                  {item.body}
                </Text>
              </View>
            </BrutalCard>
          ))
        )}
      </ScrollView>

      <BrutalBottomSheet
        visible={sheetOpen}
        onClose={closeSheet}
        title={editingNote ? 'Edit Note' : 'New Note'}
        testID="note-editor-sheet"
      >
        {sheetOpen ? (
          <NoteFormBody
            key={editingNote ? `edit-${editingNote.id}` : `new-${defaultDateKey}`}
            editingNote={editingNote}
            defaultDateKey={defaultDateKey}
            onCreateNote={onCreateNote}
            onUpdateNote={onUpdateNote}
            onDeleteNote={onDeleteNote}
            onClose={closeSheet}
          />
        ) : null}
      </BrutalBottomSheet>
    </>
  );
}
