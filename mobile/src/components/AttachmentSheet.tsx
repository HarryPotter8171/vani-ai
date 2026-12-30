import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hapticLight } from '../lib/haptics';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';

interface AttachmentSheetProps {
  visible: boolean;
  onClose: () => void;
  onPickCamera: () => void;
  onPickPhotos: () => void;
  onPickFiles: () => void;
  onSelectWebSearch: () => void;
  onSelectDeepResearch: () => void;
  onSelectGenerateImage: () => void;
}

export function AttachmentSheet({
  visible,
  onClose,
  onPickCamera,
  onPickPhotos,
  onPickFiles,
  onSelectWebSearch,
  onSelectDeepResearch,
  onSelectGenerateImage,
}: AttachmentSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const mediaTiles = [
    {
      icon: 'camera-outline' as const,
      label: 'Camera',
      color: '#5B8DEF',
      delayMs: 320,
      onPress: onPickCamera,
    },
    {
      icon: 'images-outline' as const,
      label: 'Photos',
      color: '#10A37F',
      delayMs: 320,
      onPress: onPickPhotos,
    },
    {
      icon: 'document-text-outline' as const,
      label: 'Files / PDF',
      color: '#8B7BFF',
      delayMs: 320,
      onPress: onPickFiles,
    },
  ];

  const toolTiles = [
    {
      icon: 'globe-outline' as const,
      label: 'Web Search',
      color: '#3B82F6',
      delayMs: 0,
      onPress: onSelectWebSearch,
    },
    {
      icon: 'library-outline' as const,
      label: 'Deep Research',
      color: '#10A37F',
      delayMs: 0,
      onPress: onSelectDeepResearch,
    },
    {
      icon: 'color-wand-outline' as const,
      label: 'Generate Image',
      color: '#D946EF',
      delayMs: 0,
      onPress: onSelectGenerateImage,
    },
  ];

  const triggerAction = (action: () => void, delayMs: number) => {
    hapticLight();
    onClose();
    if (delayMs > 0) {
      // Wait for Android Modal dismissal before launching Camera/Gallery/SAF Activity.
      setTimeout(action, delayMs);
    } else {
      action();
    }
  };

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
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.borderSubtle,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <Text style={[styles.title, { color: colors.text }]}>Add to message</Text>

          <Text style={[styles.groupLabel, { color: colors.textMuted }]}>Attachments</Text>
          <View style={styles.tileGrid}>
            {mediaTiles.map((item) => (
              <Pressable
                key={item.label}
                onPress={() => triggerAction(item.onPress, item.delayMs)}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.tile,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderSubtle,
                  },
                  pressed && { opacity: 0.78, transform: [{ scale: 0.97 }] },
                ]}
              >
                <View style={[styles.tileIcon, { backgroundColor: `${item.color}1F` }]}>
                  <Ionicons name={item.icon} size={23} color={item.color} />
                </View>
                <Text style={[styles.tileLabel, { color: colors.text }]} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.groupLabel, { color: colors.textMuted }]}>Tools</Text>
          <View style={styles.tileGrid}>
            {toolTiles.map((item) => (
              <Pressable
                key={item.label}
                onPress={() => triggerAction(item.onPress, item.delayMs)}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.tile,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderSubtle,
                  },
                  pressed && { opacity: 0.78, transform: [{ scale: 0.97 }] },
                ]}
              >
                <View style={[styles.tileIcon, { backgroundColor: `${item.color}1F` }]}>
                  <Ionicons name={item.icon} size={23} color={item.color} />
                </View>
                <Text style={[styles.tileLabel, { color: colors.text }]} numberOfLines={1}>
                  {item.label}
                </Text>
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
    borderTopLeftRadius: radius.xl + 4,
    borderTopRightRadius: radius.xl + 4,
    borderTopWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm + 2,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  groupLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: spacing.xs,
  },
  tileGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  tile: {
    flex: 1,
    minHeight: 96,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  tileIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
});
