import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { COLORS, type BrutalColors, type ThemeMode } from './tokens';

export interface ThemeContextValue {
  mode: ThemeMode;
  colors: BrutalColors;
  /** Force a mode, or pass 'system' to follow the OS again. */
  setMode: (mode: ThemeMode | 'system') => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [override, setOverride] = useState<ThemeMode | 'system'>('system');

  const mode: ThemeMode =
    override !== 'system' ? override : systemScheme === 'dark' ? 'dark' : 'light';

  const setMode = useCallback((next: ThemeMode | 'system') => setOverride(next), []);
  const toggleMode = useCallback(
    () =>
      setOverride((prev) =>
        (prev === 'system' ? systemScheme : prev) === 'dark' ? 'light' : 'dark',
      ),
    [systemScheme],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, colors: COLORS[mode], setMode, toggleMode }),
    [mode, setMode, toggleMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useBrutalTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useBrutalTheme must be used within <ThemeProvider>');
  }
  return ctx;
}
