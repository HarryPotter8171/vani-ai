import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ApiError,
  createVoiceSession,
  deleteVoiceSession,
  interruptVoiceSession,
  streamChat,
  synthesizeVoiceTts,
  transcribeVoiceAudio,
  type StreamHandle,
} from '../lib/apiClient';
import { playBase64Audio, stopActiveAudio } from '../lib/ttsPlayer';
import { formatVoiceError, getVoicePhaseLabel, stripMarkdownForSpeech } from '../lib/voiceHelpers';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';
import type { VoicePhase } from '../types/api';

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
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [muted, setMuted] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [userCaption, setUserCaption] = useState('');
  const [assistantCaption, setAssistantCaption] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const streamRef = useRef<StreamHandle | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const activeChatIdRef = useRef<string | null>(chatId);
  const historyRef = useRef(existingMessages);
  const isRecordingRef = useRef(false);
  const isOpenRef = useRef(visible);

  useEffect(() => {
    activeChatIdRef.current = chatId;
  }, [chatId]);

  useEffect(() => {
    historyRef.current = existingMessages;
  }, [existingMessages]);

  useEffect(() => {
    isOpenRef.current = visible;
  }, [visible]);

  // Animated orb & ripple ring
  const orbScale = useSharedValue(1);
  const ringScale = useSharedValue(1);
  const ringOpacity = useSharedValue(0.2);

  useEffect(() => {
    if (phase === 'listening' && !muted) {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.14, { duration: 680, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.96, { duration: 680, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
      ringScale.value = withRepeat(
        withSequence(withTiming(1.5, { duration: 1100 }), withTiming(1, { duration: 0 })),
        -1
      );
      ringOpacity.value = withRepeat(
        withSequence(withTiming(0, { duration: 1100 }), withTiming(0.42, { duration: 0 })),
        -1
      );
    } else if (phase === 'speaking') {
      orbScale.value = withRepeat(
        withSequence(
          withTiming(1.2, { duration: 420, easing: Easing.inOut(Easing.ease) }),
          withTiming(1.0, { duration: 420, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
      ringScale.value = withRepeat(
        withSequence(withTiming(1.38, { duration: 840 }), withTiming(1.05, { duration: 840 })),
        -1,
        true
      );
      ringOpacity.value = withTiming(0.32);
    } else if (phase === 'thinking') {
      orbScale.value = withRepeat(
        withSequence(withTiming(1.06, { duration: 550 }), withTiming(0.94, { duration: 550 })),
        -1,
        true
      );
      ringScale.value = withTiming(1.18);
      ringOpacity.value = withTiming(0.25);
    } else {
      orbScale.value = withTiming(1, { duration: 240 });
      ringScale.value = withTiming(1, { duration: 240 });
      ringOpacity.value = withTiming(0.12, { duration: 240 });
    }
  }, [phase, muted, orbScale, ringScale, ringOpacity]);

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

  useEffect(() => {
    if (!visible) {
      void cleanupSession();
      setPhase('idle');
      setMuted(false);
      setUserCaption('');
      setAssistantCaption('');
      setErrorText(null);
      return;
    }

    if (!token) return;
    let cancelled = false;

    const init = async () => {
      setErrorText(null);
      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          if (!cancelled) {
            setErrorText('Microphone permission is required for voice mode.');
            setPhase('error');
          }
          return;
        }
        const created = await createVoiceSession(apiBaseUrl, token, {
          chatId: activeChatIdRef.current,
          mode: 'push-to-talk',
        });
        if (cancelled) {
          if (created.session?.id) {
            void deleteVoiceSession(apiBaseUrl, token, created.session.id).catch(() => {});
          }
          return;
        }
        sessionIdRef.current = created.session.id;
        setSessionId(created.session.id);
        setPhase('idle');
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          await onUnauthorized();
          onClose();
          return;
        }
        setErrorText(formatVoiceError(err));
        setPhase('error');
      }
    };

    void init();

    return () => {
      cancelled = true;
    };
  }, [visible, token, apiBaseUrl, cleanupSession, onClose, onUnauthorized]);

  useEffect(() => {
    return () => {
      void cleanupSession();
    };
  }, [cleanupSession]);

  const handleInterrupt = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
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
    if (phase === 'speaking') handleInterrupt();
    setErrorText(null);
    setUserCaption('');
    setAssistantCaption('');

    try {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      isRecordingRef.current = true;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setPhase('listening');
    } catch (err) {
      isRecordingRef.current = false;
      setErrorText(formatVoiceError(err));
      setPhase('error');
    }
  }, [token, muted, phase, handleInterrupt, recorder]);

  const stopAndProcess = useCallback(async () => {
    if (!isRecordingRef.current || !token) return;
    isRecordingRef.current = false;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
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
      setErrorText('No audio captured. Please try speaking again.');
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
      setErrorText('I could not hear anything clearly. Try again.');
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

    const handle = streamChat({
      baseUrl: apiBaseUrl,
      token,
      messages: history,
      chatId: activeChatIdRef.current,
      model: modelKey,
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
            });
            if (!isOpenRef.current) return;
            setPhase('speaking');
            await playBase64Audio(
              tts.audioBase64,
              tts.mimeType,
              tts.format,
              'voice-mode',
              () => {
                if (isOpenRef.current) setPhase('idle');
              }
            );
          } catch (err) {
            if (!isOpenRef.current) return;
            // Reply text is already shown and saved in chat; surface TTS issue softly.
            setErrorText(formatVoiceError(err));
            setPhase('idle');
          }
        })();
      },
    });

    streamRef.current = handle;
  }, [apiBaseUrl, token, modelKey, recorder, onClose, onTurnComplete, onUnauthorized]);

  const handlePrimaryPress = () => {
    if (phase === 'listening') {
      void stopAndProcess();
    } else if (phase === 'speaking') {
      handleInterrupt();
    } else if (phase === 'idle') {
      void startListening();
    }
  };

  const handleClose = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    void cleanupSession();
    onClose();
  };

  const orbColor =
    phase === 'listening'
      ? colors.accent
      : phase === 'speaking'
      ? '#3DDC97'
      : phase === 'thinking'
      ? '#8B5CF6'
      : phase === 'error'
      ? colors.danger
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
          <View style={[styles.statusBadge, { backgroundColor: colors.surface }]}>
            <View style={[styles.statusDot, { backgroundColor: orbColor }]} />
            <Text style={[styles.statusText, { color: colors.text }]}>
              {sessionId ? 'Voice Mode' : phase === 'error' ? 'Unavailable' : 'Connecting…'}
            </Text>
          </View>
          <Pressable
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="End voice session"
            style={[styles.headerClose, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="close" size={22} color={colors.text} />
          </Pressable>
        </View>

        {/* Animated Orb */}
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
              disabled={phase === 'thinking' || phase === 'error'}
              accessibilityRole="button"
              accessibilityLabel={getVoicePhaseLabel(phase, muted)}
            >
              <Animated.View
                style={[styles.orb, { backgroundColor: orbColor }, orbStyle]}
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
                        : phase === 'error'
                        ? 'alert'
                        : 'mic'
                    }
                    size={42}
                    color="#FFFFFF"
                  />
                )}
              </Animated.View>
            </Pressable>
          </View>

          <Text style={[styles.phaseTitle, { color: colors.text }]}>
            {getVoicePhaseLabel(phase, muted)}
          </Text>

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

        {/* Live captions */}
        <ScrollView
          style={styles.captionsScroll}
          contentContainerStyle={styles.captionsContent}
          showsVerticalScrollIndicator={false}
        >
          {userCaption ? (
            <Text style={[styles.userCaption, { color: colors.textSecondary }]}>
              “{userCaption}”
            </Text>
          ) : null}
          {assistantCaption ? (
            <Text style={[styles.assistantCaption, { color: colors.text }]}>
              {assistantCaption}
            </Text>
          ) : null}
        </ScrollView>

        {/* Bottom Android Controls */}
        <View style={styles.controls}>
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              if (phase === 'listening') {
                void stopAndProcess();
              }
              setMuted((prev) => !prev);
            }}
            accessibilityRole="button"
            accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
            style={[
              styles.secondaryControl,
              {
                backgroundColor: muted ? colors.dangerSoft : colors.surface,
                borderColor: muted ? colors.danger : colors.border,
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
            disabled={phase === 'thinking' || phase === 'error' || muted}
            accessibilityRole="button"
            accessibilityLabel={phase === 'listening' ? 'Stop speaking' : 'Tap to talk'}
            style={[
              styles.primaryControl,
              {
                backgroundColor:
                  phase === 'listening' ? colors.danger : colors.accent,
                opacity: phase === 'thinking' || phase === 'error' || muted ? 0.45 : 1,
              },
            ]}
          >
            <Ionicons
              name={
                phase === 'listening'
                  ? 'stop'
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
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm,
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
  headerClose: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: spacing.xxl * 1.4,
    gap: spacing.xl,
  },
  orbWrap: {
    width: 210,
    height: 210,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 148,
    height: 148,
    borderRadius: 74,
    borderWidth: 2,
  },
  orb: {
    width: 126,
    height: 126,
    borderRadius: 63,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 12,
    shadowColor: '#7C6BFF',
    shadowOpacity: 0.45,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
  },
  phaseTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.2,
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
    marginVertical: spacing.lg,
  },
  captionsContent: {
    gap: spacing.md,
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  userCaption: {
    fontSize: 15,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  assistantCaption: {
    fontSize: 16.5,
    lineHeight: 24,
    textAlign: 'center',
    fontWeight: '500',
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
});
