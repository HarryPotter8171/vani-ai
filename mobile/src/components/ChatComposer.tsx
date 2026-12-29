import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

export type ChatComposerInputRef = React.ComponentRef<typeof TextInput>;
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatFileSize, isImageAttachment } from '../lib/attachments';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';
import type { PendingAttachment } from '../types/api';

interface ChatComposerProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  onAttachPress: () => void;
  onVoicePress: () => void;
  isStreaming: boolean;
  keyboardOpen: boolean;
  attachments: PendingAttachment[];
  authToken: string | null;
  onRemoveAttachment: (localId: string) => void;
  onRetryAttachment: (localId: string) => void;
  inputRef?: React.RefObject<ChatComposerInputRef | null>;
}

export function ChatComposer({
  value,
  onChangeText,
  onSend,
  onStop,
  onAttachPress,
  onVoicePress,
  isStreaming,
  keyboardOpen,
  attachments,
  authToken,
  onRemoveAttachment,
  onRetryAttachment,
  inputRef,
}: ChatComposerProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const hasUploading = attachments.some((a) => a.status === 'uploading');
  const hasReady = attachments.some((a) => a.status === 'ready');
  const canSend = !hasUploading && (value.trim().length > 0 || hasReady);

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: colors.background,
          borderTopColor: colors.borderSubtle,
          paddingBottom: keyboardOpen
            ? spacing.sm
            : Math.max(insets.bottom, spacing.md),
        },
      ]}
    >
      {attachments.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.previewStrip}
          keyboardShouldPersistTaps="handled"
        >
          {attachments.map((att) => {
            const isImg = isImageAttachment(att);
            const imgSource =
              att.isRemoteRef && authToken
                ? { uri: att.uri, headers: { Authorization: `Bearer ${authToken}` } }
                : { uri: att.uri };

            return (
              <View
                key={att.localId}
                style={[
                  isImg ? styles.thumbCard : styles.fileChip,
                  {
                    backgroundColor: colors.surface,
                    borderColor: att.status === 'error' ? colors.danger : colors.border,
                  },
                ]}
              >
                {isImg ? (
                  <Image
                    source={imgSource}
                    style={styles.thumbImg}
                    contentFit="cover"
                  />
                ) : (
                  <View style={styles.fileChipInner}>
                    <View
                      style={[
                        styles.fileIconBox,
                        { backgroundColor: colors.accentSoft },
                      ]}
                    >
                      <Ionicons
                        name="document-text-outline"
                        size={18}
                        color={colors.accent}
                      />
                    </View>
                    <View style={styles.fileMeta}>
                      <Text
                        style={[styles.fileName, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {att.name}
                      </Text>
                      <Text
                        style={[
                          styles.fileSub,
                          {
                            color:
                              att.status === 'error'
                                ? colors.danger
                                : colors.textMuted,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {att.status === 'uploading'
                          ? 'Uploading…'
                          : att.status === 'error'
                          ? 'Tap to retry'
                          : formatFileSize(att.size) || att.kind.toUpperCase()}
                      </Text>
                    </View>
                  </View>
                )}

                {att.status === 'uploading' ? (
                  <View style={styles.overlay}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  </View>
                ) : att.status === 'error' ? (
                  <Pressable
                    onPress={() => onRetryAttachment(att.localId)}
                    style={[styles.overlay, { backgroundColor: 'rgba(180,35,35,0.68)' }]}
                    accessibilityRole="button"
                    accessibilityLabel="Retry upload"
                  >
                    <Ionicons name="refresh" size={18} color="#FFFFFF" />
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    onRemoveAttachment(att.localId);
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${att.name}`}
                  style={[styles.removeBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
                >
                  <Ionicons name="close" size={13} color={colors.text} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      <View
        style={[
          styles.pill,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onAttachPress();
          }}
          accessibilityRole="button"
          accessibilityLabel="Add attachment"
          style={({ pressed }) => [
            styles.iconButton,
            { backgroundColor: colors.surfaceVariant },
            pressed && { opacity: 0.75 },
          ]}
        >
          <Ionicons name="add" size={22} color={colors.textSecondary} />
        </Pressable>

        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={hasReady && attachments.some((a) => a.isRemoteRef) ? 'Describe how to edit this image…' : 'Message VANI…'}
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={12000}
          textAlignVertical="center"
          style={[styles.input, { color: colors.text }]}
        />

        {isStreaming ? (
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onStop();
            }}
            accessibilityRole="button"
            accessibilityLabel="Stop generation"
            style={({ pressed }) => [
              styles.sendButton,
              { backgroundColor: colors.text },
              pressed && { opacity: 0.8 },
            ]}
          >
            <View style={[styles.stopSquare, { backgroundColor: colors.background }]} />
          </Pressable>
        ) : !canSend && !hasUploading ? (
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onVoicePress();
            }}
            accessibilityRole="button"
            accessibilityLabel="Open voice mode"
            style={({ pressed }) => [
              styles.sendButton,
              { backgroundColor: colors.accentSoft },
              pressed && { opacity: 0.78 },
            ]}
          >
            <Ionicons name="mic-outline" size={21} color={colors.accent} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => {
              if (!canSend) return;
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onSend();
            }}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel="Send message"
            style={({ pressed }) => [
              styles.sendButton,
              {
                backgroundColor: canSend ? colors.accent : colors.surfaceVariant,
              },
              pressed && canSend && { opacity: 0.85 },
            ]}
          >
            {hasUploading ? (
              <ActivityIndicator size="small" color={colors.textMuted} />
            ) : (
              <Ionicons
                name="arrow-up"
                size={20}
                color={canSend ? colors.accentText : colors.textMuted}
              />
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  previewStrip: {
    gap: spacing.sm,
    paddingBottom: spacing.sm,
    paddingTop: 4,
    paddingRight: spacing.sm,
  },
  thumbCard: {
    width: 68,
    height: 68,
    borderRadius: radius.md,
    borderWidth: 1,
    position: 'relative',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    borderRadius: radius.md - 1,
  },
  fileChip: {
    height: 68,
    maxWidth: 210,
    borderRadius: radius.md,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm + 2,
    position: 'relative',
  },
  fileChipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  fileIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileMeta: {
    flexShrink: 1,
    maxWidth: 136,
  },
  fileName: {
    fontSize: 13,
    fontWeight: '600',
  },
  fileSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.md - 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 28,
    borderWidth: 1,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: spacing.xs + 2,
    gap: spacing.xs + 2,
    minHeight: 54,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    fontSize: 15.5,
    lineHeight: 22,
    maxHeight: 140,
    minHeight: 40,
    paddingTop: 9,
    paddingBottom: 9,
    paddingHorizontal: spacing.xs,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopSquare: {
    width: 13,
    height: 13,
    borderRadius: 3,
  },
});
