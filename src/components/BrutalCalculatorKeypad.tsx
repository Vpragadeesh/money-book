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

export interface BrutalCalculatorKeypadProps {
  onKeyPress: (key: string) => void;
  onDone?: () => void;
  showDone?: boolean;
  testID?: string;
}

type KeyKind = 'digit' | 'op' | 'clear' | 'equals' | 'done';

interface KeyDef {
  label: string;
  value: string;
  kind: KeyKind;
  flex?: number;
}

const KEY_ROWS: KeyDef[][] = [
  [
    { label: 'C', value: 'C', kind: 'clear' },
    { label: '÷', value: '÷', kind: 'op' },
    { label: '×', value: '×', kind: 'op' },
    { label: '⌫', value: '⌫', kind: 'clear' },
  ],
  [
    { label: '7', value: '7', kind: 'digit' },
    { label: '8', value: '8', kind: 'digit' },
    { label: '9', value: '9', kind: 'digit' },
    { label: '−', value: '-', kind: 'op' },
  ],
  [
    { label: '4', value: '4', kind: 'digit' },
    { label: '5', value: '5', kind: 'digit' },
    { label: '6', value: '6', kind: 'digit' },
    { label: '+', value: '+', kind: 'op' },
  ],
  [
    { label: '1', value: '1', kind: 'digit' },
    { label: '2', value: '2', kind: 'digit' },
    { label: '3', value: '3', kind: 'digit' },
    { label: '=', value: '=', kind: 'equals' },
  ],
  [
    { label: '0', value: '0', kind: 'digit', flex: 2 },
    { label: '.', value: '.', kind: 'digit' },
    { label: 'OK', value: 'DONE', kind: 'done' },
  ],
];

export function BrutalCalculatorKeypad({
  onKeyPress,
  onDone,
  showDone = true,
  testID,
}: BrutalCalculatorKeypadProps) {
  const { colors } = useBrutalTheme();

  const backgroundFor = (kind: KeyKind): string => {
    switch (kind) {
      case 'op':
        return colors.accentTransfer;
      case 'clear':
        return colors.accentExpense;
      case 'equals':
        return colors.accentSecondary;
      case 'done':
        return colors.accentCta;
      default:
        return colors.bgSurface;
    }
  };

  return (
    <View
      testID={testID}
      style={{
        backgroundColor: colors.bgCanvas,
        borderTopColor: colors.inkPrimary,
        borderTopWidth: BORDER_WIDTH,
        padding: SPACING.sm,
        gap: SPACING.xs,
      }}
    >
      {KEY_ROWS.map((row, rowIndex) => (
        <View key={rowIndex} style={{ flexDirection: 'row', gap: SPACING.xs }}>
          {row.map((keyDef) => {
            if (keyDef.kind === 'done' && !showDone) {
              return null;
            }
            const isDigit = keyDef.kind === 'digit';
            return (
              <Pressable
                key={keyDef.value}
                testID={`calc-key-${keyDef.value}`}
                accessibilityRole="button"
                accessibilityLabel={keyDef.label}
                onPressIn={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                }}
                onPress={() => {
                  if (keyDef.kind === 'done') {
                    onDone?.();
                  } else {
                    onKeyPress(keyDef.value);
                  }
                }}
                style={({ pressed }) => ({
                  flex: keyDef.flex ?? 1,
                  minHeight: Math.max(MIN_TOUCH_TARGET, 50),
                  backgroundColor: backgroundFor(keyDef.kind),
                  borderColor: colors.inkPrimary,
                  borderWidth: BORDER_WIDTH,
                  borderRadius: RADIUS.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
                })}
              >
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.monoExtraBold,
                    fontSize: FONT_SIZE.bodyLarge,
                    color: isDigit ? colors.inkPrimary : colors.inkOnAccent,
                  }}
                >
                  {keyDef.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
