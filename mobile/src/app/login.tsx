import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeProvider';
import { DEV_API_PRESETS } from '../lib/constants';
import { radius, spacing } from '../theme/colors';

export default function LoginScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { apiBaseUrl, setApiBaseUrl, signInWithGoogle, signInDev } = useAuth();
  const insets = useSafeAreaInsets();

  const [busy, setBusy] = useState<'google' | 'dev' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDevConfig, setShowDevConfig] = useState(false);
  const [draftUrl, setDraftUrl] = useState(apiBaseUrl);

  const handleGoogle = async () => {
    if (busy) return;
    setError(null);
    setBusy('google');
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (msg !== 'SIGN_IN_CANCELLED') {
        setError(msg);
      }
    } finally {
      setBusy(null);
    }
  };

  const handleDevLogin = async () => {
    if (busy) return;
    setError(null);
    setBusy('dev');
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await signInDev();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dev sign-in failed.');
    } finally {
      setBusy(null);
    }
  };

  const applyUrl = async (url: string) => {
    await setApiBaseUrl(url);
    setDraftUrl(url);
    showToast('API URL updated', 'success');
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + spacing.xxl * 1.5,
            paddingBottom: Math.max(insets.bottom, spacing.xl),
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <View style={[styles.emblemOuter, { backgroundColor: colors.accentSoft }]}>
            <View style={[styles.emblemInner, { backgroundColor: colors.accent }]}>
              <Ionicons name="sparkles" size={34} color="#FFFFFF" />
            </View>
          </View>
          <Text style={[styles.title, { color: colors.text }]}>VANI AI</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Fast, thoughtful intelligence built natively for Android.
          </Text>
        </View>

        <View style={styles.actions}>
          {error ? (
            <View
              style={[
                styles.errorCard,
                { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
              ]}
            >
              <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
              <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => {
              void handleGoogle();
            }}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: colors.text, opacity: busy === 'dev' ? 0.6 : 1 },
              pressed && { opacity: 0.88 },
            ]}
          >
            {busy === 'google' ? (
              <ActivityIndicator color={colors.background} />
            ) : (
              <>
                <Ionicons name="logo-google" size={20} color={colors.background} />
                <Text style={[styles.primaryBtnText, { color: colors.background }]}>
                  Continue with Google
                </Text>
              </>
            )}
          </Pressable>

          {__DEV__ ? (
            <>
              <Pressable
                onPress={() => {
                  void handleDevLogin();
                }}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel="Dev Sign-In (Local Backend)"
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: busy === 'google' ? 0.6 : 1,
                  },
                  pressed && { opacity: 0.82 },
                ]}
              >
                {busy === 'dev' ? (
                  <ActivityIndicator color={colors.accent} />
                ) : (
                  <>
                    <Ionicons name="terminal-outline" size={19} color={colors.accent} />
                    <Text style={[styles.secondaryBtnText, { color: colors.text }]}>
                      Dev Sign-In (Local Backend)
                    </Text>
                  </>
                )}
              </Pressable>

              <Pressable
                onPress={() => setShowDevConfig((prev) => !prev)}
                style={styles.urlToggle}
              >
                <Ionicons name="server-outline" size={14} color={colors.textMuted} />
                <Text style={[styles.urlToggleText, { color: colors.textMuted }]} numberOfLines={1}>
                  {apiBaseUrl}
                </Text>
                <Ionicons
                  name={showDevConfig ? 'chevron-up' : 'chevron-down'}
                  size={14}
                  color={colors.textMuted}
                />
              </Pressable>

              {showDevConfig ? (
                <View
                  style={[
                    styles.devCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.devLabel, { color: colors.textSecondary }]}>
                    Local Backend API URL (__DEV__)
                  </Text>
                  <View style={styles.presets}>
                    {DEV_API_PRESETS.map((preset) => (
                      <Pressable
                        key={preset.url}
                        onPress={() => {
                          void applyUrl(preset.url);
                        }}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor:
                              apiBaseUrl === preset.url
                                ? colors.accentSoft
                                : colors.surfaceVariant,
                            borderColor:
                              apiBaseUrl === preset.url
                                ? colors.accent
                                : 'transparent',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetText,
                            {
                              color:
                                apiBaseUrl === preset.url
                                  ? colors.accent
                                  : colors.textSecondary,
                            },
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.customRow}>
                    <TextInput
                      value={draftUrl}
                      onChangeText={setDraftUrl}
                      placeholder="http://192.168.x.x:5001/api"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[
                        styles.urlInput,
                        {
                          color: colors.text,
                          backgroundColor: colors.background,
                          borderColor: colors.border,
                        },
                      ]}
                    />
                    <Pressable
                      onPress={() => {
                        void applyUrl(draftUrl);
                      }}
                      style={[styles.applyBtn, { backgroundColor: colors.accent }]}
                    >
                      <Text style={styles.applyBtnText}>Save</Text>
                    </Pressable>
                  </View>
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
  },
  hero: {
    alignItems: 'center',
    marginTop: spacing.xxl,
    gap: spacing.md,
  },
  emblemOuter: {
    width: 100,
    height: 100,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emblemInner: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    maxWidth: 290,
  },
  actions: {
    gap: spacing.md,
    marginTop: spacing.xxl,
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
  },
  primaryBtn: {
    minHeight: 54,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm + 2,
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 52,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm + 2,
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  urlToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: spacing.md,
  },
  urlToggleText: {
    fontSize: 12,
    maxWidth: '80%',
  },
  devCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  devLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  presets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  presetChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  presetText: {
    fontSize: 12,
    fontWeight: '600',
  },
  customRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  urlInput: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 13,
  },
  applyBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
});
