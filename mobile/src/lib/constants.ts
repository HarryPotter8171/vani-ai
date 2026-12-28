export const SECURE_STORE_KEYS = {
  AUTH_TOKEN: 'vani_auth_token',
} as const;

export const STORAGE_KEYS = {
  AUTH_USER: 'vani_auth_user',
  THEME_MODE: 'vani_theme_mode',
  CHAT_LIST_CACHE: 'vani_chat_list_cache',
  SELECTED_MODEL: 'vani_selected_model',
  API_BASE_URL_OVERRIDE: 'vani_api_base_url_override',
} as const;

export const DEFAULT_API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, '') ||
  'http://10.0.2.2:5001/api';

export const DEV_API_PRESETS = [
  { label: 'Android Emulator', url: 'http://10.0.2.2:5001/api' },
  { label: 'Localhost (ADB reverse)', url: 'http://127.0.0.1:5001/api' },
] as const;

export const STARTER_PROMPTS = [
  {
    icon: 'bulb-outline' as const,
    title: 'Explain a concept',
    subtitle: 'How do transformers work?',
    prompt: 'Explain how transformer attention works in simple terms with an analogy.',
  },
  {
    icon: 'code-slash-outline' as const,
    title: 'Write clean code',
    subtitle: 'Debounce hook in TypeScript',
    prompt: 'Write a clean, reusable TypeScript useDebounce hook and explain each line.',
  },
  {
    icon: 'sparkles-outline' as const,
    title: 'Draft a message',
    subtitle: 'Crisp project status update',
    prompt: 'Help me draft a concise, executive-friendly weekly project status update.',
  },
  {
    icon: 'map-outline' as const,
    title: 'Plan my day',
    subtitle: 'Focus blocks & priorities',
    prompt: 'Help me structure a productive 8-hour workday with deep-focus blocks and breaks.',
  },
] as const;

export function normalizeApiBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_API_BASE_URL;
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}
