import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { MarkdownText } from './MarkdownText';
import { useTheme } from '../theme/ThemeProvider';
import { useToast } from '../context/ToastContext';
import { radius, spacing } from '../theme/colors';
import type { ChatMessage } from '../types/api';

function TypingDots() {
  const { colors } = useTheme();
  const a1 = useRef(new Animated.Value(0.3)).current;
  const a2 = useRef(new Animated.Value(0.3)).current;
  const a3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const pulse = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, { toValue: 1, duration: 360, useNativeDriver: true }),
          Animated.timing(val, { toValue: 0.3, duration: 360, useNativeDriver: true }),
        ])
      );
    const loops = [pulse(a1, 0), pulse(a2, 160), pulse(a3, 320)];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [a1, a2, a3]);

  return (
    <View style={styles.dotsRow}>
      {[a1, a2, a3].map((opacity, i) => (
        <Animated.View
          key={i}
          style={[styles.dot, { backgroundColor: colors.accent, opacity }]}
        />
      ))}
    </View>
  );
}

export const MessageRow = React.memo(function MessageRow({
  message,
  isLastAssistant,
  isBusy,
  onRegenerate,
}: {
  message: ChatMessage;
  isLastAssistant: boolean;
  isBusy: boolean;
  onRegenerate: () => void;
}) {
  const { colors } = useTheme();
  const { showToast } = useToast();

  const handleCopy = async () => {
    if (!message.content.trim()) return;
    await Clipboard.setStringAsync(message.content);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    showToast('Copied to clipboard', 'success');
  };

  if (message.role === 'user') {
    return (
      <View style={styles.userRow}>
        <Pressable
          onLongPress={() => {
            void handleCopy();
          }}
          style={[styles.userBubble, { backgroundColor: colors.userBubble }]}
        >
          <Text selectable style={[styles.userText, { color: colors.userBubbleText }]}>
            {message.content}
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Pressable
      onLongPress={() => {
        void handleCopy();
      }}
      style={styles.assistantRow}
    >
      <View style={styles.assistantHeader}>
        <View style={[styles.avatar, { backgroundColor: colors.accentSoft }]}>
          <Ionicons name="sparkles" size={14} color={colors.accent} />
        </View>
        <Text style={[styles.brandLabel, { color: colors.text }]}>VANI</Text>
        {message.meta?.model ? (
          <Text style={[styles.modelTag, { color: colors.textMuted }]} numberOfLines={1}>
            · {message.meta.model}
          </Text>
        ) : null}
      </View>

      {message.toolStatus ? (
        <View
          style={[
            styles.toolChip,
            { backgroundColor: colors.surfaceVariant, borderColor: colors.borderSubtle },
          ]}
        >
          <Ionicons name="construct-outline" size={13} color={colors.accent} />
          <Text style={[styles.toolText, { color: colors.textSecondary }]}>
            {message.toolStatus}
          </Text>
        </View>
      ) : null}

      {message.content ? (
        <MarkdownText content={message.content} />
      ) : message.isStreaming ? (
        <TypingDots />
      ) : null}

      {message.isStreaming && message.content ? (
        <View style={styles.streamTail}>
          <View style={[styles.cursorDot, { backgroundColor: colors.accent }]} />
        </View>
      ) : null}

      {message.error ? (
        <View
          style={[
            styles.errorBanner,
            { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
          ]}
        >
          <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger }]}>{message.error}</Text>
        </View>
      ) : null}

      {!message.isStreaming && (message.content || message.error) ? (
        <View style={styles.actionsRow}>
          {message.content ? (
            <Pressable
              onPress={() => {
                void handleCopy();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Copy response"
              style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.65 }]}
            >
              <Ionicons name="copy-outline" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
          {isLastAssistant && !isBusy ? (
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onRegenerate();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Regenerate response"
              style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.65 }]}
            >
              <Ionicons name="refresh-outline" size={17} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  userRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  userBubble: {
    maxWidth: '82%',
    borderRadius: 20,
    borderBottomRightRadius: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md - 1,
  },
  userText: {
    fontSize: 15.5,
    lineHeight: 22,
  },
  assistantRow: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.xl,
  },
  assistantHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  modelTag: {
    fontSize: 12,
    flexShrink: 1,
  },
  toolChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    marginBottom: spacing.sm,
  },
  toolText: {
    fontSize: 12,
    fontWeight: '500',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  streamTail: {
    marginTop: spacing.xs,
  },
  cursorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginTop: spacing.sm,
  },
  errorText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    marginLeft: -spacing.sm,
  },
  actionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
