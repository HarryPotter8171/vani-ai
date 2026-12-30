import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import {
  amoledColors,
  applyAccentToTheme,
  darkColors,
  lightColors,
  TEXT_SIZE_SCALES,
  type AccentId,
  type TextSize,
  type ThemeColors,
  type ThemeMode,
} from './colors';
import { setHapticsEnabledState } from '../lib/haptics';
import {
  getInitialThemePrefs,
  setAccentColor as persistAccentColor,
  setHapticsEnabled as persistHapticsEnabled,
  setTextSize as persistTextSize,
  setThemeMode as persistThemeMode,
} from '../lib/storage';

interface ThemeContextValue {
  isReady: boolean;
  mode: ThemeMode;
  resolved: 'dark' | 'light';
  accent: AccentId;
  textSize: TextSize;
  fontScale: number;
  hapticsEnabled: boolean;
  colors: ThemeColors;
  setMode: (mode: ThemeMode) => void;
  setAccent: (accent: AccentId) => void;
  setTextSize: (size: TextSize) => void;
  setHapticsEnabled: (enabled: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [isReady, setIsReady] = useState(false);
  const [mode, setModeState] = useState<ThemeMode>('dark');
  const [accent, setAccentState] = useState<AccentId>('violet');
  const [textSize, setTextSizeState] = useState<TextSize>('default');
  const [hapticsEnabled, setHapticsState] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    void getInitialThemePrefs()
      .then((prefs) => {
        if (!active) return;
        if (prefs.mode) setModeState(prefs.mode);
        if (prefs.accent) setAccentState(prefs.accent);
        if (prefs.textSize) setTextSizeState(prefs.textSize);
        setHapticsState(prefs.hapticsEnabled);
        setHapticsEnabledState(prefs.hapticsEnabled);
      })
      .finally(() => {
        if (active) setIsReady(true);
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

  const colors: ThemeColors = useMemo(() => {
    const base =
      mode === 'amoled'
        ? amoledColors
        : resolved === 'dark'
          ? darkColors
          : lightColors;
    return applyAccentToTheme(base, accent, resolved === 'light');
  }, [mode, resolved, accent]);

  const fontScale = TEXT_SIZE_SCALES[textSize];

  useEffect(() => {
    if (!isReady) return;
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [isReady, colors.background]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    void persistThemeMode(next);
  }, []);

  const setAccent = useCallback((next: AccentId) => {
    setAccentState(next);
    void persistAccentColor(next);
  }, []);

  const setTextSize = useCallback((next: TextSize) => {
    setTextSizeState(next);
    void persistTextSize(next);
  }, []);

  const setHapticsEnabled = useCallback((next: boolean) => {
    setHapticsState(next);
    setHapticsEnabledState(next);
    void persistHapticsEnabled(next);
  }, []);

  const value = useMemo(
    () => ({
      isReady,
      mode,
      resolved,
      accent,
      textSize,
      fontScale,
      hapticsEnabled,
      colors,
      setMode,
      setAccent,
      setTextSize,
      setHapticsEnabled,
    }),
    [
      isReady,
      mode,
      resolved,
      accent,
      textSize,
      fontScale,
      hapticsEnabled,
      colors,
      setMode,
      setAccent,
      setTextSize,
      setHapticsEnabled,
    ]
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
