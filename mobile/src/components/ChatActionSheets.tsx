import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hapticLight, hapticSelection } from '../lib/haptics';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';
import type { ChatMessage, ChatSummary } from '../types/api';

export function ChatOptionsSheet({
  chat,
  onClose,
  onTogglePinPress,
  onRenamePress,
  onDeletePress,
}: {
  chat: ChatSummary | null;
  onClose: () => void;
  onTogglePinPress: (chat: ChatSummary) => void;
  onRenamePress: (chat: ChatSummary) => void;
  onDeletePress: (chat: ChatSummary) => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const isPinned = Boolean(chat?.pinned);

  return (
    <Modal
      visible={Boolean(chat)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <Pressable style={styles.dismiss} onPress={onClose} />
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
          <Text
            style={[styles.sheetTitle, { color: colors.text }]}
            numberOfLines={1}
          >
            {chat?.title || 'Conversation'}
          </Text>

          <Pressable
            onPress={() => {
              hapticSelection();
              if (chat) onTogglePinPress(chat);
            }}
            style={({ pressed }) => [
              styles.optionRow,
              pressed && { backgroundColor: colors.surfaceVariant },
            ]}
          >
            <Ionicons
              name={isPinned ? 'pin-outline' : 'pin'}
              size={20}
              color={colors.accent}
            />
            <Text style={[styles.optionLabel, { color: colors.text }]}>
              {isPinned ? 'Unpin chat' : 'Pin chat'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticLight();
              if (chat) onRenamePress(chat);
            }}
            style={({ pressed }) => [
              styles.optionRow,
              pressed && { backgroundColor: colors.surfaceVariant },
            ]}
          >
            <Ionicons name="pencil-outline" size={20} color={colors.text} />
            <Text style={[styles.optionLabel, { color: colors.text }]}>Rename</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticLight();
              if (chat) onDeletePress(chat);
            }}
            style={({ pressed }) => [
              styles.optionRow,
              pressed && { backgroundColor: colors.dangerSoft },
            ]}
          >
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
            <Text style={[styles.optionLabel, { color: colors.danger }]}>Delete</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function UserMessageOptionsSheet({
  message,
  onClose,
  onCopyPress,
  onEditResendPress,
}: {
  message: ChatMessage | null;
  onClose: () => void;
  onCopyPress: (message: ChatMessage) => void;
  onEditResendPress: (message: ChatMessage) => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={Boolean(message)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <Pressable style={styles.dismiss} onPress={onClose} />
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
          <Text
            style={[styles.sheetTitle, { color: colors.text }]}
            numberOfLines={1}
          >
            Message options
          </Text>

          <Pressable
            onPress={() => {
              hapticLight();
              if (message) onCopyPress(message);
              onClose();
            }}
            style={({ pressed }) => [
              styles.optionRow,
              pressed && { backgroundColor: colors.surfaceVariant },
            ]}
          >
            <Ionicons name="copy-outline" size={20} color={colors.text} />
            <Text style={[styles.optionLabel, { color: colors.text }]}>Copy text</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              hapticLight();
              if (message) onEditResendPress(message);
              onClose();
            }}
            style={({ pressed }) => [
              styles.optionRow,
              pressed && { backgroundColor: colors.surfaceVariant },
            ]}
          >
            <Ionicons name="create-outline" size={20} color={colors.accent} />
            <Text style={[styles.optionLabel, { color: colors.text }]}>
              Edit & Resend
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function RenameChatModal({
  chat,
  onClose,
  onSubmit,
}: {
  chat: ChatSummary | null;
  onClose: () => void;
  onSubmit: (chatId: string, title: string) => Promise<void>;
}) {
  const { colors } = useTheme();
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(chat?.title || '');
  }, [chat]);

  const handleSave = async () => {
    const trimmed = title.trim();
    if (!chat || !trimmed || saving) return;
    setSaving(true);
    try {
      await onSubmit(chat._id, trimmed);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={Boolean(chat)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.dialogBackdrop, { backgroundColor: colors.scrim }]}
      >
        <View
          style={[
            styles.dialogCard,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={[styles.dialogTitle, { color: colors.text }]}>Rename chat</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            autoFocus
            placeholder="Conversation title"
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            onSubmitEditing={() => {
              void handleSave();
            }}
            style={[
              styles.input,
              {
                color: colors.text,
                backgroundColor: colors.background,
                borderColor: colors.border,
              },
            ]}
          />
          <View style={styles.dialogActions}>
            <Pressable onPress={onClose} style={styles.dialogBtn}>
              <Text style={[styles.dialogBtnText, { color: colors.textSecondary }]}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void handleSave();
              }}
              disabled={!title.trim() || saving}
              style={[
                styles.dialogPrimaryBtn,
                {
                  backgroundColor: colors.accent,
                  opacity: !title.trim() || saving ? 0.5 : 1,
                },
              ]}
            >
              <Text style={[styles.dialogBtnText, { color: colors.accentText }]}>
                {saving ? 'Saving…' : 'Save'}
              </Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function DeleteChatModal({
  chat,
  onClose,
  onConfirm,
}: {
  chat: ChatSummary | null;
  onClose: () => void;
  onConfirm: (chatId: string) => Promise<void>;
}) {
  const { colors } = useTheme();
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!chat || deleting) return;
    setDeleting(true);
    try {
      await onConfirm(chat._id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      visible={Boolean(chat)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={[styles.dialogBackdrop, { backgroundColor: colors.scrim }]}>
        <View
          style={[
            styles.dialogCard,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={[styles.dialogTitle, { color: colors.text }]}>
            Delete conversation?
          </Text>
          <Text style={[styles.dialogBody, { color: colors.textSecondary }]}>
            “{chat?.title || 'This chat'}” will be permanently removed from your account.
          </Text>
          <View style={styles.dialogActions}>
            <Pressable onPress={onClose} style={styles.dialogBtn}>
              <Text style={[styles.dialogBtnText, { color: colors.textSecondary }]}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                void handleDelete();
              }}
              disabled={deleting}
              style={[
                styles.dialogPrimaryBtn,
                { backgroundColor: colors.danger, opacity: deleting ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.dialogBtnText, { color: '#FFFFFF' }]}>
                {deleting ? 'Deleting…' : 'Delete'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dismiss: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: radius.xl + 4,
    borderTopRightRadius: radius.xl + 4,
    borderTopWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
  },
  optionLabel: {
    fontSize: 15.5,
    fontWeight: '500',
  },
  dialogBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  dialogCard: {
    width: '100%',
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.md,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  dialogBody: {
    fontSize: 14.5,
    lineHeight: 21,
  },
  input: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  dialogBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  dialogPrimaryBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  dialogBtnText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
});
