import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/colors';
import type { ModelInfo, ProviderInfo } from '../types/api';

interface ModelSelectorSheetProps {
  visible: boolean;
  onClose: () => void;
  models: ModelInfo[];
  providers: ProviderInfo[];
  selectedModelKey: string;
  onSelect: (modelKey: string) => void;
  isLoading: boolean;
  error?: string | null;
  onRetry: () => void;
}

const PROVIDER_COLORS: Record<string, string> = {
  gemini: '#5B8DEF',
  openai: '#10A37F',
  anthropic: '#D97757',
  openrouter: '#8B5CF6',
  groq: '#F97316',
  ollama: '#64748B',
};

export function ModelSelectorSheet({
  visible,
  onClose,
  models,
  providers,
  selectedModelKey,
  onSelect,
  isLoading,
  error,
  onRetry,
}: ModelSelectorSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const providerLabel = (id: string) =>
    providers.find((p) => p.id === id)?.displayName || id;

  const choose = (key: string) => {
    void Haptics.selectionAsync();
    onSelect(key);
    onClose();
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
        <Pressable style={styles.dismissArea} onPress={onClose} />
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
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Choose model</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close model selector"
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
          >
            {/* Auto-routing option */}
            <Pressable
              onPress={() => choose('auto')}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor:
                    selectedModelKey === 'auto' ? colors.accentSoft : 'transparent',
                  borderColor:
                    selectedModelKey === 'auto' ? colors.accent : colors.borderSubtle,
                },
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="sparkles" size={18} color={colors.accent} />
              </View>
              <View style={styles.rowBody}>
                <Text style={[styles.modelName, { color: colors.text }]}>Auto</Text>
                <Text style={[styles.modelDesc, { color: colors.textMuted }]}>
                  Best model selected for each request
                </Text>
              </View>
              {selectedModelKey === 'auto' ? (
                <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
              ) : null}
            </Pressable>

            {isLoading ? (
              <View style={styles.stateBox}>
                <ActivityIndicator color={colors.accent} />
                <Text style={[styles.stateText, { color: colors.textMuted }]}>
                  Loading models…
                </Text>
              </View>
            ) : error ? (
              <View style={styles.stateBox}>
                <Text style={[styles.stateText, { color: colors.danger }]}>{error}</Text>
                <Pressable
                  onPress={onRetry}
                  style={[styles.retryBtn, { borderColor: colors.border }]}
                >
                  <Text style={[styles.retryText, { color: colors.text }]}>Retry</Text>
                </Pressable>
              </View>
            ) : (
              models.map((m) => {
                const selected = selectedModelKey === m.key;
                const badgeColor = PROVIDER_COLORS[m.provider] || colors.accent;
                return (
                  <Pressable
                    key={m.key}
                    onPress={() => choose(m.key)}
                    style={({ pressed }) => [
                      styles.row,
                      {
                        backgroundColor: selected ? colors.accentSoft : 'transparent',
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <View
                      style={[
                        styles.providerDot,
                        { backgroundColor: `${badgeColor}24` },
                      ]}
                    >
                      <View
                        style={[styles.dotInner, { backgroundColor: badgeColor }]}
                      />
                    </View>
                    <View style={styles.rowBody}>
                      <View style={styles.nameRow}>
                        <Text
                          style={[styles.modelName, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {m.displayName}
                        </Text>
                        <View
                          style={[
                            styles.badge,
                            { backgroundColor: `${badgeColor}20` },
                          ]}
                        >
                          <Text style={[styles.badgeText, { color: badgeColor }]}>
                            {providerLabel(m.provider)}
                          </Text>
                        </View>
                      </View>
                      {m.capabilities && m.capabilities.length > 0 ? (
                        <Text
                          style={[styles.modelDesc, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {m.capabilities.slice(0, 3).join(' · ')}
                        </Text>
                      ) : null}
                    </View>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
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
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '72%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderTopWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -spacing.sm,
  },
  listContent: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.md,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerDot: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  modelName: {
    fontSize: 15,
    fontWeight: '600',
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modelDesc: {
    fontSize: 12.5,
  },
  stateBox: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  stateText: {
    fontSize: 14,
  },
  retryBtn: {
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    marginTop: spacing.xs,
  },
  retryText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
