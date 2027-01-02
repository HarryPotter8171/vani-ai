import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  RecordingPresets,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ApiError,
  createVoiceSession,
  deleteVoiceSession,
  fetchTtsVoices,
  interruptVoiceSession,
  streamChat,
  synthesizeVoiceTts,
  transcribeVoiceAudio,
  type StreamHandle,
} from '../lib/apiClient';
import { playBase64Audio, stopActiveAudio } from '../lib/ttsPlayer';
import {
  FALLBACK_ELEVENLABS_VOICES,
  type SpeechSpeed,
  type VoiceInputLanguage,
} from '../lib/settingsHelpers';
import {
  getTtsSpeed,
  getTtsVoiceId,
  getVoiceLanguage,
  setTtsVoiceId,
} from '../lib/storage';
import { hapticLight, hapticMedium, hapticSelection } from '../lib/haptics';
import {
  computeMeterLevel,
  formatRecordingDuration,
  formatVoiceError,
  getVoicePhaseLabel,
  stripMarkdownForSpeech,
} from '../lib/voiceHelpers';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';
import type { TtsVoiceOption, VoicePhase } from '../types/api';

const VOICE_FAST_MODEL = 'openrouter/google/gemini-3.1-flash-lite';

interface VoiceModeModalProps {
  visible: boolean;
  onClose: () => void;
  apiBaseUrl: string;
  token: string | null;
  chatId: string | null;
  modelKey: string;
  existingMessages: Array<{ role: 'user' | 'assistant'; content: string }>;
  onTurnComplete: (turn: {
    userText: string;
    assistantText: string;
    chatId?: string | null;
  }) => void;
  onUnauthorized: () => Promise<void>;
}

async function ensureMicPermission(): Promise<{ granted: boolean; canAskAgain: boolean }> {
  try {
    const existing = await getRecordingPermissionsAsync();
    if (existing.granted) return { granted: true, canAskAgain: true };

    const requested = await requestRecordingPermissionsAsync();
    if (requested.granted) return { granted: true, canAskAgain: true };

    if (Platform.OS === 'android') {
      const nativeStatus = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
      );
      if (nativeStatus === PermissionsAndroid.RESULTS.GRANTED) {
        return { granted: true, canAskAgain: true };
      }
      return {
        granted: false,
        canAskAgain: nativeStatus !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      };
    }

    return {
      granted: false,
      canAskAgain: requested.canAskAgain !== false,
    };
  } catch {
    return { granted: false, canAskAgain: true };
  }
}

export function VoiceModeModal({
  visible,
  onClose,
  apiBaseUrl,
  token,
  chatId,
  modelKey,
  existingMessages,
  onTurnComplete,
  onUnauthorized,
}: VoiceModeModalProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const recorderState = useAudioRecorderState(recorder, 120);

  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [muted, setMuted] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [canAskMicAgain, setCanAskMicAgain] = useState(true);
  const [showCaptions, setShowCaptions] = useState(true);
  const [userCaption, setUserCaption] = useState('');
  const [assistantCaption, setAssistantCaption] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const [voices, setVoices] = useState<TtsVoiceOption[]>([...FALLBACK_ELEVENLABS_VOICES]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(
    FALLBACK_ELEVENLABS_VOICES[0].id
  );
  const [voiceSpeed, setVoiceSpeed] = useState<SpeechSpeed>(1);
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceInputLanguage>('auto');
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);

  const streamRef = useRef<StreamHandle | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const activeChatIdRef = useRef<string | null>(chatId);
  const historyRef = useRef(existingMessages);
  const isRecordingRef = useRef(false);
  const isOpenRef = useRef(visible);
  const handsFreeRef = useRef(false);
  const mutedRef = useRef(false);
  const autoListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startListeningRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    handsFreeRef.current = handsFree;
    if (!handsFree && autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  }, [handsFree]);

  useEffect(() => {
    mutedRef.current = muted;
    if (muted && autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  }, [muted]);

  useEffect(() => {
    activeChatIdRef.current = chatId;
  }, [chatId]);

  useEffect(() => {
    historyRef.current = existingMessages;
  }, [existingMessages]);

  useEffect(() => {
    isOpenRef.current = visible;
  }, [visible]);

  const orbScale = useSharedValue(1);
  const ringScale = useSharedValue(1);
  const ringOpacity = useSharedValue(0.2);
  const meterLevel = computeMeterLevel(recorderState?.metering);

  useEffect(() => {
    if (phase === 'listening' && !muted) {
      const targetScale = 1.06 + meterLevel * 0.22;
      orbScale.value = withTiming(targetScale, { duration: 110 });
      ringScale.value = withTiming(1.18 + meterLevel * 0.42, { duration: 110 });
      ringOpacity.value = withTiming(0.22 + meterLevel * 0.34, { duration: 110 });
    } else if (phase === 'speaking') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.18, { duration: 420, easing: Easing.inOut(Easing.ease) }),
          withTiming(1.0, { duration: 420, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
      ringScale.value = withRepeat(
        withSequence(withTiming(1.42, { duration: 840 }), withTiming(1.08, { duration: 840 })),
        -1,
        true
      );
      ringOpacity.value = withTiming(0.32);
    } else if (phase === 'thinking') {
      orbScale.value = withRepeat(
        withSequence(withTiming(1.08, { duration: 540 }), withTiming(0.94, { duration: 540 })),
        -1,
        true
      );
      ringScale.value = withTiming(1.22);
      ringOpacity.value = withTiming(0.26);
    } else {
      orbScale.value = withTiming(1, { duration: 220 });
      ringScale.value = withTiming(1, { duration: 220 });
      ringOpacity.value = withTiming(0.14, { duration: 220 });
    }
  }, [phase, muted, meterLevel, orbScale, ringScale, ringOpacity]);

  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: orbScale.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: ringScale.value }],
    opacity: ringOpacity.value,
  }));

  const cleanupSession = useCallback(async () => {
    streamRef.current?.abort();
    streamRef.current = null;
    stopActiveAudio();

    if (isRecordingRef.current) {
      isRecordingRef.current = false;
      try {
        await recorder.stop();
      } catch {
        /* ignore */
      }
    }

    const sid = sessionIdRef.current;
    sessionIdRef.current = null;
    setSessionId(null);
    if (sid && token) {
      void deleteVoiceSession(apiBaseUrl, token, sid).catch(() => {});
    }
  }, [apiBaseUrl, token, recorder]);

  const initVoiceSession = useCallback(async () => {
    if (!token) return;
    setErrorText(null);
    setPermissionDenied(false);

    const perm = await ensureMicPermission();
    if (!perm.granted) {
      setPermissionDenied(true);
      setCanAskMicAgain(perm.canAskAgain);
      setPhase('idle');
      return;
    }

    try {
      const [created, savedVoice, savedSpeed, savedLang, remoteVoices] = await Promise.all([
        createVoiceSession(apiBaseUrl, token, {
          chatId: activeChatIdRef.current,
          mode: 'push-to-talk',
        }),
        getTtsVoiceId(),
        getTtsSpeed(),
        getVoiceLanguage(),
        fetchTtsVoices(apiBaseUrl, token).catch(() => null),
      ]);

      if (!isOpenRef.current) {
        if (created.session?.id) {
          void deleteVoiceSession(apiBaseUrl, token, created.session.id).catch(() => {});
        }
        return;
      }

      sessionIdRef.current = created.session.id;
      setSessionId(created.session.id);
      if (savedVoice) setSelectedVoiceId(savedVoice);
      setVoiceSpeed(savedSpeed);
      setVoiceLanguage(savedLang);
      if (remoteVoices?.voices?.length) setVoices(remoteVoices.voices);
      setPhase('idle');
    } catch (err) {
      if (!isOpenRef.current) return;
      if (err instanceof ApiError && err.status === 401) {
        await onUnauthorized();
        onClose();
        return;
      }
      setErrorText(formatVoiceError(err));
      setPhase('idle');
    }
  }, [apiBaseUrl, token, onClose, onUnauthorized]);

  useEffect(() => {
    if (!visible) {
      void cleanupSession();
      setPhase('idle');
      setMuted(false);
      setPermissionDenied(false);
      setVoicePickerOpen(false);
      setUserCaption('');
      setAssistantCaption('');
      setErrorText(null);
      return;
    }
    void initVoiceSession();
  }, [visible, cleanupSession, initVoiceSession]);

  // Auto-recheck mic permission when returning from Android App Settings.
  useEffect(() => {
    if (!visible || !permissionDenied) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void getRecordingPermissionsAsync().then((p) => {
          if (p.granted) {
            void initVoiceSession();
          }
        });
      }
    });
    return () => sub.remove();
  }, [visible, permissionDenied, initVoiceSession]);

  useEffect(() => {
    return () => {
      void cleanupSession();
    };
  }, [cleanupSession]);

  const handleGrantMic = () => {
    hapticLight();
    if (!canAskMicAgain) {
      void Linking.openSettings();
      return;
    }
    void initVoiceSession();
  };

  const handleInterrupt = useCallback(() => {
    hapticMedium();
    if (autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    streamRef.current?.abort();
    streamRef.current = null;
    stopActiveAudio();
    const sid = sessionIdRef.current;
    if (sid && token) {
      void interruptVoiceSession(apiBaseUrl, token, sid).catch(() => {});
    }
    setPhase('idle');
  }, [apiBaseUrl, token]);

  const startListening = useCallback(async () => {
    if (!token || muted || phase === 'thinking') return;
    if (permissionDenied) {
      handleGrantMic();
      return;
    }
    if (phase === 'speaking') handleInterrupt();
    setErrorText(null);
    setUserCaption('');
    setAssistantCaption('');

    try {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
        interruptionMode: 'doNotMix',
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      isRecordingRef.current = true;
      hapticLight();
      setPhase('listening');
    } catch (err) {
      isRecordingRef.current = false;
      if (/permission/i.test(err instanceof Error ? err.message : '')) {
        setPermissionDenied(true);
        setCanAskMicAgain(false);
      } else {
        setErrorText(formatVoiceError(err));
      }
      setPhase('idle');
    }
  }, [token, muted, phase, permissionDenied, handleInterrupt, recorder]);

  const stopAndProcess = useCallback(async () => {
    if (!isRecordingRef.current || !token) return;
    isRecordingRef.current = false;
    hapticMedium();
    setPhase('thinking');

    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri;
    } catch (err) {
      setErrorText(formatVoiceError(err));
      setPhase('idle');
      return;
    }

    if (!uri) {
      setErrorText('No audio captured. Tap the mic and try speaking again.');
      setPhase('idle');
      return;
    }

    let transcript = '';
    try {
      const stt = await transcribeVoiceAudio(apiBaseUrl, token, {
        uri,
        mimeType: 'audio/mp4',
        name: `voice-${Date.now()}.m4a`,
        sessionId: sessionIdRef.current || undefined,
        language: voiceLanguage === 'hinglish' ? 'auto' : voiceLanguage,
      });
      transcript = (stt.transcript || '').trim();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await onUnauthorized();
        onClose();
        return;
      }
      setErrorText(formatVoiceError(err));
      setPhase('idle');
      return;
    }

    if (!transcript) {
      setErrorText('I could not hear anything clearly. Tap to speak again.');
      setPhase('idle');
      return;
    }

    setUserCaption(transcript);
    let replyText = '';
    let nextChatId = activeChatIdRef.current;

    const history = [
      ...historyRef.current,
      { role: 'user' as const, content: transcript },
    ];

    const voiceModel =
      !modelKey || modelKey === 'auto' ? VOICE_FAST_MODEL : modelKey;

    const handle = streamChat({
      baseUrl: apiBaseUrl,
      token,
      messages: history,
      chatId: activeChatIdRef.current,
      model: voiceModel,
      voiceMode: true,
      onEvent: (evt) => {
        if (evt.delta) {
          replyText = evt.replace ? evt.delta : replyText + evt.delta;
          setAssistantCaption(replyText);
        }
        if (evt.done && evt.chatId) {
          nextChatId = String(evt.chatId);
          activeChatIdRef.current = nextChatId;
        }
        if (evt.error) {
          setErrorText(evt.error);
        }
      },
      onError: (err) => {
        streamRef.current = null;
        if (!isOpenRef.current) return;
        if (err.status === 401) {
          void onUnauthorized();
          onClose();
          return;
        }
        setErrorText(formatVoiceError(err));
        setPhase('idle');
      },
      onComplete: () => {
        streamRef.current = null;
        if (!isOpenRef.current) return;

        if (replyText.trim()) {
          onTurnComplete({
            userText: transcript,
            assistantText: replyText,
            chatId: nextChatId,
          });
        }

        const spoken = stripMarkdownForSpeech(replyText).slice(0, 2000);
        if (!spoken) {
          setPhase('idle');
          return;
        }

        void (async () => {
          try {
            const tts = await synthesizeVoiceTts(apiBaseUrl, token, {
              text: spoken,
              sessionId: sessionIdRef.current || undefined,
              voice: selectedVoiceId,
              speed: voiceSpeed,
            });
            if (!isOpenRef.current) return;
            setPhase('speaking');
            await playBase64Audio(
              tts.audioBase64,
              tts.mimeType,
              tts.format,
              'voice-mode',
              () => {
                if (!isOpenRef.current) return;
                setPhase('idle');
                if (handsFreeRef.current && !mutedRef.current) {
                  if (autoListenTimerRef.current) clearTimeout(autoListenTimerRef.current);
                  autoListenTimerRef.current = setTimeout(() => {
                    autoListenTimerRef.current = null;
                    if (isOpenRef.current && handsFreeRef.current && !mutedRef.current) {
                      void startListeningRef.current?.();
                    }
                  }, 350);
                }
              },
              voiceSpeed
            );
          } catch (err) {
            if (!isOpenRef.current) return;
            setErrorText(formatVoiceError(err));
            setPhase('idle');
          }
        })();
      },
    });

    streamRef.current = handle;
  }, [
    apiBaseUrl,
    token,
    modelKey,
    recorder,
    voiceLanguage,
    selectedVoiceId,
    voiceSpeed,
    onClose,
    onTurnComplete,
    onUnauthorized,
  ]);

  const handlePrimaryPress = () => {
    if (permissionDenied) {
      handleGrantMic();
      return;
    }
    if (phase === 'listening') {
      void stopAndProcess();
    } else if (phase === 'speaking') {
      handleInterrupt();
    } else if (phase === 'idle') {
      void startListening();
    }
  };

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const handleClose = () => {
    hapticLight();
    if (autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
    void cleanupSession();
    onClose();
  };

  const activeVoice =
    voices.find((v) => v.id === selectedVoiceId) || voices[0] || FALLBACK_ELEVENLABS_VOICES[0];

  const orbColor = permissionDenied
    ? colors.accent
    : phase === 'listening'
      ? colors.accent
      : phase === 'speaking'
        ? '#10A37F'
        : phase === 'thinking'
          ? '#8B5CF6'
          : colors.accent;

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.background,
            paddingTop: insets.top + spacing.md,
            paddingBottom: Math.max(insets.bottom, spacing.xl),
          },
        ]}
      >
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              hapticSelection();
              setVoicePickerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Choose voice"
            style={[styles.voicePill, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}
          >
            <View style={[styles.statusDot, { backgroundColor: orbColor }]} />
            <Text style={[styles.statusText, { color: colors.text }]}>
              {activeVoice.name}
            </Text>
            <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
          </Pressable>

          <View style={styles.headerRight}>
            <Pressable
              onPress={() => {
                hapticMedium();
                setHandsFree((v) => !v);
              }}
              accessibilityRole="switch"
              accessibilityState={{ checked: handsFree }}
              accessibilityLabel={handsFree ? 'Disable hands-free mode' : 'Enable hands-free mode'}
              style={[
                styles.headerIconBtn,
                {
                  backgroundColor: handsFree ? colors.accentSoft : colors.surface,
                  borderWidth: handsFree ? 1 : 0,
                  borderColor: handsFree ? colors.accent : 'transparent',
                },
              ]}
            >
              <Ionicons
                name={handsFree ? 'repeat' : 'repeat-outline'}
                size={18}
                color={handsFree ? colors.accent : colors.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                hapticSelection();
                setShowCaptions((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityLabel={showCaptions ? 'Hide captions' : 'Show captions'}
              style={[
                styles.headerIconBtn,
                {
                  backgroundColor: showCaptions ? colors.accentSoft : colors.surface,
                },
              ]}
            >
              <Ionicons
                name={showCaptions ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'}
                size={19}
                color={showCaptions ? colors.accent : colors.textSecondary}
              />
            </Pressable>

            <Pressable
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel="End voice session"
              style={[styles.headerIconBtn, { backgroundColor: colors.surface }]}
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>
        </View>

        {/* Center Orb or Permission Recovery Card */}
        {permissionDenied ? (
          <View style={styles.permissionWrap}>
            <View style={[styles.permIconCircle, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="mic-outline" size={42} color={colors.accent} />
            </View>
            <Text style={[styles.permTitle, { color: colors.text }]}>
              Allow Microphone Access
            </Text>
            <Text style={[styles.permBody, { color: colors.textSecondary }]}>
              VANI needs microphone permission so you can have live spoken conversations.
              {!canAskMicAgain
                ? ' Enable Microphone under Android App Settings → Permissions, then come right back.'
                : ''}
            </Text>
            <Pressable
              onPress={handleGrantMic}
              accessibilityRole="button"
              accessibilityLabel="Grant Microphone Access"
              style={({ pressed }) => [
                styles.permBtn,
                { backgroundColor: colors.accent },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons
                name={canAskMicAgain ? 'mic' : 'settings-outline'}
                size={19}
                color="#FFFFFF"
              />
              <Text style={styles.permBtnText}>
                {canAskMicAgain ? 'Grant Microphone Access' : 'Open App Settings'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.orbSection}>
            <View style={styles.orbWrap}>
              <Animated.View
                style={[
                  styles.ring,
                  { borderColor: orbColor, backgroundColor: `${orbColor}20` },
                  ringStyle,
                ]}
              />
              <Pressable
                onPress={handlePrimaryPress}
                disabled={phase === 'thinking'}
                accessibilityRole="button"
                accessibilityLabel={getVoicePhaseLabel(phase, muted)}
              >
                <Animated.View
                  style={[
                    styles.orb,
                    { backgroundColor: orbColor, shadowColor: orbColor },
                    orbStyle,
                  ]}
                >
                  {phase === 'thinking' ? (
                    <ActivityIndicator size="large" color="#FFFFFF" />
                  ) : (
                    <Ionicons
                      name={
                        phase === 'listening'
                          ? 'stop'
                          : phase === 'speaking'
                            ? 'volume-high'
                            : 'mic'
                      }
                      size={44}
                      color="#FFFFFF"
                    />
                  )}
                </Animated.View>
              </Pressable>
            </View>

            <View style={styles.phaseMeta}>
              <Text style={[styles.phaseTitle, { color: colors.text }]}>
                {phase === 'listening' && !muted
                  ? 'Listening… Tap Done when finished'
                  : phase === 'speaking'
                    ? 'Speaking… Tap to interrupt'
                    : getVoicePhaseLabel(phase, muted)}
              </Text>
              {phase === 'listening' && !muted ? (
                <Text style={[styles.timerText, { color: colors.accent }]}>
                  {formatRecordingDuration(recorderState?.durationMillis || 0)}
                </Text>
              ) : null}
            </View>

            {errorText ? (
              <View
                style={[
                  styles.errorBox,
                  { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
                ]}
              >
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {errorText}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {/* Toggleable live captions */}
        {!permissionDenied && showCaptions ? (
          <ScrollView
            style={styles.captionsScroll}
            contentContainerStyle={styles.captionsContent}
            showsVerticalScrollIndicator={false}
          >
            {userCaption ? (
              <View
                style={[
                  styles.captionCard,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                ]}
              >
                <Text style={[styles.captionLabel, { color: colors.textMuted }]}>You</Text>
                <Text style={[styles.userCaption, { color: colors.textSecondary }]}>
                  {userCaption}
                </Text>
              </View>
            ) : null}
            {assistantCaption ? (
              <View
                style={[
                  styles.captionCard,
                  { backgroundColor: colors.accentSoft, borderColor: `${colors.accent}33` },
                ]}
              >
                <Text style={[styles.captionLabel, { color: colors.accent }]}>VANI</Text>
                <Text style={[styles.assistantCaption, { color: colors.text }]}>
                  {assistantCaption}
                </Text>
              </View>
            ) : null}
          </ScrollView>
        ) : (
          <View style={styles.flexSpacer} />
        )}

        {/* Bottom Android Controls */}
        <View style={styles.controls}>
          <Pressable
            onPress={() => {
              hapticSelection();
              if (phase === 'listening') {
                void stopAndProcess();
              }
              setMuted((prev) => !prev);
            }}
            disabled={permissionDenied}
            accessibilityRole="button"
            accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
            style={[
              styles.secondaryControl,
              {
                backgroundColor: muted ? colors.dangerSoft : colors.surface,
                borderColor: muted ? colors.danger : colors.border,
                opacity: permissionDenied ? 0.4 : 1,
              },
            ]}
          >
            <Ionicons
              name={muted ? 'mic-off' : 'mic-outline'}
              size={24}
              color={muted ? colors.danger : colors.text}
            />
          </Pressable>

          <Pressable
            onPress={handlePrimaryPress}
            disabled={phase === 'thinking' || muted}
            accessibilityRole="button"
            accessibilityLabel={
              permissionDenied
                ? 'Grant microphone access'
                : phase === 'listening'
                  ? 'Send voice message'
                  : phase === 'speaking'
                    ? 'Interrupt response'
                    : 'Tap to speak'
            }
            style={[
              styles.primaryControl,
              {
                backgroundColor:
                  phase === 'listening' ? '#10A37F' : phase === 'speaking' ? '#F59E0B' : colors.accent,
                opacity: phase === 'thinking' || muted ? 0.45 : 1,
              },
            ]}
          >
            <Ionicons
              name={
                phase === 'listening'
                  ? 'arrow-up'
                  : phase === 'speaking'
                    ? 'hand-left-outline'
                    : 'mic'
              }
              size={28}
              color="#FFFFFF"
            />
          </Pressable>

          <Pressable
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="End session"
            style={[
              styles.secondaryControl,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}
          >
            <Ionicons name="call" size={24} color={colors.danger} />
          </Pressable>
        </View>
      </View>

      {/* Voice Picker Modal */}
      <Modal
        visible={voicePickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setVoicePickerOpen(false)}
      >
        <Pressable
          style={[styles.sheetScrim, { backgroundColor: colors.scrim }]}
          onPress={() => setVoicePickerOpen(false)}
        >
          <Pressable
            style={[
              styles.sheetCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderSubtle,
                paddingBottom: Math.max(insets.bottom, spacing.lg),
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>
                Choose Voice
              </Text>
              <Pressable onPress={() => setVoicePickerOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>
            {voices.map((v) => {
              const active = v.id === selectedVoiceId;
              return (
                <Pressable
                  key={v.id}
                  onPress={() => {
                    hapticSelection();
                    setSelectedVoiceId(v.id);
                    void setTtsVoiceId(v.id);
                    setVoicePickerOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.voiceRow,
                    active && { backgroundColor: colors.accentSoft },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.voiceName, { color: colors.text }]}>{v.name}</Text>
                    <Text style={[styles.voiceMeta, { color: colors.textMuted }]}>
                      {v.gender} • {v.style}
                    </Text>
                  </View>
                  {active ? (
                    <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
                  ) : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  voicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  headerIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    gap: spacing.md,
  },
  permIconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  permTitle: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  permBody: {
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 300,
  },
  permBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 50,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    marginTop: spacing.sm,
  },
  permBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  orbSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xxl,
    gap: spacing.lg,
  },
  orbWrap: {
    width: 216,
    height: 216,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 152,
    height: 152,
    borderRadius: 76,
    borderWidth: 2,
  },
  orb: {
    width: 128,
    height: 128,
    borderRadius: 64,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 12,
    shadowOpacity: 0.45,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  phaseMeta: {
    alignItems: 'center',
    gap: 6,
  },
  phaseTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  timerText: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  errorBox: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    maxWidth: 320,
  },
  errorText: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
  },
  captionsScroll: {
    flex: 1,
    marginVertical: spacing.md,
  },
  captionsContent: {
    gap: spacing.sm + 2,
    paddingHorizontal: 2,
  },
  captionCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 4,
    gap: 4,
  },
  captionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  userCaption: {
    fontSize: 14.5,
    lineHeight: 20,
  },
  assistantCaption: {
    fontSize: 15.5,
    lineHeight: 22,
    fontWeight: '500',
  },
  flexSpacer: {
    flex: 1,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingTop: spacing.md,
  },
  secondaryControl: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryControl: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  sheetScrim: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    gap: spacing.sm,
  },
  voiceName: {
    fontSize: 15,
    fontWeight: '600',
  },
  voiceMeta: {
    fontSize: 12.5,
    textTransform: 'capitalize',
    marginTop: 2,
  },
});
