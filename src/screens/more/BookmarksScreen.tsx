import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalButton,
  BrutalCard,
  BrutalSurface,
  MoneyText,
  useBrutalToast,
} from '../../components';
import { BookmarkRepository, type Bookmark, type SqlDatabase } from '../../db';
import { formatCents } from '../../lib/money';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  SPACING,
} from '../../theme/tokens';

export interface BookmarksScreenProps {
  db: SqlDatabase;
  onBack: () => void;
}

export function BookmarksScreen({ db, onBack }: BookmarksScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const bookmarkRepo = useMemo(() => new BookmarkRepository(db), [db]);

  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);

  const refreshBookmarks = useCallback(async () => {
    const loaded = await bookmarkRepo.listBookmarks();
    setBookmarks(loaded);
  }, [bookmarkRepo]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loaded = await bookmarkRepo.listBookmarks();
      if (!cancelled) setBookmarks(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [bookmarkRepo]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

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
          1-Tap Bookmarks
        </Text>

        <View style={{ width: MIN_TOUCH_TARGET }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        {bookmarks.length === 0 ? (
          <BrutalCard>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
                marginBottom: SPACING.xs,
              }}
            >
              No bookmarks saved yet
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Open the Transaction Composer (+) and tap ★ SAVE AS BOOKMARK to save frequent entries for 1-tap logging.
            </Text>
          </BrutalCard>
        ) : (
          bookmarks.map((bm) => (
            <BrutalCard key={bm.id}>
              <View style={{ gap: SPACING.sm }}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <BrutalBadge label={bm.template.type.toUpperCase()} variant={bm.template.type} />
                  <MoneyText cents={bm.template.amountCents} style={{ fontSize: FONT_SIZE.bodyLarge }} />
                </View>

                <Text
                  style={{
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.bodyLarge,
                    color: colors.inkPrimary,
                  }}
                >
                  ★ {bm.label}
                </Text>

                <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
                  <View style={{ flex: 1 }}>
                    <BrutalButton
                      label="LOG NOW"
                      variant="primary"
                      onPress={async () => {
                        try {
                          await bookmarkRepo.quickLogBookmark(bm.id);
                          showToast(`Logged ${formatCents(bm.template.amountCents)}`, {
                            variant: bm.template.type,
                          });
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Failed to log', {
                            variant: 'expense',
                          });
                        }
                      }}
                    />
                  </View>
                  <BrutalButton
                    label="DEL"
                    variant="expense"
                    onPress={async () => {
                      await bookmarkRepo.deleteBookmark(bm.id);
                      showToast(`Removed ${bm.label}`, { variant: 'expense' });
                      await refreshBookmarks();
                    }}
                  />
                </View>
              </View>
            </BrutalCard>
          ))
        )}
      </ScrollView>
    </View>
  );
}
