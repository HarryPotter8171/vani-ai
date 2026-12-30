import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ApiError,
  fetchMe,
  loginMobileDev,
  loginWithGoogleMobile,
  logoutBackend,
} from '../lib/apiClient';
import { DEFAULT_API_BASE_URL, normalizeApiBaseUrl } from '../lib/constants';
import { signInWithNativeGoogle, signOutNativeGoogle } from '../lib/googleSignIn';
import {
  clearSessionStorage,
  getApiBaseUrlOverride,
  getAuthToken,
  getCachedUser,
  setApiBaseUrlOverride,
  setAuthToken,
  setCachedUser,
} from '../lib/storage';
import type { AuthUser } from '../types/api';

interface AuthContextValue {
  isHydrating: boolean;
  token: string | null;
  user: AuthUser | null;
  apiBaseUrl: string;
  setApiBaseUrl: (url: string) => Promise<void>;
  resetApiBaseUrl: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInDev: (email?: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
  handleUnauthorized: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isHydrating, setIsHydrating] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [apiBaseUrl, setApiBaseUrlState] = useState(DEFAULT_API_BASE_URL);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      const [overrideUrl, storedToken, cachedUser] = await Promise.all([
        __DEV__ ? getApiBaseUrlOverride() : Promise.resolve(null),
        getAuthToken(),
        getCachedUser(),
      ]);

      const resolvedUrl = overrideUrl ? normalizeApiBaseUrl(overrideUrl) : DEFAULT_API_BASE_URL;
      if (active) setApiBaseUrlState(resolvedUrl);

      if (!storedToken) {
        if (active) setIsHydrating(false);
        return;
      }

      if (active) {
        setToken(storedToken);
        if (cachedUser) setUser(cachedUser);
      }

      try {
        const res = await fetchMe(resolvedUrl, storedToken);
        if (active) {
          const mergedUser: AuthUser = {
            ...cachedUser,
            ...res.user,
            avatar: res.user.avatar || cachedUser?.avatar || '',
          };
          setUser(mergedUser);
          await setCachedUser(mergedUser);
        }
      } catch (err) {
        // Clear session only when the server explicitly rejects the token.
        if (err instanceof ApiError && err.status === 401) {
          await clearSessionStorage();
          if (active) {
            setToken(null);
            setUser(null);
          }
        }
      } finally {
        if (active) setIsHydrating(false);
      }
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  const setApiBaseUrl = useCallback(async (url: string) => {
    const normalized = normalizeApiBaseUrl(url);
    setApiBaseUrlState(normalized);
    await setApiBaseUrlOverride(normalized);
  }, []);

  const resetApiBaseUrl = useCallback(async () => {
    setApiBaseUrlState(DEFAULT_API_BASE_URL);
    await setApiBaseUrlOverride(null);
  }, []);

  const persistAuth = useCallback(async (nextToken: string, nextUser: AuthUser) => {
    await Promise.all([setAuthToken(nextToken), setCachedUser(nextUser)]);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const { idToken } = await signInWithNativeGoogle();
    const res = await loginWithGoogleMobile(apiBaseUrl, idToken);
    await persistAuth(res.token, res.user);
  }, [apiBaseUrl, persistAuth]);

  const signInDev = useCallback(
    async (email?: string, name?: string) => {
      const res = await loginMobileDev(apiBaseUrl, { email, name });
      await persistAuth(res.token, res.user);
    },
    [apiBaseUrl, persistAuth]
  );

  const handleUnauthorized = useCallback(async () => {
    await clearSessionStorage();
    setToken(null);
    setUser(null);
  }, []);

  const signOut = useCallback(async () => {
    const currentToken = token;
    try {
      await logoutBackend(apiBaseUrl, currentToken);
    } catch {
      /* always finish local sign-out even offline */
    }
    await Promise.all([signOutNativeGoogle(), clearSessionStorage()]);
    setToken(null);
    setUser(null);
  }, [apiBaseUrl, token]);

  const value = useMemo(
    () => ({
      isHydrating,
      token,
      user,
      apiBaseUrl,
      setApiBaseUrl,
      resetApiBaseUrl,
      signInWithGoogle,
      signInDev,
      signOut,
      handleUnauthorized,
    }),
    [
      isHydrating,
      token,
      user,
      apiBaseUrl,
      setApiBaseUrl,
      resetApiBaseUrl,
      signInWithGoogle,
      signInDev,
      signOut,
      handleUnauthorized,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
