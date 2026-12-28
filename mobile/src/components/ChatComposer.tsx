import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';

interface ChatComposerProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  onAttachPress: () => void;
  isStreaming: boolean;
  keyboardOpen: boolean;
}

export function ChatComposer({
  value,
  onChangeText,
  onSend,
  onStop,
  onAttachPress,
  isStreaming,
  keyboardOpen,
}: ChatComposerProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const canSend = value.trim().length > 0;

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
          value={value}
          onChangeText={onChangeText}
          placeholder="Message VANI…"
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
            <Ionicons
              name="arrow-up"
              size={20}
              color={canSend ? colors.accentText : colors.textMuted}
            />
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
