import * as Haptics from 'expo-haptics';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBrutalTheme } from '../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, MIN_TOUCH_TARGET, SPACING } from '../theme/tokens';

export interface BrutalBottomNavItem {
  id: string;
  label: string;
  /** Short glyph shown above the label (keeps Phase 1 free of an icon dependency). */
  icon?: string;
}

export interface BrutalBottomNavProps {
  items: BrutalBottomNavItem[];
  activeId: string;
  onChange: (id: string) => void;
  testID?: string;
}

/**
 * Bottom navigation: 3dp top border on bgSurface, active tab filled with
 * accentCta. Bottom padding follows the safe-area inset so the bar clears
 * gesture bars / home indicators (spec acceptance criteria).
 */
export function BrutalBottomNav({ items, activeId, onChange, testID }: BrutalBottomNavProps) {
  const { colors } = useBrutalTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        backgroundColor: colors.bgSurface,
        borderTopColor: colors.inkPrimary,
        borderTopWidth: BORDER_WIDTH,
        paddingBottom: insets.bottom,
      }}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              onChange(item.id);
            }}
            style={{
              flex: 1,
              minHeight: Math.max(MIN_TOUCH_TARGET, 56),
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: SPACING.sm,
              backgroundColor: active ? colors.accentCta : 'transparent',
            }}
          >
            {item.icon ? (
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.body,
                  color: active ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                {item.icon}
              </Text>
            ) : null}
            <Text
              numberOfLines={1}
              style={{
                fontFamily: active ? FONT_FAMILY.uiBold : FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: active ? colors.inkOnAccent : colors.inkPrimary,
              }}
            >
              {item.label.toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
