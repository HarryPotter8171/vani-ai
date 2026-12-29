import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeProvider';
import { DEV_API_PRESETS } from '../lib/constants';
import { radius, spacing, type ThemeMode } from '../theme/colors';

const THEME_OPTIONS: Array<{
  mode: ThemeMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { mode: 'system', label: 'System', icon: 'phone-portrait-outline' },
  { mode: 'dark', label: 'Dark', icon: 'moon-outline' },
  { mode: 'amoled', label: 'AMOLED', icon: 'contrast-outline' },
  { mode: 'light', label: 'Light', icon: 'sunny-outline' },
];

export default function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();
  const { showToast } = useToast();
  const { user, apiBaseUrl, setApiBaseUrl, resetApiBaseUrl, signOut } = useAuth();
  const insets = useSafeAreaInsets();

  const [draftUrl, setDraftUrl] = useState(apiBaseUrl);
  const [signingOut, setSigningOut] = useState(false);

  const initials = (user?.name || user?.email || 'V')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const confirmSignOut = () => {
    Alert.alert('Sign out', 'Are you sure you want to sign out of VANI AI?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setSigningOut(true);
            try {
              await signOut();
            } finally {
              setSigningOut(false);
            }
          })();
        },
      },
    ]);
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + spacing.xs,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to chat"
          style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Settings</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) },
        ]}
      >
        {/* Profile Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.profileRow}>
            <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                {user?.name || 'VANI User'}
              </Text>
              <Text style={[styles.email, { color: colors.textSecondary }]} numberOfLines={1}>
                {user?.email || ''}
              </Text>
              {user?.provider ? (
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  Signed in via {user.provider === 'google' ? 'Google' : 'Dev Login'}
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        {/* Appearance */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          Appearance
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.themeGrid}>
            {THEME_OPTIONS.map((opt) => {
              const selected = mode === opt.mode;
              return (
                <Pressable
                  key={opt.mode}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setMode(opt.mode);
                  }}
                  style={[
                    styles.themeOption,
                    {
                      backgroundColor: selected ? colors.accentSoft : colors.background,
                      borderColor: selected ? colors.accent : colors.borderSubtle,
                    },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={20}
                    color={selected ? colors.accent : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.themeLabel,
                      { color: selected ? colors.accent : colors.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* API Server */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          Connection
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border, gap: spacing.sm },
          ]}
        >
          <Text style={[styles.fieldTitle, { color: colors.text }]}>API Base URL</Text>
          {__DEV__ ? (
            <>
              <View style={styles.presets}>
                {DEV_API_PRESETS.map((preset) => (
                  <Pressable
                    key={preset.url}
                    onPress={() => {
                      void setApiBaseUrl(preset.url);
                      setDraftUrl(preset.url);
                      showToast('API URL updated', 'success');
                    }}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor:
                          apiBaseUrl === preset.url
                            ? colors.accentSoft
                            : colors.surfaceVariant,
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
              <TextInput
                value={draftUrl}
                onChangeText={setDraftUrl}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="https://api.example.com/api"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    color: colors.text,
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                  },
                ]}
              />
              <View style={styles.urlActions}>
                <Pressable
                  onPress={() => {
                    void resetApiBaseUrl();
                    showToast('Reset to default URL');
                  }}
                  style={styles.textBtn}
                >
                  <Text style={[styles.textBtnLabel, { color: colors.textSecondary }]}>
                    Reset
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    void setApiBaseUrl(draftUrl);
                    showToast('API URL saved', 'success');
                  }}
                  style={[styles.saveBtn, { backgroundColor: colors.accent }]}
                >
                  <Text style={styles.saveBtnText}>Save URL</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Text style={[styles.urlReadonly, { color: colors.textSecondary }]} selectable>
              {apiBaseUrl}
            </Text>
          )}
        </View>

        {/* Account */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Account</Text>
        <Pressable
          onPress={confirmSignOut}
          disabled={signingOut}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          style={({ pressed }) => [
            styles.signOutBtn,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.danger} />
          <Text style={[styles.signOutText, { color: colors.danger }]}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </Text>
        </Pressable>

        <Text style={[styles.footerText, { color: colors.textMuted }]}>
          VANI AI Mobile · Phase 1 (v1.0.0)
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  content: {
    padding: spacing.lg,
    gap: spacing.sm + 2,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: spacing.md,
    marginLeft: spacing.xs,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
  },
  email: {
    fontSize: 14,
    marginTop: 2,
  },
  meta: {
    fontSize: 12,
    marginTop: 4,
  },
  themeGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  themeOption: {
    flex: 1,
    minHeight: 74,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  themeLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  fieldTitle: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  presets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  presetChip: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  presetText: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 13.5,
  },
  urlActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
  },
  textBtn: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  textBtnLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  saveBtn: {
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  urlReadonly: {
    fontSize: 13.5,
  },
  signOutBtn: {
    minHeight: 52,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  signOutText: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  footerText: {
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});
