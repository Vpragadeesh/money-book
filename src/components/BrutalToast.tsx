import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBrutalTheme } from '../theme/ThemeContext';
import { FONT_FAMILY, FONT_SIZE, SPACING } from '../theme/tokens';
import { BrutalSurface } from './BrutalSurface';
import type { BrutalBadgeVariant } from './BrutalBadge';

export type BrutalToastVariant = Extract<
  BrutalBadgeVariant,
  'income' | 'expense' | 'transfer' | 'cta' | 'secondary' | 'neutral'
>;

export interface ShowToastOptions {
  variant?: BrutalToastVariant;
  durationMs?: number;
}

interface ToastState {
  message: string;
  variant: BrutalToastVariant;
}

const BrutalToastContext = createContext<{
  showToast: (message: string, options?: ShowToastOptions) => void;
} | null>(null);

export function useBrutalToast() {
  const ctx = useContext(BrutalToastContext);
  if (!ctx) {
    throw new Error('useBrutalToast must be used within <BrutalToastProvider>');
  }
  return ctx;
}

/** Wrap the app once; call `useBrutalToast().showToast('Saved')` from anywhere below it. */
export function BrutalToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useBrutalTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));

  const showToast = useCallback(
    (message: string, options: ShowToastOptions = {}) => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ message, variant: options.variant ?? 'cta' });
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() =>
          setToast(null),
        );
      }, options.durationMs ?? 2600);
    },
    [opacity],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  const backgroundColor =
    toast?.variant === 'income'
      ? colors.accentIncome
      : toast?.variant === 'expense'
        ? colors.accentExpense
        : toast?.variant === 'transfer'
          ? colors.accentTransfer
          : toast?.variant === 'secondary'
            ? colors.accentSecondary
            : toast?.variant === 'cta'
              ? colors.accentCta
              : colors.bgSurface;

  return (
    <BrutalToastContext.Provider value={value}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: SPACING.lg,
            right: SPACING.lg,
            bottom: insets.bottom + 88,
            opacity,
          }}
        >
          <BrutalSurface backgroundColor={backgroundColor}>
            <Text
              accessibilityLiveRegion="polite"
              style={{
                paddingHorizontal: SPACING.lg,
                paddingVertical: SPACING.md,
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: toast.variant === 'neutral' ? colors.inkPrimary : colors.inkOnAccent,
              }}
            >
              {toast.message}
            </Text>
          </BrutalSurface>
        </Animated.View>
      ) : null}
    </BrutalToastContext.Provider>
  );
}
