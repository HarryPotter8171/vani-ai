export type ThemeMode = 'system' | 'dark' | 'light';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceVariant: string;
  userBubble: string;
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
  danger: string;
  dangerSoft: string;
  success: string;
  scrim: string;
  statusBarStyle: 'light' | 'dark';
}

export const darkColors: ThemeColors = {
  background: '#0D0E11',
  surface: '#16181D',
  surfaceElevated: '#1E2128',
  surfaceVariant: '#252932',
  userBubble: '#242936',
  userBubbleText: '#F5F7FA',
  text: '#F2F4F8',
  textSecondary: '#B3BAC8',
  textMuted: '#7C8598',
  border: '#2B303C',
  borderSubtle: '#1F232D',
  accent: '#7C6BFF',
  accentSoft: 'rgba(124, 107, 255, 0.16)',
  accentText: '#FFFFFF',
  codeBg: '#12141A',
  codeHeaderBg: '#1C1F27',
  codeText: '#E2E8F0',
  danger: '#FF6B6B',
  dangerSoft: 'rgba(255, 107, 107, 0.14)',
  success: '#3DDC97',
  scrim: 'rgba(0, 0, 0, 0.6)',
  statusBarStyle: 'light',
};

export const lightColors: ThemeColors = {
  background: '#FFFFFF',
  surface: '#F6F7F9',
  surfaceElevated: '#FFFFFF',
  surfaceVariant: '#ECEEF3',
  userBubble: '#EEF0FF',
  userBubbleText: '#1A1D26',
  text: '#14171F',
  textSecondary: '#4A5263',
  textMuted: '#788195',
  border: '#DDE1E9',
  borderSubtle: '#EAEDF2',
  accent: '#5B4AF2',
  accentSoft: 'rgba(91, 74, 242, 0.1)',
  accentText: '#FFFFFF',
  codeBg: '#F4F6FA',
  codeHeaderBg: '#E7EBF2',
  codeText: '#1D2433',
  danger: '#D9383A',
  dangerSoft: 'rgba(217, 56, 58, 0.1)',
  success: '#0E9F6E',
  scrim: 'rgba(15, 18, 26, 0.42)',
  statusBarStyle: 'dark',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;
