import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hapticSelection } from '../lib/haptics';
import { getModelDisplayMeta, sortFlagshipModels } from '../lib/uiHelpers';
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

export function ModelSelectorSheet({
  visible,
  onClose,
  models,
  selectedModelKey,
  onSelect,
  isLoading,
  error,
  onRetry,
}: ModelSelectorSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const sortedModels = useMemo(() => sortFlagshipModels(models), [models]);

  const choose = (key: string) => {
    hapticSelection();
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
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.borderSubtle,
              paddingBottom: Math.max(insets.bottom, spacing.lg),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: colors.text }]}>Choose model</Text>
              <Text style={[styles.headerSubtitle, { color: colors.textMuted }]}>
                Switch intelligence anytime mid-chat
              </Text>
            </View>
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
            {/* Auto Smart Routing card */}
            <Pressable
              onPress={() => choose('auto')}
              style={({ pressed }) => [
                styles.autoCard,
                {
                  backgroundColor:
                    selectedModelKey === 'auto' ? colors.accentSoft : colors.surface,
                  borderColor:
                    selectedModelKey === 'auto' ? colors.accent : colors.borderSubtle,
                },
                pressed && { opacity: 0.82 },
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="sparkles" size={20} color={colors.accent} />
              </View>
              <View style={styles.rowBody}>
                <View style={styles.nameRow}>
                  <Text style={[styles.modelName, { color: colors.text }]}>Auto</Text>
                  <View style={[styles.tagPill, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.tagText, { color: colors.accent }]}>
                      Smart Routing
                    </Text>
                  </View>
                </View>
                <Text style={[styles.modelDesc, { color: colors.textMuted }]}>
                  Picks the best model for coding, reasoning & writing
                </Text>
              </View>
              {selectedModelKey === 'auto' ? (
                <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
              ) : null}
            </Pressable>

            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
              Flagship Models
            </Text>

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
              sortedModels.map((m) => {
                const selected = selectedModelKey === m.key;
                const meta = getModelDisplayMeta(m);
                return (
                  <Pressable
                    key={m.key}
                    onPress={() => choose(m.key)}
                    style={({ pressed }) => [
                      styles.row,
                      {
                        backgroundColor: selected ? colors.accentSoft : colors.surface,
                        borderColor: selected ? colors.accent : colors.borderSubtle,
                      },
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    <View
                      style={[
                        styles.providerDot,
                        { backgroundColor: `${meta.accent}22` },
                      ]}
                    >
                      <View
                        style={[styles.dotInner, { backgroundColor: meta.accent }]}
                      />
                    </View>
                    <View style={styles.rowBody}>
                      <View style={styles.nameRow}>
                        <Text
                          style={[styles.modelName, { color: colors.text }]}
                          numberOfLines={1}
                        >
                          {meta.shortName}
                        </Text>
                      </View>
                      <View style={styles.tagsRow}>
                        {meta.tags.map((tag) => (
                          <View
                            key={tag}
                            style={[
                              styles.tagPill,
                              { backgroundColor: `${meta.accent}1A` },
                            ]}
                          >
                            <Text style={[styles.tagText, { color: meta.accent }]}>
                              {tag}
                            </Text>
                          </View>
                        ))}
                      </View>
                      <Text
                        style={[styles.modelDesc, { color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {meta.subtitle}
                      </Text>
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
    maxHeight: '78%',
    borderTopLeftRadius: radius.xl + 4,
    borderTopRightRadius: radius.xl + 4,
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
  headerSubtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -spacing.sm,
  },
  listContent: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: spacing.sm,
    marginLeft: 2,
  },
  autoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 72,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.md,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerDot: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotInner: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
  },
  rowBody: {
    flex: 1,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  modelName: {
    fontSize: 15,
    fontWeight: '700',
  },
  tagPill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  tagText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  modelDesc: {
    fontSize: 12,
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
