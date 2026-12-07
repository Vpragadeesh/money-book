/**
 * MoneyBook design tokens — Phase 1 spec §2.
 * Source: phase_1_plan_mobile_foundation_neo_brutalist_ui_kit.md
 *
 * Keep values exact: screens/tests reference these tokens rather than
 * repeating hex values, so a palette change is a one-file change.
 */

export type ThemeMode = 'light' | 'dark';

export interface BrutalColors {
  bgCanvas: string;
  bgSurface: string;
  inkPrimary: string;
  accentIncome: string;
  accentExpense: string;
  accentTransfer: string;
  accentCta: string;
  accentSecondary: string;
  /** Derived helpers (not in the spec table; built from spec tokens). */
  inkOnAccent: string;
  disabledSurface: string;
  backdrop: string;
}

export const COLORS: Record<ThemeMode, BrutalColors> = {
  light: {
    bgCanvas: '#F4F1EA',
    bgSurface: '#FFFFFF',
    inkPrimary: '#121212',
    accentIncome: '#C6F135',
    accentExpense: '#FF5E5B',
    accentTransfer: '#38DBFF',
    accentCta: '#FFD100',
    accentSecondary: '#D4A5FF',
    inkOnAccent: '#121212',
    disabledSurface: '#E7E2D6',
    backdrop: 'rgba(18, 18, 18, 0.45)',
  },
  dark: {
    bgCanvas: '#000000',
    bgSurface: '#141414',
    inkPrimary: '#F4F1EA',
    accentIncome: '#00E599',
    accentExpense: '#FF4D4D',
    accentTransfer: '#3B82F6',
    accentCta: '#FFE600',
    accentSecondary: '#C084FC',
    inkOnAccent: '#121212',
    disabledSurface: '#2A2A2A',
    backdrop: 'rgba(0, 0, 0, 0.7)',
  },
};

/** Geometry (spec §2.2): 2.5–3dp borders, 4dp hard shadow, 0–8dp radius, 48dp targets. */
export const BORDER_WIDTH = 3;
export const BORDER_WIDTH_COMPACT = 2;
export const SHADOW_OFFSET = 4;
export const PRESS_OFFSET = 3;
export const RADIUS = {
  none: 0,
  sm: 2,
  md: 6,
  lg: 8,
} as const;
export const MIN_TOUCH_TARGET = 48;

/** 4dp-based spacing scale. */
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/**
 * Bundled font assets (see assets/fonts/). Registered by these family names
 * via expo-font in App.tsx; the weight-suffixed families are the reliable way
 * to select weights cross-platform with static TTFs.
 */
export const FONT_FAMILY = {
  uiMedium: 'SpaceGrotesk-Medium',
  uiBold: 'SpaceGrotesk-Bold',
  monoMedium: 'JetBrainsMono-Medium',
  monoBold: 'JetBrainsMono-Bold',
  monoExtraBold: 'JetBrainsMono-ExtraBold',
} as const;

export const FONT_ASSETS = {
  [FONT_FAMILY.uiMedium]: require('../../assets/fonts/SpaceGrotesk-Medium.ttf'),
  [FONT_FAMILY.uiBold]: require('../../assets/fonts/SpaceGrotesk-Bold.ttf'),
  [FONT_FAMILY.monoMedium]: require('../../assets/fonts/JetBrainsMono-Medium.ttf'),
  [FONT_FAMILY.monoBold]: require('../../assets/fonts/JetBrainsMono-Bold.ttf'),
  [FONT_FAMILY.monoExtraBold]: require('../../assets/fonts/JetBrainsMono-ExtraBold.ttf'),
} as const;

export const FONT_SIZE = {
  caption: 12,
  body: 16,
  bodyLarge: 18,
  heading: 22,
  title: 28,
} as const;

/** Tabular figures for monetary values (spec §2.3). */
export const TABULAR_FONT_VARIANT = ['tabular-nums'] as const;
