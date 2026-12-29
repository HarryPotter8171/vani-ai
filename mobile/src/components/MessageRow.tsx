import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { MarkdownText } from './MarkdownText';
import {
  formatFileSize,
  isImageAttachment,
  resolveAttachmentImageUrl,
} from '../lib/attachments';
import { useTheme } from '../theme/ThemeProvider';
import { useToast } from '../context/ToastContext';
import { radius, spacing } from '../theme/colors';
import type { ChatMessage, ImagePreviewItem, MessageAttachment } from '../types/api';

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

function ImageShimmerCard({ label }: { label: string }) {
  const { colors } = useTheme();
  const shimmer = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 0.9, duration: 800, useNativeDriver: true }),
        Animated.timing(shimmer, { toValue: 0.45, duration: 800, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [shimmer]);

  return (
    <Animated.View
      style={[
        styles.imageShimmer,
        {
          backgroundColor: colors.surfaceVariant,
          borderColor: colors.border,
          opacity: shimmer,
        },
      ]}
    >
      <Ionicons name="color-wand-outline" size={28} color={colors.accent} />
      <Text style={[styles.imageShimmerLabel, { color: colors.textSecondary }]}>
        {label}
      </Text>
    </Animated.View>
  );
}

function AttachmentImageCard({
  attachment,
  apiBaseUrl,
  authToken,
  compact,
  onPress,
}: {
  attachment: MessageAttachment;
  apiBaseUrl: string;
  authToken: string | null;
  compact?: boolean;
  onPress: (preview: ImagePreviewItem) => void;
}) {
  const { colors } = useTheme();
  const resolved = resolveAttachmentImageUrl(attachment, apiBaseUrl);
  if (!resolved) return null;

  const source =
    resolved.needsAuth && authToken
      ? { uri: resolved.uri, headers: { Authorization: `Bearer ${authToken}` } }
      : { uri: resolved.uri };

  return (
    <Pressable
      onPress={() =>
        onPress({
          fileId: attachment.fileId || attachment.id,
          uri: attachment.localUri || attachment.imageUrl,
          dataBase64: attachment.dataBase64,
          mimeType: attachment.mimeType,
          name: attachment.name,
          size: attachment.size,
          prompt: attachment.prompt || attachment.name,
        })
      }
      style={({ pressed }) => [
        compact ? styles.userImageCard : styles.assistantImageCard,
        { backgroundColor: colors.surfaceVariant, borderColor: colors.border },
        pressed && { opacity: 0.88 },
      ]}
      accessibilityRole="imagebutton"
      accessibilityLabel={attachment.prompt || attachment.name || 'Open image'}
    >
      <Image
        source={source}
        contentFit="cover"
        transition={180}
        style={compact ? styles.userImage : styles.assistantImage}
      />
    </Pressable>
  );
}

export const MessageRow = React.memo(function MessageRow({
  message,
  isLastAssistant,
  isBusy,
  isSpeaking,
  apiBaseUrl,
  authToken,
  onRegenerate,
  onToggleSpeak,
  onOpenImage,
}: {
  message: ChatMessage;
  isLastAssistant: boolean;
  isBusy: boolean;
  isSpeaking: boolean;
  apiBaseUrl: string;
  authToken: string | null;
  onRegenerate: () => void;
  onToggleSpeak: (message: ChatMessage) => void;
  onOpenImage: (preview: ImagePreviewItem) => void;
}) {
  const { colors } = useTheme();
  const { showToast } = useToast();

  const handleCopy = async () => {
    if (!message.content.trim()) return;
    await Clipboard.setStringAsync(message.content);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    showToast('Copied to clipboard', 'success');
  };

  const attachments = message.attachments || [];
  const imageAtts = attachments.filter(isImageAttachment);
  const fileAtts = attachments.filter((a) => !isImageAttachment(a));

  if (message.role === 'user') {
    return (
      <View style={styles.userRow}>
        {imageAtts.length > 0 ? (
          <View style={styles.userImagesWrap}>
            {imageAtts.map((att, idx) => (
              <AttachmentImageCard
                key={att.fileId || att.id || `${idx}`}
                attachment={att}
                apiBaseUrl={apiBaseUrl}
                authToken={authToken}
                compact
                onPress={onOpenImage}
              />
            ))}
          </View>
        ) : null}

        {fileAtts.length > 0 ? (
          <View style={styles.userFilesWrap}>
            {fileAtts.map((att, idx) => (
              <View
                key={att.fileId || att.id || `${idx}`}
                style={[
                  styles.docChip,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Ionicons name="document-text-outline" size={16} color={colors.accent} />
                <Text style={[styles.docChipName, { color: colors.text }]} numberOfLines={1}>
                  {att.name || 'Document'}
                </Text>
                {att.size ? (
                  <Text style={[styles.docChipSize, { color: colors.textMuted }]}>
                    {formatFileSize(att.size)}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {message.content ? (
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
        ) : null}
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

      {message.imageToolStatus ? (
        <ImageShimmerCard label={message.imageToolStatus} />
      ) : message.toolStatus ? (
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

      {imageAtts.length > 0 ? (
        <View style={styles.assistantImagesWrap}>
          {imageAtts.map((att, idx) => (
            <AttachmentImageCard
              key={att.fileId || att.id || `${idx}`}
              attachment={att}
              apiBaseUrl={apiBaseUrl}
              authToken={authToken}
              onPress={onOpenImage}
            />
          ))}
        </View>
      ) : null}

      {message.content ? (
        <MarkdownText content={message.content} />
      ) : message.isStreaming && !message.imageToolStatus ? (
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

      {!message.isStreaming && (message.content || message.error || imageAtts.length > 0) ? (
        <View style={styles.actionsRow}>
          {message.content ? (
            <>
              <Pressable
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onToggleSpeak(message);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={isSpeaking ? 'Stop reading' : 'Listen to response'}
                style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.65 }]}
              >
                <Ionicons
                  name={isSpeaking ? 'stop-circle-outline' : 'volume-high-outline'}
                  size={18}
                  color={isSpeaking ? colors.accent : colors.textMuted}
                />
              </Pressable>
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
            </>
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
    alignItems: 'flex-end',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    gap: spacing.xs + 2,
  },
  userImagesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: spacing.xs + 2,
    maxWidth: '86%',
  },
  userImageCard: {
    width: 148,
    height: 148,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  userImage: {
    width: '100%',
    height: '100%',
  },
  userFilesWrap: {
    alignItems: 'flex-end',
    gap: spacing.xs,
    maxWidth: '84%',
  },
  docChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    maxWidth: '100%',
  },
  docChipName: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  docChipSize: {
    fontSize: 11.5,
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
  imageShimmer: {
    width: '100%',
    aspectRatio: 1,
    maxHeight: 300,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  imageShimmerLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  assistantImagesWrap: {
    gap: spacing.sm,
    marginBottom: spacing.sm + 2,
  },
  assistantImageCard: {
    width: '100%',
    aspectRatio: 1,
    maxHeight: 340,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  assistantImage: {
    width: '100%',
    height: '100%',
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
