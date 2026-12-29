import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SECURE_STORE_KEYS, STORAGE_KEYS } from './constants';
import type { AuthUser, ChatSummary } from '../types/api';
import type { ThemeMode } from '../theme/colors';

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

export async function clearSessionStorage(): Promise<void> {
  await Promise.all([
    clearAuthToken(),
    clearCachedUser(),
    AsyncStorage.removeItem(STORAGE_KEYS.CHAT_LIST_CACHE),
  ]);
}
