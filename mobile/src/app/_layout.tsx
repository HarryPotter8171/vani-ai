import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider, useAuth } from '../context/AuthContext';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function AppNavigator() {
  const { isHydrating, token } = useAuth();
  const { colors, isReady: isThemeReady } = useTheme();
  const segments = useSegments();
  const [layoutReady, setLayoutReady] = useState(false);
  const splashHiddenRef = useRef(false);

  const appReady = !isHydrating && isThemeReady;

  const handleRootLayout = useCallback(() => {
    setLayoutReady(true);
  }, []);

  useEffect(() => {
    if (!appReady || !layoutReady || splashHiddenRef.current) return;
    // Wait a painted frame after Stack mounts so the user sees the real UI immediately on splash hide.
    const raf = requestAnimationFrame(() => {
      if (splashHiddenRef.current) return;
      splashHiddenRef.current = true;
      void SplashScreen.hideAsync().catch(() => {});
    });
    return () => cancelAnimationFrame(raf);
  }, [appReady, layoutReady]);

  useEffect(() => {
    if (!appReady) return;
    const onLogin = segments[0] === 'login';
    if (!token && !onLogin) {
      router.replace('/login');
    } else if (token && onLogin) {
      router.replace('/');
    }
  }, [appReady, token, segments]);

  return (
    <View
      style={[styles.root, { backgroundColor: colors.background }]}
      onLayout={handleRootLayout}
    >
      {appReady ? (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
          <Stack.Screen name="index" options={{ animation: 'fade' }} />
          <Stack.Screen name="research" />
          <Stack.Screen name="library" />
          <Stack.Screen name="memory" />
          <Stack.Screen name="personalization" />
          <Stack.Screen name="settings" />
        </Stack>
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <AppNavigator />
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0E0F14' },
});
