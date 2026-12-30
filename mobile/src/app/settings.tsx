import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeProvider';
import {
  ApiError,
  checkBackendHealth,
  deleteAllChats,
  fetchChatById,
  fetchChatList,
  fetchMemories,
  fetchModels,
  fetchTtsVoices,
  fetchUserSettings,
  updateUserSettings,
} from '../lib/apiClient';
import {
  clearLocalMetadataCache,
  getAutoReadReplies,
  getAutoScrollEnabled,
  getCachedChatList,
  getCachedCustomInstructions,
  getCachedMemoryEnabled,
  getMessageDensity,
  getResponseLanguage,
  getSelectedModelKey,
  getSendOnEnter,
  getShowModelBadges,
  getTtsSpeed,
  getTtsVoiceId,
  getVoiceLanguage,
  getWebSearchDefault,
  setAutoReadReplies,
  setAutoScrollEnabled,
  setCachedChatList,
  setCachedCustomInstructions,
  setCachedMemoryEnabled,
  setMessageDensity,
  setResponseLanguage,
  setSelectedModelKey,
  setSendOnEnter,
  setShowModelBadges,
  setTtsSpeed,
  setTtsVoiceId,
  setVoiceLanguage,
  setWebSearchDefault,
  type MessageDensity,
} from '../lib/storage';
import {
  FALLBACK_ELEVENLABS_VOICES,
  formatChatsExportMarkdown,
  formatHealthStatus,
  SPEECH_SPEED_OPTIONS,
  VOICE_LANGUAGE_OPTIONS,
  type SpeechSpeed,
  type VoiceInputLanguage,
} from '../lib/settingsHelpers';
import { DEV_API_PRESETS } from '../lib/constants';
import { getModelDisplayMeta, getUserInitials } from '../lib/uiHelpers';
import { hapticLight, hapticSelection, hapticSuccess } from '../lib/haptics';
import { playMessageReadAloud, stopActiveAudio } from '../lib/ttsPlayer';
import { ModelSelectorSheet } from '../components/ModelSelectorSheet';
import {
  ACCENT_PRESETS,
  radius,
  spacing,
  type TextSize,
  type ThemeMode,
} from '../theme/colors';
import type {
  ChatDetail,
  ModelInfo,
  ProviderInfo,
  TtsVoiceOption,
} from '../types/api';

const THEME_OPTIONS: Array<{
  mode: ThemeMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { mode: 'dark', label: 'Dark', icon: 'moon-outline' },
  { mode: 'amoled', label: 'AMOLED', icon: 'contrast-outline' },
  { mode: 'light', label: 'Light', icon: 'sunny-outline' },
  { mode: 'system', label: 'System', icon: 'phone-portrait-outline' },
];

const TEXT_SIZE_OPTIONS: Array<{ id: TextSize; label: string }> = [
  { id: 'small', label: 'Small' },
  { id: 'default', label: 'Default' },
  { id: 'large', label: 'Large' },
];

export default function SettingsScreen() {
  const {
    colors,
    mode,
    accent,
    textSize,
    hapticsEnabled,
    setMode,
    setAccent,
    setTextSize,
    setHapticsEnabled,
  } = useTheme();
  const { showToast } = useToast();
  const { token, user, apiBaseUrl, setApiBaseUrl, resetApiBaseUrl, signOut, handleUnauthorized } =
    useAuth();
  const insets = useSafeAreaInsets();

  const [health, setHealth] = useState<{ online: boolean; latencyMs: number | null }>({
    online: false,
    latencyMs: null,
  });
  const [checkingHealth, setCheckingHealth] = useState(false);

  // Hub stats
  const [chatCount, setChatCount] = useState(0);
  const [memoryCount, setMemoryCount] = useState(0);
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [customInstructionsActive, setCustomInstructionsActive] = useState(false);
  const [responseLanguage, setResponseLanguageState] =
    useState<VoiceInputLanguage>('auto');

  // Appearance extra
  const [messageDensity, setMessageDensityState] =
    useState<MessageDensity>('comfortable');

  // Models
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [defaultModelKey, setDefaultModelKey] = useState('auto');
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);

  // Chat preferences
  const [webSearchDefault, setWebSearchDefaultState] = useState(false);
  const [showModelBadges, setShowModelBadgesState] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [sendOnEnter, setSendOnEnterState] = useState(false);

  // Voice & audio
  const [voices, setVoices] = useState<TtsVoiceOption[]>([...FALLBACK_ELEVENLABS_VOICES]);
  const [voiceId, setVoiceIdState] = useState<string>(FALLBACK_ELEVENLABS_VOICES[0].id);
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [speechSpeed, setSpeechSpeedState] = useState<SpeechSpeed>(1);
  const [autoRead, setAutoReadState] = useState(false);
  const [voiceLang, setVoiceLangState] = useState<VoiceInputLanguage>('auto');

  // Actions
  const [exporting, setExporting] = useState(false);
  const [deletingChats, setDeletingChats] = useState(false);
  const [draftUrl, setDraftUrl] = useState(apiBaseUrl);
  const [signingOut, setSigningOut] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [user?.avatar]);

  const appVersion = Constants.expoConfig?.version || '1.1.2';
  const buildVersion =
    String(Constants.expoConfig?.android?.versionCode ?? '').trim();
  const initials = getUserInitials(user?.name, user?.email);

  const refreshHealth = useCallback(async () => {
    setCheckingHealth(true);
    const result = await checkBackendHealth(apiBaseUrl);
    setHealth(result);
    setCheckingHealth(false);
  }, [apiBaseUrl]);

  const loadHubData = useCallback(async () => {
    void refreshHealth();
    const [
      cachedChats,
      cachedModel,
      cachedCI,
      savedAutoScroll,
      savedSendOnEnter,
      savedVoiceId,
      savedSpeed,
      savedAutoRead,
      savedLang,
      savedMemoryEnabled,
      savedDensity,
      savedWebSearch,
      savedModelBadges,
      savedResponseLang,
    ] = await Promise.all([
      getCachedChatList(),
      getSelectedModelKey(),
      getCachedCustomInstructions(),
      getAutoScrollEnabled(),
      getSendOnEnter(),
      getTtsVoiceId(),
      getTtsSpeed(),
      getAutoReadReplies(),
      getVoiceLanguage(),
      getCachedMemoryEnabled(),
      getMessageDensity(),
      getWebSearchDefault(),
      getShowModelBadges(),
      getResponseLanguage(),
    ]);

    setChatCount(cachedChats.length);
    if (cachedModel) setDefaultModelKey(cachedModel);
    setCustomInstructionsActive(cachedCI.enabled);
    setAutoScroll(savedAutoScroll);
    setSendOnEnterState(savedSendOnEnter);
    if (savedVoiceId) setVoiceIdState(savedVoiceId);
    setSpeechSpeedState(savedSpeed);
    setAutoReadState(savedAutoRead);
    setVoiceLangState(savedLang);
    setMemoryEnabled(savedMemoryEnabled);
    setMessageDensityState(savedDensity);
    setWebSearchDefaultState(savedWebSearch);
    setShowModelBadgesState(savedModelBadges);
    setResponseLanguageState(savedResponseLang);

    if (!token) return;
    setLoadingModels(true);
    try {
      const [chatsRes, memRes, settingsRes, modelsRes, voicesRes] = await Promise.all([
        fetchChatList(apiBaseUrl, token).catch(() => null),
        fetchMemories(apiBaseUrl, token, { limit: 1 }).catch(() => null),
        fetchUserSettings(apiBaseUrl, token).catch(() => null),
        fetchModels(apiBaseUrl, token).catch(() => null),
        fetchTtsVoices(apiBaseUrl, token).catch(() => null),
      ]);
      if (Array.isArray(chatsRes)) {
        setChatCount(chatsRes.length);
        void setCachedChatList(chatsRes);
      }
      if (memRes && typeof memRes.total === 'number') {
        setMemoryCount(memRes.total);
      }
      if (settingsRes?.customInstructions) {
        setCustomInstructionsActive(Boolean(settingsRes.customInstructions.enabled));
        void setCachedCustomInstructions(settingsRes.customInstructions);
      }
      if (settingsRes && typeof settingsRes.enabled === 'boolean') {
        setMemoryEnabled(settingsRes.enabled);
        void setCachedMemoryEnabled(settingsRes.enabled);
      }
      if (modelsRes) {
        setModels(Array.isArray(modelsRes.models) ? modelsRes.models : []);
        setProviders(Array.isArray(modelsRes.providers) ? modelsRes.providers : []);
      }
      if (voicesRes?.voices?.length) {
        setVoices(voicesRes.voices);
      }
    } finally {
      setLoadingModels(false);
    }
  }, [apiBaseUrl, token, refreshHealth]);

  useFocusEffect(
    useCallback(() => {
      void loadHubData();
    }, [loadHubData])
  );

  useEffect(() => {
    return () => stopActiveAudio();
  }, []);

  const activeModelLabel =
    defaultModelKey === 'auto'
      ? 'Auto'
      : (() => {
          const found = models.find((m) => m.key === defaultModelKey);
          return found ? getModelDisplayMeta(found).shortName : defaultModelKey;
        })();

  const activeVoice =
    voices.find((v) => v.id === voiceId) || voices[0] || FALLBACK_ELEVENLABS_VOICES[0];

  const handlePreviewVoice = async () => {
    if (!token) return;
    if (previewingVoice) {
      stopActiveAudio();
      setPreviewingVoice(false);
      return;
    }
    hapticLight();
    setPreviewingVoice(true);
    try {
      await playMessageReadAloud({
        baseUrl: apiBaseUrl,
        token,
        text: `Hi! I'm ${activeVoice.name}, your VANI AI voice assistant.`,
        messageId: 'voice-preview',
        voiceId: activeVoice.id,
        speed: speechSpeed,
        onFinished: () => setPreviewingVoice(false),
      });
    } catch (err) {
      setPreviewingVoice(false);
      if ((err as { status?: number })?.status === 401) {
        await handleUnauthorized();
        return;
      }
      showToast(err instanceof Error ? err.message : 'Preview unavailable', 'error');
    }
  };

  const handleExportChats = async () => {
    if (!token || exporting) return;
    hapticLight();
    setExporting(true);
    try {
      const list = await fetchChatList(apiBaseUrl, token);
      if (list.length === 0) {
        showToast('No conversations to export');
        return;
      }
      const details: ChatDetail[] = [];
      for (const item of list.slice(0, 25)) {
        const d = await fetchChatById(apiBaseUrl, token, item._id).catch(() => null);
        if (d) details.push(d);
      }
      const markdown = formatChatsExportMarkdown(details);
      await Share.share({ message: markdown, title: 'VANI AI Chats Export' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleClearCache = () => {
    Alert.alert(
      'Clear local cache?',
      'Removes cached chat metadata and local preferences without signing you out.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear Cache',
          onPress: () => {
            void (async () => {
              await clearLocalMetadataCache();
              hapticSuccess();
              showToast('Local cache cleared', 'success');
              void loadHubData();
            })();
          },
        },
      ]
    );
  };

  const handleDeleteAllChats = () => {
    Alert.alert(
      'Delete all chats?',
      'This will permanently erase every conversation in your account. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete All',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (!token || deletingChats) return;
              setDeletingChats(true);
              try {
                await deleteAllChats(apiBaseUrl, token);
                await setCachedChatList([]);
                setChatCount(0);
                hapticSuccess();
                showToast('All chats deleted', 'success');
              } catch (err) {
                if (err instanceof ApiError && err.status === 401) {
                  await handleUnauthorized();
                  return;
                }
                showToast(
                  err instanceof Error ? err.message : 'Unable to delete chats',
                  'error'
                );
              } finally {
                setDeletingChats(false);
              }
            })();
          },
        },
      ]
    );
  };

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
          { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.lg },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Profile & Account Hub */}
        <View
          style={[
            styles.hubCard,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.profileRow}>
            {user?.avatar && !avatarError ? (
              <Image
                source={{ uri: user.avatar }}
                style={styles.avatarImage}
                contentFit="cover"
                onError={() => setAvatarError(true)}
              />
            ) : (
              <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
                <Text style={styles.avatarText}>{initials}</Text>
              </View>
            )}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                {user?.name || 'VANI User'}
              </Text>
              <Text
                style={[styles.email, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {user?.email || ''}
              </Text>
              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: health.online
                      ? 'rgba(61, 220, 151, 0.14)'
                      : colors.dangerSoft,
                  },
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: health.online ? colors.success : colors.danger },
                  ]}
                />
                <Text
                  style={[
                    styles.statusText,
                    { color: health.online ? colors.success : colors.danger },
                  ]}
                >
                  {formatHealthStatus(health)}
                </Text>
              </View>
            </View>
          </View>

          <View
            style={[
              styles.statsRow,
              { borderTopColor: colors.borderSubtle },
            ]}
          >
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: colors.text }]}>{chatCount}</Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>Chats</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: colors.borderSubtle }]} />
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: colors.text }]}>{memoryCount}</Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>Memories</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: colors.borderSubtle }]} />
            <View style={styles.statCell}>
              <Text
                style={[styles.statVal, { color: colors.accent, fontSize: 13.5 }]}
                numberOfLines={1}
              >
                {activeModelLabel}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>Default</Text>
            </View>
          </View>
        </View>

        {/* 2. Personalization & Memory */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          Personalization & Memory
        </Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <Pressable
            onPress={() => {
              hapticSelection();
              router.push('/personalization');
            }}
            style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.75 }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="sparkles-outline" size={18} color={colors.accent} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Custom Instructions
            </Text>
            <View
              style={[
                styles.countPill,
                {
                  backgroundColor: customInstructionsActive
                    ? colors.accentSoft
                    : colors.surfaceVariant,
                },
              ]}
            >
              <Text
                style={[
                  styles.countPillText,
                  {
                    color: customInstructionsActive ? colors.accent : colors.textMuted,
                  },
                ]}
              >
                {customInstructionsActive ? 'Active' : 'Off'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <Pressable
            onPress={() => {
              hapticSelection();
              router.push('/memory');
            }}
            style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.75 }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: 'rgba(16,163,127,0.16)' }]}>
              <Ionicons name="albums-outline" size={18} color="#10A37F" />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Memory Manager
            </Text>
            <View style={[styles.countPill, { backgroundColor: colors.surfaceVariant }]}>
              <Text style={[styles.countPillText, { color: colors.textSecondary }]}>
                {memoryCount}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.navRow}>
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              <Ionicons name="bookmark-outline" size={18} color={colors.textSecondary} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Remember things about me
            </Text>
            <Switch
              value={memoryEnabled}
              onValueChange={(next) => {
                hapticSelection();
                setMemoryEnabled(next);
                void setCachedMemoryEnabled(next);
                if (token) {
                  void updateUserSettings(apiBaseUrl, token, { enabled: next }).catch(() => {
                    setMemoryEnabled(!next);
                    void setCachedMemoryEnabled(!next);
                    showToast('Unable to update memory setting', 'error');
                  });
                }
              }}
              trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
              thumbColor={memoryEnabled ? colors.accent : colors.textMuted}
            />
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={{ padding: spacing.md, gap: spacing.xs + 2 }}>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
              Response Language
            </Text>
            <View style={styles.segmented}>
              {VOICE_LANGUAGE_OPTIONS.map((opt) => {
                const selected = responseLanguage === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      hapticSelection();
                      setResponseLanguageState(opt.id);
                      void setResponseLanguage(opt.id);
                    }}
                    style={[
                      styles.segBtn,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.background,
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segText,
                        { color: selected ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* 3. Appearance */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>Appearance</Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: spacing.md },
          ]}
        >
          <View style={styles.themeGrid}>
            {THEME_OPTIONS.map((opt) => {
              const selected = mode === opt.mode;
              return (
                <Pressable
                  key={opt.mode}
                  onPress={() => {
                    hapticSelection();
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
                    size={19}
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

          <View style={styles.subBlock}>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
              Accent Color
            </Text>
            <View style={styles.swatchRow}>
              {ACCENT_PRESETS.map((preset) => {
                const selected = accent === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => {
                      hapticSelection();
                      setAccent(preset.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={preset.label}
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: preset.dark,
                        borderColor: selected ? colors.text : 'transparent',
                      },
                    ]}
                  >
                    {selected ? (
                      <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.subBlock}>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
              Text Size
            </Text>
            <View style={styles.segmented}>
              {TEXT_SIZE_OPTIONS.map((opt) => {
                const selected = textSize === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      hapticSelection();
                      setTextSize(opt.id);
                    }}
                    style={[
                      styles.segBtn,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.background,
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segText,
                        { color: selected ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.subBlock}>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
              Message Density
            </Text>
            <View style={styles.segmented}>
              {(
                [
                  { id: 'comfortable', label: 'Comfortable' },
                  { id: 'compact', label: 'Compact' },
                ] as const
              ).map((opt) => {
                const selected = messageDensity === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      hapticSelection();
                      setMessageDensityState(opt.id);
                      void setMessageDensity(opt.id);
                    }}
                    style={[
                      styles.segBtn,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.background,
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segText,
                        { color: selected ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* 4. AI & Chat Preferences */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          AI & Chat Preferences
        </Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <Pressable
            onPress={() => {
              hapticSelection();
              setModelSheetOpen(true);
            }}
            style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.75 }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="hardware-chip-outline" size={18} color={colors.accent} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Default Startup Model
            </Text>
            <Text
              style={[styles.rowValue, { color: colors.textMuted }]}
              numberOfLines={1}
            >
              {activeModelLabel}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.navRow}>
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              <Ionicons name="phone-portrait-outline" size={18} color={colors.textSecondary} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Haptic Feedback</Text>
            <Switch
              value={hapticsEnabled}
              onValueChange={(v) => {
                setHapticsEnabled(v);
                if (v) hapticSelection();
              }}
              trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
              thumbColor={hapticsEnabled ? colors.accent : colors.textMuted}
            />
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.navRow}>
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              <Ionicons name="arrow-down-circle-outline" size={18} color={colors.textSecondary} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Auto-scroll while streaming
            </Text>
            <Switch
              value={autoScroll}
              onValueChange={(v) => {
                hapticSelection();
                setAutoScroll(v);
                void setAutoScrollEnabled(v);
              }}
              trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
              thumbColor={autoScroll ? colors.accent : colors.textMuted}
            />
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.navRow}>
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              <Ionicons name="return-down-back-outline" size={18} color={colors.textSecondary} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Send with Enter key
            </Text>
            <Switch
              value={sendOnEnter}
              onValueChange={(v) => {
                hapticSelection();
                setSendOnEnterState(v);
                void setSendOnEnter(v);
              }}
              trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
              thumbColor={sendOnEnter ? colors.accent : colors.textMuted}
            />
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.navRow}>
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              <Ionicons name="globe-outline" size={18} color={colors.textSecondary} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Web Search by Default
            </Text>
            <Switch
              value={webSearchDefault}
              onValueChange={(v) => {
                hapticSelection();
                setWebSearchDefaultState(v);
                void setWebSearchDefault(v);
              }}
              trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
              thumbColor={webSearchDefault ? colors.accent : colors.textMuted}
            />
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.navRow}>
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              <Ionicons name="pricetag-outline" size={18} color={colors.textSecondary} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Show Model Badges
            </Text>
            <Switch
              value={showModelBadges}
              onValueChange={(v) => {
                hapticSelection();
                setShowModelBadgesState(v);
                void setShowModelBadges(v);
              }}
              trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
              thumbColor={showModelBadges ? colors.accent : colors.textMuted}
            />
          </View>
        </View>

        {/* 5. Voice & Audio (ElevenLabs) */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          Voice & Audio
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle, gap: spacing.md },
          ]}
        >
          <View style={styles.voiceTopRow}>
            <Pressable
              onPress={() => {
                hapticSelection();
                setVoiceSheetOpen(true);
              }}
              style={[styles.voiceSelectBtn, { flex: 1 }]}
            >
              <View style={[styles.rowIcon, { backgroundColor: 'rgba(139,123,255,0.16)' }]}>
                <Ionicons name="mic-outline" size={18} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowLabel, { color: colors.text }]}>
                  {activeVoice.name}
                </Text>
                <Text style={[styles.voiceSub, { color: colors.textMuted }]}>
                  {activeVoice.style}
                </Text>
              </View>
              <Ionicons name="chevron-down" size={17} color={colors.textMuted} />
            </Pressable>
            <Pressable
              onPress={() => {
                void handlePreviewVoice();
              }}
              style={[
                styles.previewBtn,
                { backgroundColor: colors.accentSoft, borderColor: `${colors.accent}44` },
              ]}
            >
              <Ionicons
                name={previewingVoice ? 'stop' : 'play'}
                size={15}
                color={colors.accent}
              />
              <Text style={[styles.previewText, { color: colors.accent }]}>
                {previewingVoice ? 'Stop' : 'Preview'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.subBlock}>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
              Speech Speed
            </Text>
            <View style={styles.segmented}>
              {SPEECH_SPEED_OPTIONS.map((spd) => {
                const selected = speechSpeed === spd;
                return (
                  <Pressable
                    key={spd}
                    onPress={() => {
                      hapticSelection();
                      setSpeechSpeedState(spd);
                      void setTtsSpeed(spd);
                    }}
                    style={[
                      styles.segBtn,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.background,
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segText,
                        { color: selected ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {spd}x
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.subBlock}>
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
              Voice Input Language
            </Text>
            <View style={styles.segmented}>
              {VOICE_LANGUAGE_OPTIONS.map((opt) => {
                const selected = voiceLang === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      hapticSelection();
                      setVoiceLangState(opt.id);
                      void setVoiceLanguage(opt.id);
                    }}
                    style={[
                      styles.segBtn,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.background,
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segText,
                        { color: selected ? colors.accent : colors.textSecondary },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.inlineToggle}>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Auto-Read AI Replies
            </Text>
            <Switch
              value={autoRead}
              onValueChange={(v) => {
                hapticSelection();
                setAutoReadState(v);
                void setAutoReadReplies(v);
              }}
              trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
              thumbColor={autoRead ? colors.accent : colors.textMuted}
            />
          </View>
        </View>

        {/* 6. Data & Privacy */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          Data & Privacy
        </Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <Pressable
            onPress={() => {
              void handleExportChats();
            }}
            disabled={exporting}
            style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.75 }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              {exporting ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Ionicons name="download-outline" size={18} color={colors.textSecondary} />
              )}
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Export Chats</Text>
            <Ionicons name="share-outline" size={17} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <Pressable
            onPress={handleClearCache}
            style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.75 }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              <Ionicons name="refresh-outline" size={18} color={colors.textSecondary} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>
              Clear Local Cache
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <Pressable
            onPress={handleDeleteAllChats}
            disabled={deletingChats}
            style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.75 }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: colors.dangerSoft }]}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.danger }]}>
              {deletingChats ? 'Deleting chats…' : 'Delete All Chats'}
            </Text>
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={[styles.navRow, { paddingVertical: spacing.sm }]}>
            <View style={[styles.rowIcon, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="eye-off-outline" size={18} color={colors.accent} />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={[styles.rowLabel, { color: colors.text }]}>
                Temporary Chat
              </Text>
              <Text style={[styles.voiceSub, { color: colors.textMuted }]}>
                Tap the eye-off icon in chat header for incognito turns that skip history & memory.
              </Text>
            </View>
          </View>
        </View>

        {/* 7. About & System */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          About & System
        </Text>
        <View
          style={[
            styles.groupCard,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.navRow}>
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              <Ionicons name="information-circle-outline" size={18} color={colors.textSecondary} />
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>App Version</Text>
            <Text style={[styles.rowValue, { color: colors.textMuted }]}>
              v{appVersion}
              {buildVersion ? ` (${buildVersion})` : ''}
            </Text>
          </View>

          <View style={[styles.rowDivider, { backgroundColor: colors.borderSubtle }]} />

          <Pressable
            onPress={() => {
              hapticLight();
              void refreshHealth();
            }}
            style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.75 }]}
          >
            <View style={[styles.rowIcon, { backgroundColor: colors.surfaceVariant }]}>
              {checkingHealth ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Ionicons name="pulse-outline" size={18} color={colors.success} />
              )}
            </View>
            <Text style={[styles.rowLabel, { color: colors.text }]}>Server Status</Text>
            <Text
              style={[
                styles.rowValue,
                { color: health.online ? colors.success : colors.danger },
              ]}
            >
              {formatHealthStatus(health)}
            </Text>
          </Pressable>
        </View>

        {__DEV__ ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
                gap: spacing.sm,
                marginTop: spacing.xs,
              },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
              Dev API Override
            </Text>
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
                        apiBaseUrl === preset.url ? colors.accentSoft : colors.surfaceVariant,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.presetText,
                      {
                        color:
                          apiBaseUrl === preset.url ? colors.accent : colors.textSecondary,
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
              <Pressable onPress={() => void resetApiBaseUrl()} style={styles.textBtn}>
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
                <Text style={styles.saveBtnText}>Save</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <Pressable
          onPress={confirmSignOut}
          disabled={signingOut}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          style={({ pressed }) => [
            styles.signOutBtn,
            { backgroundColor: colors.dangerSoft, borderColor: `${colors.danger}55` },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.danger} />
          <Text style={[styles.signOutText, { color: colors.danger }]}>
            {signingOut ? 'Signing out…' : 'Sign Out'}
          </Text>
        </Pressable>
      </ScrollView>

      {/* Default Startup Model Picker */}
      <ModelSelectorSheet
        visible={modelSheetOpen}
        onClose={() => setModelSheetOpen(false)}
        models={models}
        providers={providers}
        selectedModelKey={defaultModelKey}
        onSelect={(key) => {
          setDefaultModelKey(key);
          void setSelectedModelKey(key);
          showToast('Default model updated', 'success');
        }}
        isLoading={loadingModels}
        onRetry={() => {
          void loadHubData();
        }}
      />

      {/* Voice Selector Sheet */}
      <Modal
        visible={voiceSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setVoiceSheetOpen(false)}
        statusBarTranslucent
      >
        <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
          <Pressable
            style={styles.dismissArea}
            onPress={() => setVoiceSheetOpen(false)}
          />
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderSubtle,
                paddingBottom: Math.max(insets.bottom, spacing.lg),
              },
            ]}
          >
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              Choose voice
            </Text>
            <View style={styles.voiceList}>
              {voices.map((v) => {
                const selected = v.id === activeVoice.id;
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => {
                      hapticSelection();
                      setVoiceIdState(v.id);
                      void setTtsVoiceId(v.id);
                      setVoiceSheetOpen(false);
                    }}
                    style={[
                      styles.voiceRow,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surface,
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.voiceName, { color: colors.text }]}>
                        {v.name}
                      </Text>
                      <Text style={[styles.voiceSub, { color: colors.textMuted }]}>
                        {v.gender} · {v.style}
                      </Text>
                    </View>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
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
    gap: spacing.sm,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginTop: spacing.md,
    marginLeft: spacing.xs,
    marginBottom: 2,
  },
  hubCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  avatarImage: {
    width: 58,
    height: 58,
    borderRadius: 29,
  },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
  },
  name: {
    fontSize: 18,
    fontWeight: '700',
  },
  email: {
    fontSize: 13.5,
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    marginTop: 4,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.md,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
    gap: 2,
  },
  statVal: {
    fontSize: 16,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: '80%',
    alignSelf: 'center',
  },
  groupCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md + 2,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 54,
    paddingHorizontal: spacing.md,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  rowValue: {
    fontSize: 13.5,
    fontWeight: '500',
    maxWidth: 120,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: spacing.md,
    marginRight: spacing.md,
  },
  countPill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  themeGrid: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
  },
  themeOption: {
    flex: 1,
    minHeight: 68,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  themeLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  subBlock: {
    gap: spacing.sm,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  swatchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmented: {
    flexDirection: 'row',
    gap: spacing.xs + 2,
  },
  segBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segText: {
    fontSize: 13,
    fontWeight: '600',
  },
  voiceTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  voiceSelectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  voiceSub: {
    fontSize: 12,
    marginTop: 1,
  },
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  previewText: {
    fontSize: 13,
    fontWeight: '700',
  },
  inlineToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  presets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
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
    minHeight: 44,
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
    minHeight: 38,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  textBtnLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  saveBtn: {
    minHeight: 38,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  signOutBtn: {
    minHeight: 52,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  signOutText: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: radius.xl + 4,
    borderTopRightRadius: radius.xl + 4,
    borderTopWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  voiceList: {
    gap: spacing.sm,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  voiceName: {
    fontSize: 15,
    fontWeight: '700',
  },
});
