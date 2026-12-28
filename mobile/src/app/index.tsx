import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeProvider';
import {
  ApiError,
  deleteChatById,
  fetchChatById,
  fetchChatList,
  fetchModels,
  generateChatTitleRemote,
  renameChatTitle,
  streamChat,
  type StreamHandle,
} from '../lib/apiClient';
import {
  getCachedChatList,
  getSelectedModelKey,
  setCachedChatList,
  setSelectedModelKey,
} from '../lib/storage';
import { STARTER_PROMPTS } from '../lib/constants';
import { radius, spacing } from '../theme/colors';
import { ChatComposer } from '../components/ChatComposer';
import { ChatHistoryDrawer } from '../components/ChatHistoryDrawer';
import {
  AttachmentsPreviewSheet,
  ChatOptionsSheet,
  DeleteChatModal,
  RenameChatModal,
} from '../components/ChatActionSheets';
import { MessageRow } from '../components/MessageRow';
import { ModelSelectorSheet } from '../components/ModelSelectorSheet';
import type { ChatMessage, ChatSummary, ModelInfo, ProviderInfo } from '../types/api';

function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function ChatScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const { token, user, apiBaseUrl, handleUnauthorized } = useAuth();
  const insets = useSafeAreaInsets();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoadingChat, setIsLoadingChat] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // Drawer & chat history
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshingChats, setIsRefreshingChats] = useState(false);
  const [optionsChat, setOptionsChat] = useState<ChatSummary | null>(null);
  const [renameChat, setRenameChat] = useState<ChatSummary | null>(null);
  const [deleteChat, setDeleteChat] = useState<ChatSummary | null>(null);

  // Model selector
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [selectedModelKey, setSelectedModelKeyState] = useState('auto');
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);

  // Phase 2 attachment preview sheet
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);

  // Scroll tracking
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const stickToBottomRef = useRef(true);
  const [showScrollFab, setShowScrollFab] = useState(false);

  const streamRef = useRef<StreamHandle | null>(null);
  const lastBackPressRef = useRef(0);

  // Track keyboard state cleanly for safe-area bottom inset
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Abort any live stream on unmount
  useEffect(() => {
    return () => {
      streamRef.current?.abort();
      streamRef.current = null;
    };
  }, []);

  const refreshChats = useCallback(async () => {
    if (!token) return;
    setIsRefreshingChats(true);
    try {
      const list = await fetchChatList(apiBaseUrl, token);
      if (Array.isArray(list)) {
        setChats(list);
        void setCachedChatList(list);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
      }
    } finally {
      setIsRefreshingChats(false);
    }
  }, [apiBaseUrl, token, handleUnauthorized]);

  const loadModels = useCallback(async () => {
    if (!token) return;
    setIsLoadingModels(true);
    setModelsError(null);
    try {
      const data = await fetchModels(apiBaseUrl, token);
      setModels(Array.isArray(data.models) ? data.models : []);
      setProviders(Array.isArray(data.providers) ? data.providers : []);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await handleUnauthorized();
        return;
      }
      setModelsError(err instanceof Error ? err.message : 'Unable to load models');
    } finally {
      setIsLoadingModels(false);
    }
  }, [apiBaseUrl, token, handleUnauthorized]);

  // Hydrate cached chats + selected model instantly, then fetch fresh lists
  useEffect(() => {
    if (!token) return;
    let active = true;
    void Promise.all([getCachedChatList(), getSelectedModelKey()]).then(
      ([cached, savedModel]) => {
        if (!active) return;
        if (cached.length > 0) setChats(cached);
        if (savedModel) setSelectedModelKeyState(savedModel);
      }
    );
    void refreshChats();
    void loadModels();
    return () => {
      active = false;
    };
  }, [token, refreshChats, loadModels]);

  // Android hardware back button hierarchy:
  // sheet -> modal -> drawer -> double-back to exit
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (attachmentsOpen) {
        setAttachmentsOpen(false);
        return true;
      }
      if (modelSheetOpen) {
        setModelSheetOpen(false);
        return true;
      }
      if (renameChat) {
        setRenameChat(null);
        return true;
      }
      if (deleteChat) {
        setDeleteChat(null);
        return true;
      }
      if (optionsChat) {
        setOptionsChat(null);
        return true;
      }
      if (drawerOpen) {
        setDrawerOpen(false);
        return true;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        BackHandler.exitApp();
        return true;
      }
      lastBackPressRef.current = now;
      showToast('Press back again to exit');
      return true;
    });
    return () => sub.remove();
  }, [
    attachmentsOpen,
    modelSheetOpen,
    renameChat,
    deleteChat,
    optionsChat,
    drawerOpen,
    showToast,
  ]);

  const scrollToBottom = useCallback((animated = true) => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated });
    });
  }, []);

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const nearBottom = distanceFromBottom < 120;
    stickToBottomRef.current = nearBottom;
    setShowScrollFab(!nearBottom && contentSize.height > layoutMeasurement.height + 100);
  }, []);

  const handleSelectModel = useCallback((modelKey: string) => {
    setSelectedModelKeyState(modelKey);
    void setSelectedModelKey(modelKey);
  }, []);

  const handleStop = useCallback(() => {
    streamRef.current?.abort();
    streamRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((m) =>
        m.isStreaming
          ? { ...m, isStreaming: false, wasInterrupted: true, toolStatus: undefined }
          : m
      )
    );
  }, []);

  const handleNewChat = useCallback(() => {
    streamRef.current?.abort();
    streamRef.current = null;
    setIsStreaming(false);
    setActiveChatId(null);
    setMessages([]);
    setInput('');
    stickToBottomRef.current = true;
    setShowScrollFab(false);
  }, []);

  const handleSelectChat = useCallback(
    async (chatId: string) => {
      if (!token) return;
      streamRef.current?.abort();
      streamRef.current = null;
      setIsStreaming(false);
      setIsLoadingChat(true);
      try {
        const detail = await fetchChatById(apiBaseUrl, token, chatId);
        setActiveChatId(detail._id);
        const mapped: ChatMessage[] = (detail.messages || [])
          .filter((m) => m.role !== 'system')
          .map((m, idx) => ({
            id: m._id || `${detail._id}_${idx}`,
            role: m.role,
            content: m.content || '',
            attachments: m.attachments,
            meta: m.meta,
            wasInterrupted: m.wasInterrupted,
            createdAt: m.createdAt,
          }));
        setMessages(mapped);
        stickToBottomRef.current = true;
        scrollToBottom(false);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleUnauthorized();
          return;
        }
        showToast(
          err instanceof Error ? err.message : 'Unable to load conversation',
          'error'
        );
      } finally {
        setIsLoadingChat(false);
      }
    },
    [apiBaseUrl, token, handleUnauthorized, scrollToBottom, showToast]
  );

  const sendHistory = useCallback(
    (
      historyForApi: Array<{ role: 'user' | 'assistant'; content: string }>,
      assistantId: string,
      chatIdForRequest: string | null,
      isFirstTurn: boolean
    ) => {
      if (!token) return;
      setIsStreaming(true);
      stickToBottomRef.current = true;
      setShowScrollFab(false);

      let resolvedChatId = chatIdForRequest;
      const firstUserText = historyForApi[0]?.content || '';

      const handle = streamChat({
        baseUrl: apiBaseUrl,
        token,
        messages: historyForApi,
        chatId: chatIdForRequest,
        model: selectedModelKey,
        onEvent: (event) => {
          if (event.meta) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      meta: {
                        ...m.meta,
                        model: event.meta?.displayName || event.meta?.model || event.meta?.modelKey,
                        provider: event.meta?.provider,
                      },
                    }
                  : m
              )
            );
          }

          if (event.tool) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      toolStatus:
                        event.tool?.status === 'start'
                          ? event.tool.displayName || event.tool.name || 'Working…'
                          : undefined,
                    }
                  : m
              )
            );
          }

          if (event.delta) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: event.replace ? event.delta || '' : m.content + (event.delta || ''),
                    }
                  : m
              )
            );
            if (stickToBottomRef.current) {
              scrollToBottom(false);
            }
          }

          if (event.usage) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      meta: {
                        ...m.meta,
                        inputTokens: event.usage?.inputTokens,
                        outputTokens: event.usage?.outputTokens,
                        costUsd: event.usage?.costUsd,
                        latencyMs: event.usage?.latencyMs,
                      },
                    }
                  : m
              )
            );
          }

          if (event.error) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, error: event.error, isStreaming: false, toolStatus: undefined }
                  : m
              )
            );
          }

          if (event.done && event.chatId) {
            resolvedChatId = String(event.chatId);
            setActiveChatId(resolvedChatId);
          }
        },
        onError: (err) => {
          streamRef.current = null;
          setIsStreaming(false);
          if (err.status === 401) {
            void handleUnauthorized();
            return;
          }
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, error: err.message, isStreaming: false, toolStatus: undefined }
                : m
            )
          );
        },
        onComplete: () => {
          streamRef.current = null;
          setIsStreaming(false);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, isStreaming: false, toolStatus: undefined } : m
            )
          );

          if (resolvedChatId && isFirstTurn && firstUserText && token) {
            void generateChatTitleRemote(apiBaseUrl, token, resolvedChatId, firstUserText)
              .then(async (res) => {
                if (res.generated && res.title && resolvedChatId) {
                  await renameChatTitle(apiBaseUrl, token, resolvedChatId, res.title);
                }
              })
              .catch(() => {})
              .finally(() => {
                void refreshChats();
              });
          } else {
            void refreshChats();
          }
        },
      });

      streamRef.current = handle;
      scrollToBottom(true);
    },
    [apiBaseUrl, token, selectedModelKey, handleUnauthorized, refreshChats, scrollToBottom]
  );

  const handleSendText = useCallback(
    (rawText: string) => {
      const text = rawText.trim();
      if (!text || isStreaming || !token) return;

      const userMsg: ChatMessage = {
        id: makeLocalId('u'),
        role: 'user',
        content: text,
      };
      const assistantId = makeLocalId('a');
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        isStreaming: true,
      };

      const isFirstTurn = messages.length === 0 && !activeChatId;
      const historyForApi = [
        ...messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .filter((m) => !m.error && m.content.trim().length > 0)
          .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
        { role: 'user' as const, content: text },
      ];

      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setInput('');
      sendHistory(historyForApi, assistantId, activeChatId, isFirstTurn);
    },
    [isStreaming, token, messages, activeChatId, sendHistory]
  );

  const handleRegenerate = useCallback(() => {
    if (isStreaming || !token) return;
    // Drop the trailing assistant message and re-send up through the last user turn
    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) return;

    const kept = messages.slice(0, lastUserIdx + 1);
    const assistantId = makeLocalId('a');
    const historyForApi = kept
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .filter((m) => m.content.trim().length > 0)
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

    setMessages([...kept, { id: assistantId, role: 'assistant', content: '', isStreaming: true }]);
    sendHistory(historyForApi, assistantId, activeChatId, false);
  }, [isStreaming, token, messages, activeChatId, sendHistory]);

  const handleRenameSubmit = useCallback(
    async (chatId: string, title: string) => {
      if (!token) return;
      try {
        await renameChatTitle(apiBaseUrl, token, chatId, title);
        setChats((prev) => {
          const next = prev.map((c) => (c._id === chatId ? { ...c, title } : c));
          void setCachedChatList(next);
          return next;
        });
        showToast('Chat renamed', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Rename failed', 'error');
      }
    },
    [apiBaseUrl, token, showToast]
  );

  const handleDeleteConfirm = useCallback(
    async (chatId: string) => {
      if (!token) return;
      try {
        await deleteChatById(apiBaseUrl, token, chatId);
        setChats((prev) => {
          const next = prev.filter((c) => c._id !== chatId);
          void setCachedChatList(next);
          return next;
        });
        if (activeChatId === chatId) {
          handleNewChat();
        }
        showToast('Chat deleted', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
      }
    },
    [apiBaseUrl, token, activeChatId, handleNewChat, showToast]
  );

  const activeModelLabel = useMemo(() => {
    if (selectedModelKey === 'auto') return 'Auto';
    return models.find((m) => m.key === selectedModelKey)?.displayName || selectedModelKey;
  }, [selectedModelKey, models]);

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return messages[i].id;
    }
    return null;
  }, [messages]);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Top App Bar */}
        <View
          style={[
            styles.appBar,
            {
              paddingTop: insets.top + spacing.xs,
              borderBottomColor: colors.borderSubtle,
              backgroundColor: colors.background,
            },
          ]}
        >
          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setDrawerOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Open chat history"
            style={({ pressed }) => [styles.barIconBtn, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name="menu" size={24} color={colors.text} />
          </Pressable>

          <Pressable
            onPress={() => {
              Keyboard.dismiss();
              void Haptics.selectionAsync();
              setModelSheetOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Select model"
            style={({ pressed }) => [
              styles.modelPill,
              { backgroundColor: colors.surface, borderColor: colors.border },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="sparkles" size={14} color={colors.accent} />
            <Text style={[styles.modelPillText, { color: colors.text }]} numberOfLines={1}>
              {activeModelLabel}
            </Text>
            <Ionicons name="chevron-down" size={15} color={colors.textMuted} />
          </Pressable>

          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              handleNewChat();
            }}
            accessibilityRole="button"
            accessibilityLabel="New chat"
            style={({ pressed }) => [styles.barIconBtn, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name="create-outline" size={22} color={colors.text} />
          </Pressable>
        </View>

        {/* Main Content */}
        <View style={styles.flex}>
          {isLoadingChat ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          ) : messages.length === 0 ? (
            <ScrollView
              contentContainerStyle={styles.emptyScroll}
              keyboardShouldPersistTaps="handled"
            >
              <View style={[styles.greetingIcon, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="sparkles" size={26} color={colors.accent} />
              </View>
              <Text style={[styles.greetingTitle, { color: colors.text }]}>
                {user?.name ? `Hi ${user.name.split(' ')[0]}` : 'Hello'}
              </Text>
              <Text style={[styles.greetingSubtitle, { color: colors.textSecondary }]}>
                What can I help you with today?
              </Text>

              <View style={styles.starterGrid}>
                {STARTER_PROMPTS.map((item) => (
                  <Pressable
                    key={item.title}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      handleSendText(item.prompt);
                    }}
                    style={({ pressed }) => [
                      styles.starterCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Ionicons name={item.icon} size={20} color={colors.accent} />
                    <Text style={[styles.starterTitle, { color: colors.text }]}>
                      {item.title}
                    </Text>
                    <Text
                      style={[styles.starterSubtitle, { color: colors.textMuted }]}
                      numberOfLines={2}
                    >
                      {item.subtitle}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          ) : (
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.messageList}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              onScroll={handleScroll}
              scrollEventThrottle={32}
              renderItem={({ item }) => (
                <MessageRow
                  message={item}
                  isLastAssistant={item.id === lastAssistantId}
                  isBusy={isStreaming}
                  onRegenerate={handleRegenerate}
                />
              )}
            />
          )}

          {showScrollFab ? (
            <Pressable
              onPress={() => {
                stickToBottomRef.current = true;
                setShowScrollFab(false);
                scrollToBottom(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Scroll to bottom"
              style={({ pressed }) => [
                styles.scrollFab,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name="arrow-down" size={20} color={colors.text} />
            </Pressable>
          ) : null}
        </View>

        <ChatComposer
          value={input}
          onChangeText={setInput}
          onSend={() => handleSendText(input)}
          onStop={handleStop}
          onAttachPress={() => setAttachmentsOpen(true)}
          isStreaming={isStreaming}
          keyboardOpen={keyboardOpen}
        />
      </KeyboardAvoidingView>

      {/* Swipeable Chat History Drawer */}
      <ChatHistoryDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        chats={chats}
        activeChatId={activeChatId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        isRefreshing={isRefreshingChats}
        onRefresh={() => {
          void refreshChats();
        }}
        onSelectChat={(id) => {
          void handleSelectChat(id);
        }}
        onNewChat={handleNewChat}
        onLongPressChat={(chat) => setOptionsChat(chat)}
        onOpenSettings={() => router.push('/settings')}
        user={user}
      />

      {/* Sheets & Dialogs */}
      <ModelSelectorSheet
        visible={modelSheetOpen}
        onClose={() => setModelSheetOpen(false)}
        models={models}
        providers={providers}
        selectedModelKey={selectedModelKey}
        onSelect={handleSelectModel}
        isLoading={isLoadingModels}
        error={modelsError}
        onRetry={() => {
          void loadModels();
        }}
      />

      <AttachmentsPreviewSheet
        visible={attachmentsOpen}
        onClose={() => setAttachmentsOpen(false)}
      />

      <ChatOptionsSheet
        chat={optionsChat}
        onClose={() => setOptionsChat(null)}
        onRenamePress={(chat) => {
          setOptionsChat(null);
          setRenameChat(chat);
        }}
        onDeletePress={(chat) => {
          setOptionsChat(null);
          setDeleteChat(chat);
        }}
      />

      <RenameChatModal
        chat={renameChat}
        onClose={() => setRenameChat(null)}
        onSubmit={handleRenameSubmit}
      />

      <DeleteChatModal
        chat={deleteChat}
        onClose={() => setDeleteChat(null)}
        onConfirm={handleDeleteConfirm}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  barIconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    maxWidth: '62%',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md + 2,
  },
  modelPillText: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xxl,
  },
  greetingIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  greetingTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  greetingSubtitle: {
    fontSize: 16,
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
  },
  starterGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm + 2,
  },
  starterCard: {
    width: '48.3%',
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md + 2,
    gap: spacing.xs + 2,
    minHeight: 112,
  },
  starterTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    marginTop: spacing.xs,
  },
  starterSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  messageList: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  scrollFab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.md,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
