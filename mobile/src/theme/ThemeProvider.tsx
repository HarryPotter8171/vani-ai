import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import {
  amoledColors,
  darkColors,
  lightColors,
  type ThemeColors,
  type ThemeMode,
} from './colors';
import { getThemeMode, setThemeMode as persistThemeMode } from '../lib/storage';

interface ThemeContextValue {
  mode: ThemeMode;
  resolved: 'dark' | 'light';
  colors: ThemeColors;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  // Default to flagship Gemini Dark aesthetic before AsyncStorage hydrates.
  const [mode, setModeState] = useState<ThemeMode>('dark');

  useEffect(() => {
    let active = true;
    void getThemeMode().then((saved) => {
      if (active && saved) setModeState(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  const resolved: 'dark' | 'light' =
    mode === 'system'
      ? systemScheme === 'light'
        ? 'light'
        : 'dark'
      : mode === 'light'
        ? 'light'
        : 'dark';

  const colors: ThemeColors =
    mode === 'amoled'
      ? amoledColors
      : resolved === 'dark'
        ? darkColors
        : lightColors;

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void persistThemeMode(next);
  }, []);

  const value = useMemo(
    () => ({ mode, resolved, colors, setMode }),
    [mode, resolved, colors, setMode]
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={colors.statusBarStyle} />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
