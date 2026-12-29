import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeProvider';
import {
  ApiError,
  cancelResearchRun,
  deleteResearchRun,
  getResearchRun,
  listResearchRuns,
  streamResearchRun,
  type StreamHandle,
} from '../lib/apiClient';
import {
  applyResearchSseEvent,
  createInitialResearchState,
  extractDomain,
  formatResearchStatus,
  removeResearchFromList,
  stateFromResearchDetail,
  type ActiveResearchState,
} from '../lib/researchHelpers';
import { formatMemoryDate } from '../lib/memoryHelpers';
import { MarkdownText } from '../components/MarkdownText';
import { radius, spacing } from '../theme/colors';
import type { ResearchSummary } from '../types/api';

export default function ResearchScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { token, apiBaseUrl, handleUnauthorized } = useAuth();
  const insets = useSafeAreaInsets();

  const [query, setQuery] = useState('');
  const [history, setHistory] = useState<ResearchSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [active, setActive] = useState<ActiveResearchState | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const streamRef = useRef<StreamHandle | null>(null);

  const loadHistory = useCallback(
    async (isRefresh = false) => {
      if (!token) return;
      if (isRefresh) setRefreshing(true);
      else setLoadingHistory(true);
      try {
        const list = await listResearchRuns(apiBaseUrl, token);
        setHistory(Array.isArray(list) ? list : []);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleUnauthorized();
          return;
        }
        showToast(err instanceof Error ? err.message : 'Unable to load research history', 'error');
      } finally {
        setLoadingHistory(false);
        setRefreshing(false);
      }
    },
    [apiBaseUrl, token, handleUnauthorized, showToast]
  );

  useEffect(() => {
    void loadHistory(false);
    return () => {
      streamRef.current?.abort();
      streamRef.current = null;
    };
  }, [loadHistory]);

  const startResearch = () => {
    const trimmed = query.trim();
    if (!trimmed || isRunning || !token) return;
    Keyboard.dismiss();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    setActive(createInitialResearchState(trimmed));
    setIsRunning(true);

    const handle = streamResearchRun({
      baseUrl: apiBaseUrl,
      token,
      query: trimmed,
      onEvent: (event) => {
        setActive((prev) =>
          applyResearchSseEvent(prev ?? createInitialResearchState(trimmed), event)
        );
      },
      onError: (err) => {
        streamRef.current = null;
        setIsRunning(false);
        if (err.status === 401) {
          void handleUnauthorized();
          return;
        }
        setActive((prev) =>
          prev ? { ...prev, status: 'failed', error: err.message } : prev
        );
        showToast(err.message, 'error');
      },
      onComplete: () => {
        streamRef.current = null;
        setIsRunning(false);
        setQuery('');
        void loadHistory(true);
      },
    });

    streamRef.current = handle;
  };

  const stopResearch = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const sid = active?.sessionId;
    streamRef.current?.abort();
    streamRef.current = null;
    setIsRunning(false);
    if (sid && token) {
      void cancelResearchRun(apiBaseUrl, token, sid).catch(() => {});
    }
    setActive((prev) =>
      prev ? { ...prev, status: 'cancelled', phase: 'Cancelled' } : prev
    );
  };

  const openSavedRun = async (item: ResearchSummary) => {
    if (!token || isRunning) return;
    void Haptics.selectionAsync();
    try {
      const detail = await getResearchRun(apiBaseUrl, token, item.id);
      setActive(stateFromResearchDetail(detail));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
        return;
      }
      showToast(err instanceof Error ? err.message : 'Unable to open report', 'error');
    }
  };

  const confirmDelete = (item: ResearchSummary) => {
    Alert.alert(
      'Delete research run?',
      'This will remove the saved research report from your history.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (!token) return;
              try {
                await deleteResearchRun(apiBaseUrl, token, item.id);
                setHistory((prev) => removeResearchFromList(prev, item.id));
                if (active?.sessionId === item.id) {
                  setActive(null);
                }
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                showToast('Research deleted', 'success');
              } catch (err) {
                showToast(
                  err instanceof Error ? err.message : 'Unable to delete research',
                  'error'
                );
              }
            })();
          },
        },
      ]
    );
  };

  const openCitation = (url: string) => {
    void Haptics.selectionAsync();
    void WebBrowser.openBrowserAsync(url, {
      toolbarColor: colors.surface,
      controlsColor: colors.accent,
    }).catch(() => {
      showToast('Unable to open citation link', 'error');
    });
  };

  const statusColor = (status?: string) => {
    const s = (status || '').toLowerCase();
    if (s === 'completed') return colors.success;
    if (s === 'failed' || s === 'cancelled') return colors.danger;
    return colors.accent;
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {/* Header */}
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
          onPress={() => {
            if (active && !isRunning) {
              setActive(null);
            } else {
              router.back();
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          Deep Research
        </Text>
        <Pressable
          onPress={() => {
            if (isRunning) stopResearch();
            else setActive(null);
          }}
          accessibilityRole="button"
          accessibilityLabel={isRunning ? 'Cancel research' : 'New research'}
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons
            name={isRunning ? 'stop-circle-outline' : 'add'}
            size={24}
            color={isRunning ? colors.danger : colors.accent}
          />
        </Pressable>
      </View>

      {active ? (
        <ScrollView
          contentContainerStyle={[
            styles.reportContent,
            { paddingBottom: Math.max(insets.bottom, spacing.xl) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.queryHeading, { color: colors.text }]}>
            {active.query}
          </Text>

          {/* Status & Progress Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: `${statusColor(active.status)}22` },
                ]}
              >
                {isRunning ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: statusColor(active.status) },
                    ]}
                  />
                )}
                <Text
                  style={[styles.statusBadgeText, { color: statusColor(active.status) }]}
                >
                  {formatResearchStatus(active.status)}
                </Text>
              </View>
              <Text style={[styles.metaCount, { color: colors.textMuted }]}>
                {active.sources.length} source{active.sources.length === 1 ? '' : 's'}
                {active.confidence != null
                  ? ` · ${Math.round(active.confidence * 100)}%`
                  : ''}
              </Text>
            </View>

            <View style={[styles.progressTrack, { backgroundColor: colors.surfaceVariant }]}>
              <View
                style={[
                  styles.progressFill,
                  {
                    backgroundColor: statusColor(active.status),
                    width: `${Math.max(4, Math.min(100, active.progress || 0))}%`,
                  },
                ]}
              />
            </View>

            <Text style={[styles.phaseText, { color: colors.textSecondary }]}>
              {active.phase}
            </Text>

            {active.timeline.length > 0 ? (
              <View style={styles.timeline}>
                {active.timeline.slice(-6).map((step, i) => (
                  <View key={i} style={styles.timelineRow}>
                    <Ionicons
                      name={
                        step.status === 'completed'
                          ? 'checkmark-circle'
                          : step.status === 'cancelled'
                          ? 'close-circle'
                          : 'ellipse'
                      }
                      size={13}
                      color={
                        step.status === 'completed'
                          ? colors.success
                          : step.status === 'cancelled'
                          ? colors.danger
                          : colors.accent
                      }
                    />
                    <Text
                      style={[styles.timelineLabel, { color: colors.textSecondary }]}
                      numberOfLines={2}
                    >
                      {step.detail || step.label || 'Working'}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {active.error ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {active.error}
              </Text>
            ) : null}
          </View>

          {/* Sources / Citations */}
          {active.sources.length > 0 ? (
            <View style={styles.section}>
              <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                Sources ({active.sources.length})
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.sourcesStrip}
              >
                {active.sources.map((src, idx) => (
                  <Pressable
                    key={`${src.url}-${idx}`}
                    onPress={() => openCitation(src.url)}
                    style={({ pressed }) => [
                      styles.sourceChip,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <Ionicons name="link-outline" size={14} color={colors.accent} />
                    <View style={{ maxWidth: 180 }}>
                      <Text
                        style={[styles.sourceTitle, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {src.title || extractDomain(src.url)}
                      </Text>
                      <Text
                        style={[styles.sourceDomain, { color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {src.domain || extractDomain(src.url)}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {/* Report Markdown */}
          {active.report ? (
            <View
              style={[
                styles.reportCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <MarkdownText content={active.report} />
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <View style={styles.flex}>
          {/* New Research Composer */}
          <View style={styles.promptSection}>
            <View
              style={[
                styles.promptCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Ask a complex question to research deeply…"
                placeholderTextColor={colors.textMuted}
                multiline
                maxLength={2000}
                textAlignVertical="top"
                style={[styles.promptInput, { color: colors.text }]}
              />
              <View style={styles.promptFooter}>
                <View style={[styles.modePill, { backgroundColor: colors.accentSoft }]}>
                  <Ionicons name="layers-outline" size={14} color={colors.accent} />
                  <Text style={[styles.modeText, { color: colors.accent }]}>
                    Multi-step web synthesis
                  </Text>
                </View>
                <Pressable
                  onPress={startResearch}
                  disabled={!query.trim() || isRunning}
                  style={[
                    styles.runBtn,
                    {
                      backgroundColor: colors.accent,
                      opacity: !query.trim() || isRunning ? 0.45 : 1,
                    },
                  ]}
                >
                  <Ionicons name="sparkles" size={16} color="#FFFFFF" />
                  <Text style={styles.runBtnText}>Research</Text>
                </Pressable>
              </View>
            </View>
          </View>

          <Text style={[styles.historyHeader, { color: colors.textMuted }]}>
            Past Runs
          </Text>

          {loadingHistory ? (
            <View style={styles.center}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          ) : (
            <FlatList
              data={history}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[
                styles.historyList,
                { paddingBottom: Math.max(insets.bottom, spacing.xl) },
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => {
                    void loadHistory(true);
                  }}
                  tintColor={colors.accent}
                  colors={[colors.accent]}
                />
              }
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    void openSavedRun(item);
                  }}
                  onLongPress={() => confirmDelete(item)}
                  style={({ pressed }) => [
                    styles.historyCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                    pressed && { opacity: 0.82 },
                  ]}
                >
                  <View style={styles.historyMain}>
                    <Text
                      style={[styles.historyQuery, { color: colors.text }]}
                      numberOfLines={2}
                    >
                      {item.query}
                    </Text>
                    <View style={styles.historyMetaRow}>
                      <View
                        style={[
                          styles.statusDot,
                          { backgroundColor: statusColor(item.status) },
                        ]}
                      />
                      <Text style={[styles.historyMeta, { color: colors.textMuted }]}>
                        {formatResearchStatus(item.status)}
                        {item.confidence != null
                          ? ` · ${Math.round(item.confidence * 100)}%`
                          : ''}
                        {item.updatedAt ? ` · ${formatMemoryDate(item.updatedAt)}` : ''}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => confirmDelete(item)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Delete research run"
                    style={styles.deleteBtn}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.danger} />
                  </Pressable>
                </Pressable>
              )}
              ListEmptyComponent={
                <View style={styles.empty}>
                  <Ionicons name="globe-outline" size={32} color={colors.accent} />
                  <Text style={[styles.emptyTitle, { color: colors.text }]}>
                    No research runs yet
                  </Text>
                  <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
                    VANI plans queries, gathers web sources, checks contradictions, and writes a cited report.
                  </Text>
                </View>
              }
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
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
  promptSection: {
    padding: spacing.lg,
    paddingBottom: spacing.sm,
  },
  promptCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.md,
  },
  promptInput: {
    minHeight: 76,
    maxHeight: 150,
    fontSize: 15,
    lineHeight: 22,
  },
  promptFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    flexShrink: 1,
  },
  modeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  runBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 42,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
  },
  runBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  historyHeader: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyList: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  historyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingLeft: spacing.md + 2,
    paddingRight: spacing.xs,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  historyMain: {
    flex: 1,
    gap: 6,
  },
  historyQuery: {
    fontSize: 14.5,
    fontWeight: '600',
    lineHeight: 20,
  },
  historyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  historyMeta: {
    fontSize: 12,
  },
  deleteBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    paddingTop: spacing.xxl,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
  },
  reportContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  queryHeading: {
    fontSize: 21,
    fontWeight: '700',
    lineHeight: 28,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md + 2,
    gap: spacing.sm + 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  metaCount: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  phaseText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  timeline: {
    gap: 6,
    paddingTop: 2,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timelineLabel: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
  },
  errorText: {
    fontSize: 13,
  },
  section: {
    gap: spacing.sm,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  sourcesStrip: {
    gap: spacing.sm,
  },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  sourceTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  sourceDomain: {
    fontSize: 11.5,
  },
  reportCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
  },
});
