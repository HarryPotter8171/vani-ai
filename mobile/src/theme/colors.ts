export type ThemeMode = 'system' | 'amoled' | 'dark' | 'light';

export type AccentId = 'violet' | 'blue' | 'emerald' | 'amber' | 'rose';

export type TextSize = 'small' | 'default' | 'large';

export interface AccentPreset {
  id: AccentId;
  label: string;
  dark: string;
  darkSoft: string;
  light: string;
  lightSoft: string;
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  {
    id: 'violet',
    label: 'VANI Violet',
    dark: '#8172FF',
    darkSoft: 'rgba(129, 114, 255, 0.16)',
    light: '#5B4AF2',
    lightSoft: 'rgba(91, 74, 242, 0.11)',
  },
  {
    id: 'blue',
    label: 'Gemini Blue',
    dark: '#5B9BFF',
    darkSoft: 'rgba(91, 155, 255, 0.16)',
    light: '#2563EB',
    lightSoft: 'rgba(37, 99, 235, 0.10)',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    dark: '#2DD4A0',
    darkSoft: 'rgba(45, 212, 160, 0.16)',
    light: '#059669',
    lightSoft: 'rgba(5, 150, 105, 0.10)',
  },
  {
    id: 'amber',
    label: 'Amber',
    dark: '#F5B041',
    darkSoft: 'rgba(245, 176, 65, 0.16)',
    light: '#D97706',
    lightSoft: 'rgba(217, 119, 6, 0.10)',
  },
  {
    id: 'rose',
    label: 'Rose',
    dark: '#FB7185',
    darkSoft: 'rgba(251, 113, 133, 0.16)',
    light: '#E11D48',
    lightSoft: 'rgba(225, 29, 72, 0.10)',
  },
] as const;

export const TEXT_SIZE_SCALES: Record<TextSize, number> = {
  small: 0.9,
  default: 1.0,
  large: 1.14,
};

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceVariant: string;
  card: string;
  userBubble: string;
  userBubbleBorder: string;
  userBubbleText: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderSubtle: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  codeBg: string;
  codeHeaderBg: string;
  codeText: string;
  codeKeyword: string;
  codeString: string;
  codeComment: string;
  codeNumber: string;
  tableHeaderBg: string;
  tableStripeBg: string;
  danger: string;
  dangerSoft: string;
  success: string;
  warning: string;
  scrim: string;
  statusBarStyle: 'light' | 'dark';
}

/** Pure AMOLED Black — true #000000 OLED canvas with crisp hairline surfaces. */
export const amoledColors: ThemeColors = {
  background: '#000000',
  surface: '#121216',
  surfaceElevated: '#1C1C22',
  surfaceVariant: '#24242C',
  card: '#1C1C22',
  userBubble: '#1C1C22',
  userBubbleBorder: 'rgba(255,255,255,0.08)',
  userBubbleText: '#F5F6FA',
  text: '#F5F6FA',
  textSecondary: '#B6BBC8',
  textMuted: '#7E8494',
  border: 'rgba(255,255,255,0.12)',
  borderSubtle: 'rgba(255,255,255,0.08)',
  accent: '#8B7BFF',
  accentSoft: 'rgba(139, 123, 255, 0.16)',
  accentText: '#FFFFFF',
  codeBg: '#0B0B0F',
  codeHeaderBg: '#16161C',
  codeText: '#E6E9F2',
  codeKeyword: '#C4A7FF',
  codeString: '#7EE2B8',
  codeComment: '#6F778A',
  codeNumber: '#F6B67D',
  tableHeaderBg: '#18181E',
  tableStripeBg: 'rgba(255,255,255,0.03)',
  danger: '#FF6B6B',
  dangerSoft: 'rgba(255, 107, 107, 0.14)',
  success: '#3DDC97',
  warning: '#F5B041',
  scrim: 'rgba(0, 0, 0, 0.72)',
  statusBarStyle: 'light',
};

/** Gemini Dark — flagship deep charcoal-indigo canvas (default). */
export const darkColors: ThemeColors = {
  background: '#0E0F14',
  surface: '#171821',
  surfaceElevated: '#1F212D',
  surfaceVariant: '#282B3A',
  card: '#1B1D28',
  userBubble: '#242736',
  userBubbleBorder: 'rgba(255,255,255,0.07)',
  userBubbleText: '#F4F6FB',
  text: '#F2F4F9',
  textSecondary: '#B3BAC9',
  textMuted: '#7C8499',
  border: 'rgba(255,255,255,0.11)',
  borderSubtle: 'rgba(255,255,255,0.07)',
  accent: '#8172FF',
  accentSoft: 'rgba(129, 114, 255, 0.16)',
  accentText: '#FFFFFF',
  codeBg: '#12131B',
  codeHeaderBg: '#1B1D29',
  codeText: '#E5E9F3',
  codeKeyword: '#C4A7FF',
  codeString: '#7EE2B8',
  codeComment: '#707990',
  codeNumber: '#F6B67D',
  tableHeaderBg: '#1A1C27',
  tableStripeBg: 'rgba(255,255,255,0.03)',
  danger: '#FF6B6B',
  dangerSoft: 'rgba(255, 107, 107, 0.14)',
  success: '#3DDC97',
  warning: '#F5B041',
  scrim: 'rgba(4, 5, 10, 0.65)',
  statusBarStyle: 'light',
};

export const lightColors: ThemeColors = {
  background: '#FFFFFF',
  surface: '#F6F7FA',
  surfaceElevated: '#FFFFFF',
  surfaceVariant: '#EBEEF5',
  card: '#F7F8FC',
  userBubble: '#EEF0FF',
  userBubbleBorder: 'rgba(91, 74, 242, 0.14)',
  userBubbleText: '#191C26',
  text: '#141720',
  textSecondary: '#4B5366',
  textMuted: '#778096',
  border: 'rgba(20, 23, 32, 0.11)',
  borderSubtle: 'rgba(20, 23, 32, 0.06)',
  accent: '#5B4AF2',
  accentSoft: 'rgba(91, 74, 242, 0.1)',
  accentText: '#FFFFFF',
  codeBg: '#F4F6FB',
  codeHeaderBg: '#E8ECF4',
  codeText: '#1C2333',
  codeKeyword: '#6D28D9',
  codeString: '#047857',
  codeComment: '#6B7280',
  codeNumber: '#B45309',
  tableHeaderBg: '#ECEFF6',
  tableStripeBg: 'rgba(20, 23, 32, 0.025)',
  danger: '#D9383A',
  dangerSoft: 'rgba(217, 56, 58, 0.1)',
  success: '#0E9F6E',
  warning: '#C27803',
  scrim: 'rgba(15, 18, 26, 0.42)',
  statusBarStyle: 'dark',
};

export function applyAccentToTheme(
  base: ThemeColors,
  accentId: AccentId,
  isLight: boolean
): ThemeColors {
  const preset =
    ACCENT_PRESETS.find((p) => p.id === accentId) ?? ACCENT_PRESETS[0];
  return {
    ...base,
    accent: isLight ? preset.light : preset.dark,
    accentSoft: isLight ? preset.lightSoft : preset.darkSoft,
  };
}

/** 8pt-aligned spacing scale (preserves legacy keys for all screens). */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, letterSpacing: -0.4 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const, letterSpacing: -0.2 },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '700' as const },
  body: { fontSize: 15.5, lineHeight: 24, fontWeight: '400' as const },
  bodyCompact: { fontSize: 14.5, lineHeight: 21, fontWeight: '400' as const },
  label: { fontSize: 13.5, lineHeight: 18, fontWeight: '600' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const, letterSpacing: 0.4 },
} as const;
