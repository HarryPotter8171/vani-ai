import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SECURE_STORE_KEYS, STORAGE_KEYS } from './constants';
import type { AuthUser, ChatSummary, CustomInstructions, ModelInfo, ProviderInfo } from '../types/api';
import type { AiModeId } from './modes';
import { isAiModeId } from './modes';
import type { AccentId, TextSize, ThemeMode } from '../theme/colors';
import type { SpeechSpeed, VoiceInputLanguage } from './settingsHelpers';

// --- Secure token storage (never AsyncStorage for credentials) ---------------

export async function getAuthToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(SECURE_STORE_KEYS.AUTH_TOKEN);
  } catch {
    return null;
  }
}

export async function setAuthToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(SECURE_STORE_KEYS.AUTH_TOKEN, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearAuthToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SECURE_STORE_KEYS.AUTH_TOKEN);
  } catch {
    /* ignore */
  }
}

// --- Non-sensitive local cache & preferences ---------------------------------

export async function getCachedUser(): Promise<AuthUser | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.AUTH_USER);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export async function setCachedUser(user: AuthUser): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.AUTH_USER, JSON.stringify(user));
}

export async function clearCachedUser(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEYS.AUTH_USER);
}

export async function getThemeMode(): Promise<ThemeMode | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.THEME_MODE);
    if (raw === 'amoled' || raw === 'dark' || raw === 'light' || raw === 'system') {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export async function setThemeMode(mode: ThemeMode): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.THEME_MODE, mode);
}

export async function getAccentColor(): Promise<AccentId | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.ACCENT_COLOR);
    if (
      raw === 'violet' ||
      raw === 'blue' ||
      raw === 'emerald' ||
      raw === 'amber' ||
      raw === 'rose'
    ) {
      return raw;
    }
    return null;
  } catch {
    return null;
  }
}

export async function setAccentColor(accent: AccentId): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.ACCENT_COLOR, accent);
}

export async function getTextSize(): Promise<TextSize | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.TEXT_SIZE);
    if (raw === 'small' || raw === 'default' || raw === 'large') return raw;
    return null;
  } catch {
    return null;
  }
}

export async function setTextSize(size: TextSize): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.TEXT_SIZE, size);
}

async function getBooleanPref(key: string, defaultValue: boolean): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return defaultValue;
  } catch {
    return defaultValue;
  }
}

async function setBooleanPref(key: string, value: boolean): Promise<void> {
  await AsyncStorage.setItem(key, value ? 'true' : 'false');
}

export const getHapticsEnabled = () => getBooleanPref(STORAGE_KEYS.HAPTICS_ENABLED, true);
export const setHapticsEnabled = (v: boolean) => setBooleanPref(STORAGE_KEYS.HAPTICS_ENABLED, v);

export const getAutoScrollEnabled = () => getBooleanPref(STORAGE_KEYS.AUTO_SCROLL_ENABLED, true);
export const setAutoScrollEnabled = (v: boolean) =>
  setBooleanPref(STORAGE_KEYS.AUTO_SCROLL_ENABLED, v);

export const getSendOnEnter = () => getBooleanPref(STORAGE_KEYS.SEND_ON_ENTER, false);
export const setSendOnEnter = (v: boolean) => setBooleanPref(STORAGE_KEYS.SEND_ON_ENTER, v);

export type MessageDensity = 'comfortable' | 'compact';

export async function getMessageDensity(): Promise<MessageDensity> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.MESSAGE_DENSITY);
    return raw === 'compact' ? 'compact' : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

export async function setMessageDensity(density: MessageDensity): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.MESSAGE_DENSITY, density);
}

export const getShowModelBadges = () => getBooleanPref(STORAGE_KEYS.SHOW_MODEL_BADGES, false);
export const setShowModelBadges = (v: boolean) =>
  setBooleanPref(STORAGE_KEYS.SHOW_MODEL_BADGES, v);

export const getWebSearchDefault = () => getBooleanPref(STORAGE_KEYS.WEB_SEARCH_DEFAULT, false);
export const setWebSearchDefault = (v: boolean) =>
  setBooleanPref(STORAGE_KEYS.WEB_SEARCH_DEFAULT, v);

export async function getResponseLanguage(): Promise<VoiceInputLanguage> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.RESPONSE_LANGUAGE);
    if (raw === 'auto' || raw === 'hinglish' || raw === 'hi' || raw === 'en') return raw;
    return 'auto';
  } catch {
    return 'auto';
  }
}

export async function setResponseLanguage(lang: VoiceInputLanguage): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.RESPONSE_LANGUAGE, lang);
}

export const getAutoReadReplies = () => getBooleanPref(STORAGE_KEYS.AUTO_READ_REPLIES, false);
export const setAutoReadReplies = (v: boolean) =>
  setBooleanPref(STORAGE_KEYS.AUTO_READ_REPLIES, v);

export async function getTtsVoiceId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(STORAGE_KEYS.TTS_VOICE_ID);
  } catch {
    return null;
  }
}

export async function setTtsVoiceId(voiceId: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.TTS_VOICE_ID, voiceId);
}

export async function getTtsSpeed(): Promise<SpeechSpeed> {
  try {
    const raw = Number(await AsyncStorage.getItem(STORAGE_KEYS.TTS_SPEED));
    if (raw === 0.85 || raw === 1 || raw === 1.15 || raw === 1.25) return raw;
    return 1;
  } catch {
    return 1;
  }
}

export async function setTtsSpeed(speed: SpeechSpeed): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.TTS_SPEED, String(speed));
}

export async function getVoiceLanguage(): Promise<VoiceInputLanguage> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.VOICE_LANGUAGE);
    if (raw === 'auto' || raw === 'hinglish' || raw === 'hi' || raw === 'en') return raw;
    return 'auto';
  } catch {
    return 'auto';
  }
}

export async function setVoiceLanguage(lang: VoiceInputLanguage): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.VOICE_LANGUAGE, lang);
}

export async function getCachedCustomInstructions(): Promise<CustomInstructions> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CUSTOM_INSTRUCTIONS);
    if (!raw) return { enabled: false, aboutUser: '', responseStyle: '' };
    const parsed = JSON.parse(raw) as Partial<CustomInstructions>;
    return {
      enabled: parsed.enabled === true,
      aboutUser: typeof parsed.aboutUser === 'string' ? parsed.aboutUser : '',
      responseStyle: typeof parsed.responseStyle === 'string' ? parsed.responseStyle : '',
    };
  } catch {
    return { enabled: false, aboutUser: '', responseStyle: '' };
  }
}

export async function setCachedCustomInstructions(
  ci: CustomInstructions
): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.CUSTOM_INSTRUCTIONS, JSON.stringify(ci));
}

export const getCachedMemoryEnabled = () =>
  getBooleanPref(STORAGE_KEYS.MEMORY_ENABLED_CACHE, true);
export const setCachedMemoryEnabled = (v: boolean) =>
  setBooleanPref(STORAGE_KEYS.MEMORY_ENABLED_CACHE, v);

export async function getCachedChatList(): Promise<ChatSummary[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CHAT_LIST_CACHE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as ChatSummary[]) : [];
  } catch {
    return [];
  }
}

export async function setCachedChatList(chats: ChatSummary[]): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.CHAT_LIST_CACHE, JSON.stringify(chats));
  } catch {
    /* ignore cache write failure */
  }
}

export async function getSelectedModelKey(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(STORAGE_KEYS.SELECTED_MODEL);
  } catch {
    return null;
  }
}

export async function setSelectedModelKey(modelKey: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.SELECTED_MODEL, modelKey);
}

export async function getApiBaseUrlOverride(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(STORAGE_KEYS.API_BASE_URL_OVERRIDE);
  } catch {
    return null;
  }
}

export async function setApiBaseUrlOverride(url: string | null): Promise<void> {
  if (!url) {
    await AsyncStorage.removeItem(STORAGE_KEYS.API_BASE_URL_OVERRIDE);
    return;
  }
  await AsyncStorage.setItem(STORAGE_KEYS.API_BASE_URL_OVERRIDE, url);
}

// --- Batched startup reads (single AsyncStorage bridge call) -----------------

export interface InitialThemePrefs {
  mode: ThemeMode | null;
  accent: AccentId | null;
  textSize: TextSize | null;
  hapticsEnabled: boolean;
}

export async function getInitialThemePrefs(): Promise<InitialThemePrefs> {
  try {
    const entries = await AsyncStorage.multiGet([
      STORAGE_KEYS.THEME_MODE,
      STORAGE_KEYS.ACCENT_COLOR,
      STORAGE_KEYS.TEXT_SIZE,
      STORAGE_KEYS.HAPTICS_ENABLED,
    ]);
    const map = new Map<string, string | null>(entries);
    const rawMode = map.get(STORAGE_KEYS.THEME_MODE);
    const mode: ThemeMode | null =
      rawMode === 'amoled' || rawMode === 'dark' || rawMode === 'light' || rawMode === 'system'
        ? rawMode
        : null;
    const rawAccent = map.get(STORAGE_KEYS.ACCENT_COLOR);
    const accent: AccentId | null =
      rawAccent === 'violet' ||
      rawAccent === 'blue' ||
      rawAccent === 'emerald' ||
      rawAccent === 'amber' ||
      rawAccent === 'rose'
        ? rawAccent
        : null;
    const rawSize = map.get(STORAGE_KEYS.TEXT_SIZE);
    const textSize: TextSize | null =
      rawSize === 'small' || rawSize === 'default' || rawSize === 'large' ? rawSize : null;
    const rawHaptics = map.get(STORAGE_KEYS.HAPTICS_ENABLED);
    return {
      mode,
      accent,
      textSize,
      hapticsEnabled: rawHaptics === 'false' ? false : true,
    };
  } catch {
    return { mode: null, accent: null, textSize: null, hapticsEnabled: true };
  }
}

export interface InitialChatPrefs {
  autoScroll: boolean;
  sendOnEnter: boolean;
  autoRead: boolean;
  ttsVoiceId: string | null;
  ttsSpeed: SpeechSpeed;
  selectedModel: string | null;
  messageDensity: MessageDensity;
  webSearchDefault: boolean;
}

export async function getInitialChatPrefs(): Promise<InitialChatPrefs> {
  try {
    const entries = await AsyncStorage.multiGet([
      STORAGE_KEYS.AUTO_SCROLL_ENABLED,
      STORAGE_KEYS.SEND_ON_ENTER,
      STORAGE_KEYS.AUTO_READ_REPLIES,
      STORAGE_KEYS.TTS_VOICE_ID,
      STORAGE_KEYS.TTS_SPEED,
      STORAGE_KEYS.SELECTED_MODEL,
      STORAGE_KEYS.MESSAGE_DENSITY,
      STORAGE_KEYS.WEB_SEARCH_DEFAULT,
    ]);
    const map = new Map<string, string | null>(entries);
    const rawSpeed = Number(map.get(STORAGE_KEYS.TTS_SPEED));
    const ttsSpeed: SpeechSpeed =
      rawSpeed === 0.85 || rawSpeed === 1 || rawSpeed === 1.15 || rawSpeed === 1.25
        ? rawSpeed
        : 1;
    return {
      autoScroll: map.get(STORAGE_KEYS.AUTO_SCROLL_ENABLED) !== 'false',
      sendOnEnter: map.get(STORAGE_KEYS.SEND_ON_ENTER) === 'true',
      autoRead: map.get(STORAGE_KEYS.AUTO_READ_REPLIES) === 'true',
      ttsVoiceId: map.get(STORAGE_KEYS.TTS_VOICE_ID) ?? null,
      ttsSpeed,
      selectedModel: map.get(STORAGE_KEYS.SELECTED_MODEL) ?? null,
      messageDensity:
        map.get(STORAGE_KEYS.MESSAGE_DENSITY) === 'compact' ? 'compact' : 'comfortable',
      webSearchDefault: map.get(STORAGE_KEYS.WEB_SEARCH_DEFAULT) === 'true',
    };
  } catch {
    return {
      autoScroll: true,
      sendOnEnter: false,
      autoRead: false,
      ttsVoiceId: null,
      ttsSpeed: 1,
      selectedModel: null,
      messageDensity: 'comfortable',
      webSearchDefault: false,
    };
  }
}

export async function getAiMode(): Promise<AiModeId> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.AI_MODE);
    return isAiModeId(raw) ? raw : 'default';
  } catch {
    return 'default';
  }
}

export async function setAiMode(mode: AiModeId): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.AI_MODE, mode);
}

export async function getCachedModels(): Promise<{
  models: ModelInfo[];
  providers: ProviderInfo[];
} | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.MODELS_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { models?: ModelInfo[]; providers?: ProviderInfo[] };
    if (!Array.isArray(parsed.models) || parsed.models.length === 0) return null;
    return {
      models: parsed.models,
      providers: Array.isArray(parsed.providers) ? parsed.providers : [],
    };
  } catch {
    return null;
  }
}

export async function setCachedModels(data: {
  models: ModelInfo[];
  providers: ProviderInfo[];
}): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.MODELS_CACHE, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

/** Clear cached chats/metadata without signing the user out. */
export async function clearLocalMetadataCache(): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(STORAGE_KEYS.CHAT_LIST_CACHE),
    AsyncStorage.removeItem(STORAGE_KEYS.CUSTOM_INSTRUCTIONS),
    AsyncStorage.removeItem(STORAGE_KEYS.MEMORY_ENABLED_CACHE),
  ]);
}

export async function clearSessionStorage(): Promise<void> {
  await Promise.all([
    clearAuthToken(),
    clearCachedUser(),
    AsyncStorage.removeItem(STORAGE_KEYS.CHAT_LIST_CACHE),
  ]);
}
