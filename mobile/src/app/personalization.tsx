import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeProvider';
import {
  ApiError,
  fetchUserSettings,
  updateUserSettings,
} from '../lib/apiClient';
import {
  getCachedCustomInstructions,
  setCachedCustomInstructions,
} from '../lib/storage';
import {
  hasStylePreset,
  STYLE_PRESETS,
  toggleStylePreset,
} from '../lib/settingsHelpers';
import { hapticLight, hapticSelection, hapticSuccess } from '../lib/haptics';
import { radius, spacing } from '../theme/colors';

export default function PersonalizationScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { token, apiBaseUrl, handleUnauthorized } = useAuth();
  const insets = useSafeAreaInsets();

  const [enabled, setEnabled] = useState(false);
  const [aboutUser, setAboutUser] = useState('');
  const [responseStyle, setResponseStyle] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const cached = await getCachedCustomInstructions();
      if (active) {
        setEnabled(cached.enabled);
        setAboutUser(cached.aboutUser);
        setResponseStyle(cached.responseStyle);
      }
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await fetchUserSettings(apiBaseUrl, token);
        if (active && res?.customInstructions) {
          setEnabled(Boolean(res.customInstructions.enabled));
          setAboutUser(res.customInstructions.aboutUser || '');
          setResponseStyle(res.customInstructions.responseStyle || '');
          void setCachedCustomInstructions(res.customInstructions);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleUnauthorized();
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [apiBaseUrl, token, handleUnauthorized]);

  const handleTogglePreset = (snippet: string) => {
    hapticSelection();
    setResponseStyle((prev) => toggleStylePreset(prev, snippet));
  };

  const handleSave = async () => {
    if (!token || saving) return;
    hapticLight();
    setSaving(true);
    const payload = {
      enabled,
      aboutUser: aboutUser.trim(),
      responseStyle: responseStyle.trim(),
    };
    try {
      await updateUserSettings(apiBaseUrl, token, {
        customInstructions: payload,
      });
      await setCachedCustomInstructions(payload);
      hapticSuccess();
      showToast('Custom instructions saved', 'success');
      router.back();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
        return;
      }
      // Save locally so edits aren't lost even if offline or backend pending deploy.
      await setCachedCustomInstructions(payload);
      showToast(
        err instanceof Error ? err.message : 'Saved locally; sync failed',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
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
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          Personalization
        </Text>
        <Pressable
          onPress={() => {
            void handleSave();
          }}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save instructions"
          style={({ pressed }) => [
            styles.savePill,
            { backgroundColor: colors.accent, opacity: saving ? 0.6 : 1 },
            pressed && { opacity: 0.85 },
          ]}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.savePillText}>Save</Text>
          )}
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.lg },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Master toggle */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.toggleRow}>
            <View style={[styles.toggleIcon, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="sparkles-outline" size={20} color={colors.accent} />
            </View>
            <View style={styles.toggleBody}>
              <Text style={[styles.toggleTitle, { color: colors.text }]}>
                Enable Custom Instructions
              </Text>
              <Text style={[styles.toggleDesc, { color: colors.textMuted }]}>
                Applied automatically to new and ongoing chats (skipped in Temporary Chat).
              </Text>
            </View>
            <Switch
              value={enabled}
              onValueChange={(v) => {
                hapticSelection();
                setEnabled(v);
              }}
              trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
              thumbColor={enabled ? colors.accent : colors.textMuted}
            />
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              Syncing preferences…
            </Text>
          </View>
        ) : null}

        {/* Field 1: About You */}
        <View style={styles.fieldGroup}>
          <View style={styles.fieldHeader}>
            <Text style={[styles.fieldTitle, { color: colors.text }]}>About You</Text>
            <Text style={[styles.counter, { color: colors.textMuted }]}>
              {aboutUser.length}/1500
            </Text>
          </View>
          <Text style={[styles.fieldPrompt, { color: colors.textSecondary }]}>
            What would you like VANI to know about you?
          </Text>
          <TextInput
            value={aboutUser}
            onChangeText={(t) => setAboutUser(t.slice(0, 1500))}
            multiline
            textAlignVertical="top"
            placeholder="e.g. I'm a software developer based in India building mobile & web apps."
            placeholderTextColor={colors.textMuted}
            style={[
              styles.textarea,
              {
                backgroundColor: colors.surface,
                borderColor: enabled ? colors.border : colors.borderSubtle,
                color: colors.text,
                opacity: enabled ? 1 : 0.72,
              },
            ]}
          />
        </View>

        {/* Field 2: Response Style */}
        <View style={styles.fieldGroup}>
          <View style={styles.fieldHeader}>
            <Text style={[styles.fieldTitle, { color: colors.text }]}>
              Response Style
            </Text>
            <Text style={[styles.counter, { color: colors.textMuted }]}>
              {responseStyle.length}/1500
            </Text>
          </View>
          <Text style={[styles.fieldPrompt, { color: colors.textSecondary }]}>
            How would you like VANI to respond?
          </Text>

          <View style={styles.presetsWrap}>
            {STYLE_PRESETS.map((preset) => {
              const active = hasStylePreset(responseStyle, preset.snippet);
              return (
                <Pressable
                  key={preset.id}
                  onPress={() => handleTogglePreset(preset.snippet)}
                  accessibilityRole="button"
                  accessibilityLabel={`Toggle ${preset.label} preset`}
                  style={({ pressed }) => [
                    styles.presetChip,
                    {
                      backgroundColor: active ? colors.accentSoft : colors.surface,
                      borderColor: active ? colors.accent : colors.borderSubtle,
                    },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'add-circle-outline'}
                    size={15}
                    color={active ? colors.accent : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.presetText,
                      { color: active ? colors.accent : colors.textSecondary },
                    ]}
                  >
                    {preset.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={responseStyle}
            onChangeText={(t) => setResponseStyle(t.slice(0, 1500))}
            multiline
            textAlignVertical="top"
            placeholder="e.g. Keep responses crisp, use bullet points, and show TypeScript examples."
            placeholderTextColor={colors.textMuted}
            style={[
              styles.textarea,
              styles.textareaTall,
              {
                backgroundColor: colors.surface,
                borderColor: enabled ? colors.border : colors.borderSubtle,
                color: colors.text,
                opacity: enabled ? 1 : 0.72,
              },
            ]}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
  iconBtn: {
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
  savePill: {
    minHeight: 36,
    minWidth: 66,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md + 2,
    marginRight: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePillText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md + 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  toggleIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBody: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  toggleDesc: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  loadingText: {
    fontSize: 13,
  },
  fieldGroup: {
    gap: spacing.xs + 2,
  },
  fieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  counter: {
    fontSize: 12,
  },
  fieldPrompt: {
    fontSize: 13.5,
    marginBottom: 2,
  },
  presetsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    marginBottom: spacing.xs,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  presetText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  textarea: {
    minHeight: 122,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md + 2,
    fontSize: 14.5,
    lineHeight: 21,
  },
  textareaTall: {
    minHeight: 152,
  },
});
