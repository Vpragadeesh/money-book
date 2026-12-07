import * as Haptics from 'expo-haptics';
import { Pressable, Text, View } from 'react-native';

import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../theme/tokens';

export interface BrutalBarPoint {
  key: string;
  label: string;
  valueCents: number;
  color?: string;
}

export interface BrutalBarChartProps {
  points: BrutalBarPoint[];
  selectedKey?: string | null;
  onSelectBar?: (key: string) => void;
  defaultColor?: string;
  height?: number;
  testID?: string;
}

function compactAmount(cents: number): string {
  const abs = Math.abs(cents);
  if (abs === 0) return '0';
  if (abs >= 100_000_00) return `${(cents / 100_000).toFixed(0)}k`;
  if (abs >= 1_000_00) return `${(cents / 100_000).toFixed(1)}k`;
  return String(Math.round(cents / 100));
}

export function BrutalBarChart({
  points,
  selectedKey,
  onSelectBar,
  defaultColor,
  height = 148,
  testID,
}: BrutalBarChartProps) {
  const { colors } = useBrutalTheme();
  const maxCents = Math.max(1, ...points.map((p) => Math.abs(p.valueCents)));
  const fillDefault = defaultColor ?? colors.accentTransfer;

  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: SPACING.xs,
        paddingTop: SPACING.sm,
      }}
    >
      {points.map((point) => {
        const selected = selectedKey === point.key;
        const ratio = Math.abs(point.valueCents) / maxCents;
        const barHeight = point.valueCents === 0 ? 6 : Math.max(12, Math.round(ratio * height));
        const fillColor = selected ? colors.accentCta : (point.color ?? fillDefault);

        return (
          <Pressable
            key={point.key}
            onPress={() => {
              if (!onSelectBar) return;
              Haptics.selectionAsync().catch(() => undefined);
              onSelectBar(point.key);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${point.label}: ${compactAmount(point.valueCents)}`}
            style={{
              flex: 1,
              minHeight: MIN_TOUCH_TARGET,
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: SPACING.xs,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONT_FAMILY.monoBold,
                fontSize: 10,
                color: colors.inkPrimary,
              }}
            >
              {compactAmount(point.valueCents)}
            </Text>

            <View
              style={{
                width: '100%',
                height,
                justifyContent: 'flex-end',
                paddingRight: 3,
                paddingBottom: 3,
              }}
            >
              <View style={{ position: 'relative', width: '100%', height: barHeight }}>
                {/* Hard offset shadow */}
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: 3,
                    left: 3,
                    right: -3,
                    bottom: -3,
                    backgroundColor: colors.inkPrimary,
                    borderRadius: RADIUS.sm,
                  }}
                />
                <View
                  style={{
                    flex: 1,
                    backgroundColor: fillColor,
                    borderColor: colors.inkPrimary,
                    borderWidth: BORDER_WIDTH,
                    borderRadius: RADIUS.sm,
                  }}
                />
              </View>
            </View>

            <Text
              style={{
                fontFamily: selected ? FONT_FAMILY.uiBold : FONT_FAMILY.monoMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              {point.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
