import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { MarkdownText } from './MarkdownText';
import { extractReasoningBlock } from '../lib/markdownParser';
import {
  formatFileSize,
  isImageAttachment,
  resolveAttachmentImageUrl,
} from '../lib/attachments';
import { hapticLight, hapticSelection, hapticSuccess } from '../lib/haptics';
import { useTheme } from '../theme/ThemeProvider';
import { useToast } from '../context/ToastContext';
import { radius, spacing } from '../theme/colors';
import type { ChatMessage, ImagePreviewItem, MessageAttachment } from '../types/api';

function ThinkingIndicator({ label = 'Thinking…' }: { label?: string }) {
  const { colors } = useTheme();
  const a1 = useRef(new Animated.Value(0.28)).current;
  const a2 = useRef(new Animated.Value(0.28)).current;
  const a3 = useRef(new Animated.Value(0.28)).current;

  useEffect(() => {
    const pulse = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, { toValue: 1, duration: 360, useNativeDriver: true }),
          Animated.timing(val, { toValue: 0.28, duration: 360, useNativeDriver: true }),
        ])
      );
    const loops = [pulse(a1, 0), pulse(a2, 160), pulse(a3, 320)];
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [a1, a2, a3]);

  return (
    <View style={styles.thinkingRow}>
      <View style={styles.dotsRow}>
        {[a1, a2, a3].map((opacity, i) => (
          <Animated.View
            key={i}
            style={[styles.dot, { backgroundColor: colors.accent, opacity }]}
          />
        ))}
      </View>
      <Text style={[styles.thinkingText, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

function StreamingCursor() {
  const { colors } = useTheme();
  const pulse = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 420, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.25, duration: 420, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View
      style={[
        styles.cursorPill,
        { backgroundColor: colors.accent, opacity: pulse },
      ]}
    />
  );
}

function ReasoningAccordion({
  reasoning,
  isThinkingOpen,
}: {
  reasoning: string;
  isThinkingOpen: boolean;
}) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(isThinkingOpen);

  return (
    <View
      style={[
        styles.reasoningCard,
        { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
      ]}
    >
      <Pressable
        onPress={() => {
          hapticSelection();
          setExpanded((v) => !v);
        }}
        style={styles.reasoningHeader}
        accessibilityRole="button"
        accessibilityLabel="Toggle reasoning details"
      >
        <Ionicons
          name="bulb-outline"
          size={15}
          color={isThinkingOpen ? colors.accent : colors.textSecondary}
        />
        <Text
          style={[
            styles.reasoningLabel,
            { color: isThinkingOpen ? colors.accent : colors.textSecondary },
          ]}
        >
          {isThinkingOpen ? 'Thinking…' : 'Thought process'}
        </Text>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={15}
          color={colors.textMuted}
        />
      </Pressable>
      {expanded ? (
        <Text
          selectable
          style={[styles.reasoningBody, { color: colors.textSecondary }]}
        >
          {reasoning}
        </Text>
      ) : null}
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
          borderColor: colors.borderSubtle,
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
        { backgroundColor: colors.surfaceVariant, borderColor: colors.borderSubtle },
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
  compact = false,
  showModelBadge = true,
  apiBaseUrl,
  authToken,
  onRegenerate,
  onToggleSpeak,
  onOpenImage,
  onLongPressUserMessage,
}: {
  message: ChatMessage;
  isLastAssistant: boolean;
  isBusy: boolean;
  isSpeaking: boolean;
  compact?: boolean;
  showModelBadge?: boolean;
  apiBaseUrl: string;
  authToken: string | null;
  onRegenerate: () => void;
  onToggleSpeak: (message: ChatMessage) => void;
  onOpenImage: (preview: ImagePreviewItem) => void;
  onLongPressUserMessage?: (message: ChatMessage) => void;
}) {
  const { colors, fontScale } = useTheme();
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const parsedContent = useMemo(
    () => extractReasoningBlock(message.content || ''),
    [message.content]
  );

  const reasoningText = message.reasoning || parsedContent.reasoning;
  const displayAnswer = message.reasoning ? message.content : parsedContent.answer;

  const handleCopy = async () => {
    const text = (displayAnswer || message.content || '').trim();
    if (!text) return;
    await Clipboard.setStringAsync(text);
    hapticSuccess();
    setCopied(true);
    showToast('Copied to clipboard', 'success');
    setTimeout(() => setCopied(false), 1600);
  };

  const handleShare = async () => {
    const text = (displayAnswer || message.content || '').trim();
    if (!text) return;
    hapticLight();
    try {
      await Share.share({ message: text });
    } catch {
      /* user cancelled or unavailable */
    }
  };

  const attachments = message.attachments || [];
  const imageAtts = attachments.filter(isImageAttachment);
  const fileAtts = attachments.filter((a) => !isImageAttachment(a));

  if (message.role === 'user') {
    return (
      <View style={[styles.userRow, compact && { marginBottom: spacing.md }]}>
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
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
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
              hapticLight();
              if (onLongPressUserMessage) {
                onLongPressUserMessage(message);
              } else {
                void handleCopy();
              }
            }}
            style={({ pressed }) => [
              styles.userBubble,
              {
                backgroundColor: colors.userBubble,
                borderColor: colors.userBubbleBorder,
              },
              pressed && { opacity: 0.88 },
            ]}
          >
            <Text
              selectable
              style={[
                styles.userText,
                {
                  color: colors.userBubbleText,
                  fontSize: 15.5 * fontScale,
                  lineHeight: 22 * fontScale,
                },
              ]}
            >
              {message.content}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <View style={[styles.assistantRow, compact && { marginBottom: spacing.lg }]}>
      {/* Clean editorial header — no heavy box around response */}
      <View style={styles.assistantHeader}>
        <View style={[styles.avatar, { backgroundColor: colors.accentSoft }]}>
          <Ionicons name="sparkles" size={13} color={colors.accent} />
        </View>
        <Text style={[styles.brandLabel, { color: colors.text }]}>VANI</Text>
        {showModelBadge && message.meta?.model ? (
          <View
            style={[
              styles.modelBadge,
              { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={[styles.modelTag, { color: colors.textSecondary }]} numberOfLines={1}>
              {message.meta.model}
            </Text>
          </View>
        ) : null}
      </View>

      {reasoningText ? (
        <ReasoningAccordion
          reasoning={reasoningText}
          isThinkingOpen={parsedContent.isThinkingOpen && Boolean(message.isStreaming)}
        />
      ) : null}

      {message.imageToolStatus ? (
        <ImageShimmerCard label={message.imageToolStatus} />
      ) : message.toolStatus ? (
        <View
          style={[
            styles.toolChip,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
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

      {displayAnswer ? (
        <MarkdownText content={displayAnswer} />
      ) : message.isStreaming && !message.imageToolStatus && !reasoningText ? (
        <ThinkingIndicator label={message.toolStatus ? message.toolStatus : 'Thinking…'} />
      ) : null}

      {message.isStreaming && displayAnswer ? (
        <View style={styles.streamTail}>
          <StreamingCursor />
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

      {!message.isStreaming &&
      (displayAnswer || message.content || message.error || imageAtts.length > 0) ? (
        <View style={styles.actionsRow}>
          {displayAnswer || message.content ? (
            <>
              <Pressable
                onPress={() => {
                  void handleCopy();
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Copy response"
                style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.65 }]}
              >
                <Ionicons
                  name={copied ? 'checkmark' : 'copy-outline'}
                  size={17}
                  color={copied ? colors.success : colors.textMuted}
                />
              </Pressable>

              {isLastAssistant && !isBusy ? (
                <Pressable
                  onPress={() => {
                    hapticLight();
                    onRegenerate();
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Regenerate response"
                  style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.65 }]}
                >
                  <Ionicons name="refresh-outline" size={18} color={colors.textMuted} />
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => {
                  hapticLight();
                  onToggleSpeak(message);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={isSpeaking ? 'Stop reading' : 'Read aloud'}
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
                  void handleShare();
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Share response"
                style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.65 }]}
              >
                <Ionicons name="share-social-outline" size={17} color={colors.textMuted} />
              </Pressable>
            </>
          ) : isLastAssistant && !isBusy ? (
            <Pressable
              onPress={() => {
                hapticLight();
                onRegenerate();
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Regenerate response"
              style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.65 }]}
            >
              <Ionicons name="refresh-outline" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  userRow: {
    alignItems: 'flex-end',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg + 2,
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
    borderRadius: 22,
    borderBottomRightRadius: 6,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md - 1,
  },
  userText: {
    fontSize: 15.5,
    lineHeight: 22,
  },
  assistantRow: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.xl + 2,
  },
  assistantHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm + 2,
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
    letterSpacing: 0.3,
  },
  modelBadge: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    maxWidth: '64%',
  },
  modelTag: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  reasoningCard: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm + 2,
  },
  reasoningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  reasoningLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  reasoningBody: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: spacing.sm,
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
  thinkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs + 2,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  thinkingText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  streamTail: {
    marginTop: spacing.xs,
  },
  cursorPill: {
    width: 9,
    height: 15,
    borderRadius: 3,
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
    gap: 2,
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
