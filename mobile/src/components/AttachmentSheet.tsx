import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';

interface AttachmentSheetProps {
  visible: boolean;
  onClose: () => void;
  onPickCamera: () => void;
  onPickPhotos: () => void;
  onPickFiles: () => void;
}

export function AttachmentSheet({
  visible,
  onClose,
  onPickCamera,
  onPickPhotos,
  onPickFiles,
}: AttachmentSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const actions = [
    {
      icon: 'camera-outline' as const,
      label: 'Camera',
      desc: 'Take a photo or scan a document',
      color: '#5B8DEF',
      onPress: onPickCamera,
    },
    {
      icon: 'images-outline' as const,
      label: 'Photos',
      desc: 'Choose one or more images from gallery',
      color: '#10A37F',
      onPress: onPickPhotos,
    },
    {
      icon: 'document-text-outline' as const,
      label: 'Files',
      desc: 'PDF, DOCX, XLSX, CSV, TXT, or Markdown',
      color: '#8B5CF6',
      onPress: onPickFiles,
    },
  ];

  return (
    <Modal
      visible={visible}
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
              backgroundColor: colors.surface,
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <Text style={[styles.title, { color: colors.text }]}>Add attachment</Text>

          <View style={styles.grid}>
            {actions.map((item) => (
              <Pressable
                key={item.label}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onClose();
                  item.onPress();
                }}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: colors.background,
                    borderColor: colors.borderSubtle,
                  },
                  pressed && { opacity: 0.78 },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: `${item.color}22` }]}>
                  <Ionicons name={item.icon} size={22} color={item.color} />
                </View>
                <View style={styles.rowBody}>
                  <Text style={[styles.label, { color: colors.text }]}>{item.label}</Text>
                  <Text style={[styles.desc, { color: colors.textMuted }]}>{item.desc}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            ))}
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
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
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
  title: {
    fontSize: 17,
    fontWeight: '700',
  },
  grid: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  label: {
    fontSize: 15.5,
    fontWeight: '600',
  },
  desc: {
    fontSize: 12.5,
  },
});
