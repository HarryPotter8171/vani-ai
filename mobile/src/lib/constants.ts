export const SECURE_STORE_KEYS = {
  AUTH_TOKEN: 'vani_auth_token',
} as const;

export const STORAGE_KEYS = {
  AUTH_USER: 'vani_auth_user',
  THEME_MODE: 'vani_theme_mode',
  ACCENT_COLOR: 'vani_accent_color',
  TEXT_SIZE: 'vani_text_size',
  HAPTICS_ENABLED: 'vani_haptics_enabled',
  AUTO_SCROLL_ENABLED: 'vani_auto_scroll_enabled',
  SEND_ON_ENTER: 'vani_send_on_enter',
  MESSAGE_DENSITY: 'vani_message_density',
  SHOW_MODEL_BADGES: 'vani_show_model_badges',
  WEB_SEARCH_DEFAULT: 'vani_web_search_default',
  RESPONSE_LANGUAGE: 'vani_response_language',
  TTS_VOICE_ID: 'vani_tts_voice_id',
  TTS_SPEED: 'vani_tts_speed',
  AUTO_READ_REPLIES: 'vani_auto_read_replies',
  VOICE_LANGUAGE: 'vani_voice_language',
  CUSTOM_INSTRUCTIONS: 'vani_custom_instructions',
  MEMORY_ENABLED_CACHE: 'vani_memory_enabled_cache',
  CHAT_LIST_CACHE: 'vani_chat_list_cache',
  MODELS_CACHE: 'vani_models_cache',
  SELECTED_MODEL: 'vani_selected_model',
  AI_MODE: 'vani_ai_mode',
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
    id: 'explain',
    icon: 'bulb-outline' as const,
    color: '#F5B041',
    title: 'Explain simply',
    subtitle: 'Clear intuition & analogy',
    prompt: 'Explain quantum computing in simple terms with one everyday analogy.',
  },
  {
    id: 'write',
    icon: 'create-outline' as const,
    color: '#8B7BFF',
    title: 'Write & refine',
    subtitle: 'Draft an email, doc, or post',
    prompt: 'Help me write a crisp, confident message asking for a project update.',
  },
  {
    id: 'code',
    icon: 'code-slash-outline' as const,
    color: '#5B8DEF',
    title: 'Debug code',
    subtitle: 'Trace bugs & refactor cleanly',
    prompt: 'Walk me through debugging a React hydration mismatch step by step.',
  },
  {
    id: 'research',
    icon: 'globe-outline' as const,
    color: '#10A37F',
    title: 'Deep research',
    subtitle: 'Multi-source cited report',
    action: 'research' as const,
    prompt: '',
  },
] as const;

export function normalizeApiBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_API_BASE_URL;
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`;
}
