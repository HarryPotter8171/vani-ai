import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeProvider';
import {
  ApiError,
  clearAllMemories,
  createMemoryItem,
  deleteMemoryItem,
  fetchMemories,
  fetchUserSettings,
  updateMemoryItem,
  updateUserSettings,
} from '../lib/apiClient';
import {
  filterMemories,
  formatCategoryLabel,
  formatMemoryDate,
  MEMORY_CATEGORIES,
  removeMemoryFromList,
  upsertMemoryInList,
} from '../lib/memoryHelpers';
import {
  getCachedMemoryEnabled,
  setCachedMemoryEnabled,
} from '../lib/storage';
import { hapticLight, hapticSelection, hapticSuccess } from '../lib/haptics';
import { MemoryEditorModal } from '../components/MemoryEditorModal';
import { radius, spacing } from '../theme/colors';
import type { MemoryCategory, MemoryItem } from '../types/api';

const FILTER_OPTIONS: Array<MemoryCategory | 'all'> = ['all', ...MEMORY_CATEGORIES];

export default function MemoryScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { token, apiBaseUrl, handleUnauthorized } = useAuth();
  const insets = useSafeAreaInsets();

  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<MemoryCategory | 'all'>('all');

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryItem | null>(null);

  const loadMemories = useCallback(
    async (isRefresh = false) => {
      if (!token) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [res, settings] = await Promise.all([
          fetchMemories(apiBaseUrl, token, { limit: 100 }),
          fetchUserSettings(apiBaseUrl, token).catch(() => null),
        ]);
        setMemories(Array.isArray(res.memories) ? res.memories : []);
        if (settings && typeof settings.enabled === 'boolean') {
          setMemoryEnabled(settings.enabled);
          void setCachedMemoryEnabled(settings.enabled);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleUnauthorized();
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load memories');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [apiBaseUrl, token, handleUnauthorized]
  );

  useEffect(() => {
    void getCachedMemoryEnabled().then((val) => setMemoryEnabled(val));
    void loadMemories(false);
  }, [loadMemories]);

  const handleToggleMemoryEnabled = async (next: boolean) => {
    hapticSelection();
    setMemoryEnabled(next);
    void setCachedMemoryEnabled(next);
    if (!token) return;
    try {
      await updateUserSettings(apiBaseUrl, token, { enabled: next });
      showToast(next ? 'Memory enabled' : 'Memory paused', 'success');
    } catch (err) {
      setMemoryEnabled(!next);
      void setCachedMemoryEnabled(!next);
      showToast(
        err instanceof Error ? err.message : 'Unable to update memory setting',
        'error'
      );
    }
  };

  const visibleMemories = useMemo(
    () => filterMemories(memories, searchQuery, activeCategory),
    [memories, searchQuery, activeCategory]
  );

  const openAdd = () => {
    hapticLight();
    setEditingMemory(null);
    setEditorVisible(true);
  };

  const openEdit = (item: MemoryItem) => {
    hapticSelection();
    setEditingMemory(item);
    setEditorVisible(true);
  };

  const handleSave = async (payload: { content: string; category: MemoryCategory }) => {
    if (!token) return;
    try {
      if (editingMemory) {
        const res = await updateMemoryItem(apiBaseUrl, token, editingMemory.id, payload);
        if (res.memory) {
          setMemories((prev) => upsertMemoryInList(prev, res.memory));
        }
        hapticSuccess();
        showToast('Memory updated', 'success');
      } else {
        const res = await createMemoryItem(apiBaseUrl, token, payload);
        if (res.memory) {
          setMemories((prev) => upsertMemoryInList(prev, res.memory));
        }
        hapticSuccess();
        showToast(res.deduplicated ? 'Updated existing memory' : 'Memory saved', 'success');
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
        return;
      }
      showToast(err instanceof Error ? err.message : 'Unable to save memory', 'error');
      throw err;
    }
  };

  const confirmDelete = (item: MemoryItem) => {
    Alert.alert(
      'Delete memory?',
      'VANI will no longer reference this memory in future chats.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (!token) return;
              try {
                await deleteMemoryItem(apiBaseUrl, token, item.id);
                setMemories((prev) => removeMemoryFromList(prev, item.id));
                hapticSuccess();
                showToast('Memory deleted', 'success');
              } catch (err) {
                if (err instanceof ApiError && err.status === 401) {
                  await handleUnauthorized();
                  return;
                }
                showToast(
                  err instanceof Error ? err.message : 'Unable to delete memory',
                  'error'
                );
              }
            })();
          },
        },
      ]
    );
  };

  const confirmClearAll = () => {
    if (memories.length === 0 || clearing) return;
    Alert.alert(
      'Clear all memories?',
      `This will permanently delete all ${memories.length} saved memories. This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (!token) return;
              setClearing(true);
              try {
                await clearAllMemories(apiBaseUrl, token);
                setMemories([]);
                hapticSuccess();
                showToast('All memories cleared', 'success');
              } catch (err) {
                if (err instanceof ApiError && err.status === 401) {
                  await handleUnauthorized();
                  return;
                }
                showToast(
                  err instanceof Error ? err.message : 'Unable to clear memories',
                  'error'
                );
              } finally {
                setClearing(false);
              }
            })();
          },
        },
      ]
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + spacing.xs,
            borderBottomColor: colors.borderSubtle,
          },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Memory</Text>
        <Pressable
          onPress={confirmClearAll}
          disabled={memories.length === 0 || clearing}
          accessibilityRole="button"
          accessibilityLabel="Clear all memories"
          style={({ pressed }) => [
            styles.iconBtn,
            { opacity: memories.length === 0 || clearing ? 0.3 : 1 },
            pressed && { opacity: 0.65 },
          ]}
        >
          <Ionicons name="trash-outline" size={21} color={colors.danger} />
        </Pressable>
      </View>

      {/* Global Memory Toggle */}
      <View style={styles.controls}>
        <View
          style={[
            styles.toggleCard,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <View style={styles.toggleBody}>
            <Text style={[styles.toggleTitle, { color: colors.text }]}>
              Remember things about me
            </Text>
            <Text style={[styles.toggleDesc, { color: colors.textMuted }]}>
              {memoryEnabled
                ? 'VANI learns helpful facts & preferences across chats.'
                : 'Memory is paused — no new facts will be saved or injected.'}
            </Text>
          </View>
          <Switch
            value={memoryEnabled}
            onValueChange={(v) => {
              void handleToggleMemoryEnabled(v);
            }}
            trackColor={{ false: colors.surfaceVariant, true: colors.accentSoft }}
            thumbColor={memoryEnabled ? colors.accent : colors.textMuted}
          />
        </View>

        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search saved memories…"
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
            returnKeyType="search"
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_OPTIONS.map((cat) => {
            const active = activeCategory === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => {
                  hapticSelection();
                  setActiveCategory(cat);
                }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.accentSoft : colors.surface,
                    borderColor: active ? colors.accent : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? colors.accent : colors.textSecondary },
                  ]}
                >
                  {cat === 'all' ? 'All' : formatCategoryLabel(cat)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={32} color={colors.danger} />
          <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
          <Pressable
            onPress={() => {
              void loadMemories(false);
            }}
            style={[styles.retryBtn, { borderColor: colors.border }]}
          >
            <Text style={[styles.retryText, { color: colors.text }]}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={visibleMemories}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, spacing.xl) + 84 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void loadMemories(true);
              }}
              tintColor={colors.accent}
              colors={[colors.accent]}
            />
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openEdit(item)}
              onLongPress={() => confirmDelete(item)}
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderSubtle,
                },
                pressed && { opacity: 0.85 },
              ]}
            >
              <View style={styles.cardHeader}>
                <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
                  <Text style={[styles.badgeText, { color: colors.accent }]}>
                    {formatCategoryLabel(item.category)}
                  </Text>
                </View>
                <Text style={[styles.dateText, { color: colors.textMuted }]}>
                  {formatMemoryDate(item.updatedAt || item.createdAt)}
                </Text>
              </View>

              <Text style={[styles.cardText, { color: colors.text }]}>
                {item.content || item.value || ''}
              </Text>

              <View style={styles.cardActions}>
                <Pressable
                  onPress={() => openEdit(item)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Edit memory"
                  style={styles.cardActionBtn}
                >
                  <Ionicons name="pencil-outline" size={16} color={colors.textSecondary} />
                  <Text style={[styles.cardActionLabel, { color: colors.textSecondary }]}>
                    Edit
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => confirmDelete(item)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Delete memory"
                  style={styles.cardActionBtn}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  <Text style={[styles.cardActionLabel, { color: colors.danger }]}>
                    Delete
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          )}
          ListFooterComponent={
            memories.length > 0 ? (
              <Pressable
                onPress={confirmClearAll}
                disabled={clearing}
                style={({ pressed }) => [
                  styles.clearAllBtn,
                  { backgroundColor: colors.dangerSoft, borderColor: `${colors.danger}44` },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons name="trash-outline" size={17} color={colors.danger} />
                <Text style={[styles.clearAllText, { color: colors.danger }]}>
                  {clearing ? 'Clearing…' : 'Clear All Memories'}
                </Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="albums-outline" size={28} color={colors.accent} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {searchQuery.trim() || activeCategory !== 'all'
                  ? 'No matching memories'
                  : 'No memories yet'}
              </Text>
              <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
                {searchQuery.trim() || activeCategory !== 'all'
                  ? 'Try clearing your search or choosing another category.'
                  : 'Teach VANI your preferences, goals, or work context so answers stay personal.'}
              </Text>
              {!searchQuery.trim() && activeCategory === 'all' ? (
                <Pressable
                  onPress={openAdd}
                  style={[styles.emptyBtn, { backgroundColor: colors.accent }]}
                >
                  <Ionicons name="add" size={18} color="#FFFFFF" />
                  <Text style={styles.emptyBtnText}>Add Memory</Text>
                </Pressable>
              ) : null}
            </View>
          }
        />
      )}

      {/* Floating + Add Memory pill */}
      <Pressable
        onPress={openAdd}
        accessibilityRole="button"
        accessibilityLabel="Add new memory"
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: colors.accent,
            bottom: Math.max(insets.bottom, spacing.lg),
          },
          pressed && { opacity: 0.88 },
        ]}
      >
        <Ionicons name="add" size={21} color="#FFFFFF" />
        <Text style={styles.fabText}>Add Memory</Text>
      </Pressable>

      <MemoryEditorModal
        visible={editorVisible}
        editingMemory={editingMemory}
        onClose={() => setEditorVisible(false)}
        onSave={handleSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  controls: {
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  toggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.md,
  },
  toggleBody: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  toggleDesc: {
    fontSize: 12,
    lineHeight: 16.5,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    minHeight: 46,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 8,
  },
  filterRow: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    gap: spacing.xs + 2,
  },
  filterChip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  filterText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  errorText: {
    fontSize: 14.5,
    textAlign: 'center',
  },
  retryBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  retryText: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    gap: spacing.sm + 2,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md + 2,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  badge: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  dateText: {
    fontSize: 12,
  },
  cardText: {
    fontSize: 15,
    lineHeight: 22,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.md,
    paddingTop: spacing.xs,
  },
  cardActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: spacing.xs,
  },
  cardActionLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    marginTop: spacing.md,
  },
  clearAllText: {
    fontSize: 14,
    fontWeight: '700',
  },
  empty: {
    paddingTop: spacing.xxl * 1.5,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 290,
  },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 46,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    marginTop: spacing.sm,
  },
  emptyBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    height: 50,
    paddingHorizontal: spacing.lg,
    borderRadius: 25,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  fabText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
});
