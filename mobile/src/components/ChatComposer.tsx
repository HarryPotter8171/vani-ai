import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatFileSize, isImageAttachment } from '../lib/attachments';
import { hapticLight, hapticMedium, hapticSelection } from '../lib/haptics';
import { AI_MODES, getAiModeOption, type AiModeId } from '../lib/modes';
import { COMPOSER_MODES, type ComposerMode } from '../lib/uiHelpers';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';
import type { PendingAttachment } from '../types/api';

export type ChatComposerInputRef = React.ComponentRef<typeof TextInput>;

interface ChatComposerProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  onAttachPress: () => void;
  onVoicePress: () => void;
  modelLabel: string;
  onModelPress: () => void;
  aiMode?: AiModeId;
  onSelectAiMode?: (mode: AiModeId) => void;
  isStreaming: boolean;
  keyboardOpen: boolean;
  attachments: PendingAttachment[];
  authToken: string | null;
  activeMode: ComposerMode | null;
  onClearMode: () => void;
  sendOnEnter?: boolean;
  isEditingMessage?: boolean;
  onCancelEdit?: () => void;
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
  modelLabel,
  onModelPress,
  aiMode = 'default',
  onSelectAiMode,
  isStreaming,
  keyboardOpen,
  attachments,
  authToken,
  activeMode,
  onClearMode,
  sendOnEnter = false,
  isEditingMessage,
  onCancelEdit,
  onRemoveAttachment,
  onRetryAttachment,
  inputRef,
}: ChatComposerProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const activeAiMode = getAiModeOption(aiMode);
  const hasUploading = attachments.some((a) => a.status === 'uploading');
  const hasReady = attachments.some((a) => a.status === 'ready');
  const canSend = !hasUploading && (value.trim().length > 0 || hasReady);
  const modeMeta = activeMode ? COMPOSER_MODES[activeMode] : null;

  const placeholder = isEditingMessage
    ? 'Update your message…'
    : modeMeta
      ? modeMeta.placeholder
      : hasReady && attachments.some((a) => a.isRemoteRef)
        ? 'Describe how to edit this image…'
        : 'Ask VANI…';

  return (
    <View
      style={[
        styles.wrapper,
        {
          paddingBottom: keyboardOpen
            ? spacing.sm
            : Math.max(insets.bottom, spacing.md),
        },
      ]}
    >
      {/* Floating elevated pill container */}
      <View
        style={[
          styles.floatingCard,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: modeMeta ? `${modeMeta.accent}66` : colors.borderSubtle,
          },
        ]}
      >
        {/* Editing banner or Active Mode chips */}
        {isEditingMessage || modeMeta ? (
          <View style={styles.chipRow}>
            {isEditingMessage ? (
              <View
                style={[
                  styles.statusChip,
                  { backgroundColor: colors.accentSoft, borderColor: `${colors.accent}44` },
                ]}
              >
                <Ionicons name="pencil" size={12} color={colors.accent} />
                <Text style={[styles.statusChipText, { color: colors.accent }]}>
                  Editing message
                </Text>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    onCancelEdit?.();
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel edit"
                >
                  <Ionicons name="close" size={14} color={colors.accent} />
                </Pressable>
              </View>
            ) : null}

            {modeMeta ? (
              <View
                style={[
                  styles.statusChip,
                  {
                    backgroundColor: `${modeMeta.accent}1E`,
                    borderColor: `${modeMeta.accent}4D`,
                  },
                ]}
              >
                <Ionicons name={modeMeta.icon} size={13} color={modeMeta.accent} />
                <Text style={[styles.statusChipText, { color: modeMeta.accent }]}>
                  {modeMeta.label}
                </Text>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    onClearMode();
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${modeMeta.label}`}
                >
                  <Ionicons name="close" size={14} color={modeMeta.accent} />
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Attachment Preview Strip */}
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
                      borderColor:
                        att.status === 'error' ? colors.danger : colors.borderSubtle,
                    },
                  ]}
                >
                  {isImg ? (
                    <>
                      <Image source={imgSource} style={styles.thumbImg} contentFit="cover" />
                      {att.status === 'uploading' ? (
                        <View style={styles.overlay}>
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        </View>
                      ) : att.status === 'error' ? (
                        <Pressable
                          onPress={() => onRetryAttachment(att.localId)}
                          style={[styles.overlay, { backgroundColor: 'rgba(180,35,35,0.72)' }]}
                          accessibilityRole="button"
                          accessibilityLabel="Retry upload"
                        >
                          <Ionicons name="refresh" size={18} color="#FFFFFF" />
                        </Pressable>
                      ) : null}
                    </>
                  ) : (
                    <View style={styles.fileChipInner}>
                      <View
                        style={[
                          styles.fileIconBox,
                          {
                            backgroundColor:
                              att.status === 'error' ? colors.dangerSoft : colors.accentSoft,
                          },
                        ]}
                      >
                        <Ionicons
                          name="document-text-outline"
                          size={17}
                          color={att.status === 'error' ? colors.danger : colors.accent}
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
                      {att.status === 'uploading' ? (
                        <ActivityIndicator
                          size="small"
                          color={colors.accent}
                          style={styles.fileTrailing}
                        />
                      ) : att.status === 'error' ? (
                        <Pressable
                          onPress={() => onRetryAttachment(att.localId)}
                          hitSlop={6}
                          accessibilityRole="button"
                          accessibilityLabel={`Retry uploading ${att.name}`}
                          style={({ pressed }) => [
                            styles.fileRetryBtn,
                            {
                              backgroundColor: colors.danger,
                            },
                            pressed && { opacity: 0.8 },
                          ]}
                        >
                          <Ionicons name="refresh" size={14} color="#FFFFFF" />
                        </Pressable>
                      ) : null}
                    </View>
                  )}

                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      onRemoveAttachment(att.localId);
                    }}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${att.name}`}
                    style={[
                      styles.removeBtn,
                      {
                        backgroundColor: colors.surfaceVariant,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Ionicons name="close" size={13} color={colors.text} />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Gemini-style 2-row composer: full-width input above, controls + model pill below */}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          multiline
          blurOnSubmit={sendOnEnter}
          returnKeyType={sendOnEnter ? 'send' : 'default'}
          onSubmitEditing={() => {
            if (sendOnEnter && canSend && !isStreaming) {
              hapticLight();
              onSend();
            }
          }}
          maxLength={12000}
          textAlignVertical="top"
          style={[styles.input, { color: colors.text }]}
        />

        <View style={styles.controlRow}>
          <View style={styles.leftControls}>
            <Pressable
              onPress={() => {
                hapticLight();
                onAttachPress();
              }}
              accessibilityRole="button"
              accessibilityLabel="Add attachment or tool"
              style={({ pressed }) => [
                styles.iconButton,
                { backgroundColor: colors.surfaceVariant },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Ionicons name="add" size={22} color={colors.textSecondary} />
            </Pressable>

            <Pressable
              onPress={() => {
                hapticSelection();
                onModelPress();
              }}
              accessibilityRole="button"
              accessibilityLabel="Select model"
              style={({ pressed }) => [
                styles.composerModelPill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderSubtle,
                },
                pressed && { opacity: 0.78 },
              ]}
            >
              <Ionicons name="sparkles" size={12} color={colors.accent} />
              <Text
                style={[styles.composerModelText, { color: colors.textSecondary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {modelLabel}
              </Text>
              <Ionicons name="chevron-down" size={13} color={colors.textMuted} />
            </Pressable>

            {onSelectAiMode ? (
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setModeSheetOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`Persona mode: ${activeAiMode.label}`}
                style={({ pressed }) => [
                  styles.modePill,
                  {
                    backgroundColor:
                      aiMode !== 'default' ? colors.accentSoft : colors.surface,
                    borderColor:
                      aiMode !== 'default' ? colors.accent : colors.borderSubtle,
                  },
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name={activeAiMode.icon}
                  size={12}
                  color={aiMode !== 'default' ? colors.accent : colors.textSecondary}
                />
                {aiMode !== 'default' ? (
                  <Text
                    style={[styles.modePillText, { color: colors.accent }]}
                    numberOfLines={1}
                  >
                    {activeAiMode.shortLabel}
                  </Text>
                ) : null}
              </Pressable>
            ) : null}
          </View>

          {isStreaming ? (
            <Pressable
              onPress={() => {
                hapticMedium();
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
                hapticMedium();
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
              <Ionicons name="mic-outline" size={20} color={colors.accent} />
            </Pressable>
          ) : (
            <Pressable
              onPress={() => {
                if (!canSend) return;
                hapticMedium();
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

      {onSelectAiMode ? (
        <Modal
          visible={modeSheetOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setModeSheetOpen(false)}
          statusBarTranslucent
        >
          <View style={[styles.modeBackdrop, { backgroundColor: colors.scrim }]}>
            <Pressable style={styles.modeDismiss} onPress={() => setModeSheetOpen(false)} />
            <View
              style={[
                styles.modeSheet,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderSubtle,
                  paddingBottom: Math.max(insets.bottom, spacing.lg),
                },
              ]}
            >
              <View style={[styles.modeHandle, { backgroundColor: colors.border }]} />
              <Text style={[styles.modeSheetTitle, { color: colors.text }]}>
                Persona Mode
              </Text>
              <View style={styles.modeList}>
                {AI_MODES.map((m) => {
                  const selected = m.id === aiMode;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => {
                        hapticSelection();
                        onSelectAiMode(m.id);
                        setModeSheetOpen(false);
                      }}
                      style={({ pressed }) => [
                        styles.modeRow,
                        {
                          backgroundColor: selected ? colors.accentSoft : colors.surface,
                          borderColor: selected ? colors.accent : colors.borderSubtle,
                        },
                        pressed && { opacity: 0.82 },
                      ]}
                    >
                      <View
                        style={[
                          styles.modeIconBox,
                          {
                            backgroundColor: selected
                              ? colors.accent
                              : colors.surfaceVariant,
                          },
                        ]}
                      >
                        <Ionicons
                          name={m.icon}
                          size={16}
                          color={selected ? '#FFFFFF' : colors.textSecondary}
                        />
                      </View>
                      <View style={styles.modeRowBody}>
                        <Text style={[styles.modeRowTitle, { color: colors.text }]}>
                          {m.label}
                        </Text>
                        <Text
                          style={[styles.modeRowDesc, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {m.description}
                        </Text>
                      </View>
                      {selected ? (
                        <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs + 2,
  },
  floatingCard: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: spacing.sm + 2,
    paddingTop: spacing.xs + 2,
    paddingBottom: spacing.xs + 4,
    gap: 2,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  statusChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  previewStrip: {
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: 2,
  },
  thumbCard: {
    width: 62,
    height: 62,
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
    height: 62,
    maxWidth: 248,
    borderRadius: radius.md,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm + 2,
    paddingRight: spacing.sm + 4,
    position: 'relative',
  },
  fileChipInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  fileIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileMeta: {
    flexShrink: 1,
    maxWidth: 144,
    minWidth: 68,
  },
  fileTrailing: {
    marginLeft: 2,
  },
  fileRetryBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  fileName: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  fileSub: {
    fontSize: 11,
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
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs + 2,
    minHeight: 40,
  },
  leftControls: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    minWidth: 0,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerModelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    maxWidth: '72%',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.sm + 4,
  },
  composerModelText: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 34,
    minWidth: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.sm + 2,
  },
  modePillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  modeBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modeDismiss: {
    flex: 1,
  },
  modeSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  modeHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.md,
  },
  modeSheetTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: spacing.md,
  },
  modeList: {
    gap: spacing.xs + 2,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  modeIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeRowBody: {
    flex: 1,
    minWidth: 0,
  },
  modeRowTitle: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  modeRowDesc: {
    fontSize: 12,
    marginTop: 1,
  },
  input: {
    width: '100%',
    fontSize: 15.5,
    lineHeight: 22,
    maxHeight: 132,
    minHeight: 38,
    paddingTop: spacing.xs + 2,
    paddingBottom: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  sendButton: {
    width: 38,
    height: 38,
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
