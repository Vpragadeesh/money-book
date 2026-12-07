import { useState } from 'react';
import {
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useBrutalTheme } from '../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SHADOW_OFFSET,
  SPACING,
  TABULAR_FONT_VARIANT,
} from '../theme/tokens';

export interface BrutalInputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  /** Monetary inputs: JetBrains Mono + tabular figures (spec §2.3). */
  mono?: boolean;
  error?: string;
  hint?: string;
  editable?: boolean;
  maxLength?: number;
  multiline?: boolean;
  onFocus?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function BrutalInput({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  mono = false,
  error,
  hint,
  editable = true,
  maxLength,
  multiline = false,
  onFocus,
  style,
  testID,
}: BrutalInputProps) {
  const { colors } = useBrutalTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={style}>
      <Text
        style={{
          fontFamily: FONT_FAMILY.uiBold,
          fontSize: FONT_SIZE.caption,
          color: colors.inkPrimary,
          marginBottom: SPACING.xs,
        }}
      >
        {label.toUpperCase()}
      </Text>
      <View
        style={{
          marginRight: SHADOW_OFFSET,
          marginBottom: SHADOW_OFFSET,
        }}
      >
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
          accessibilityLabel={label}
          accessibilityState={{ disabled: !editable }}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={error ? colors.accentExpense : colors.inkPrimary}
          keyboardType={keyboardType}
          editable={editable}
          maxLength={maxLength}
          multiline={multiline}
          onFocus={() => {
            setFocused(true);
            onFocus?.();
          }}
          onBlur={() => setFocused(false)}
          style={{
            minHeight: multiline ? 96 : MIN_TOUCH_TARGET,
            textAlignVertical: multiline ? 'top' : 'center',
            backgroundColor: colors.bgSurface,
            borderColor: error ? colors.accentExpense : colors.inkPrimary,
            borderWidth: BORDER_WIDTH,
            borderRadius: RADIUS.md,
            paddingHorizontal: SPACING.md,
            paddingVertical: SPACING.sm,
            fontFamily: mono ? FONT_FAMILY.monoBold : FONT_FAMILY.uiMedium,
            fontVariant: mono ? [...TABULAR_FONT_VARIANT] : undefined,
            fontSize: FONT_SIZE.body,
            color: colors.inkPrimary,
            opacity: focused || editable ? 1 : 0.55,
          }}
        />
      </View>
      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.caption,
            color: colors.accentExpense,
            marginTop: SPACING.xs,
          }}
        >
          {error.toUpperCase()}
        </Text>
      ) : hint ? (
        <Text
          style={{
            fontFamily: FONT_FAMILY.uiMedium,
            fontSize: FONT_SIZE.caption,
            color: colors.inkPrimary,
            marginTop: SPACING.xs,
          }}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
