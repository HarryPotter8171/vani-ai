import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useTheme } from '../theme/ThemeProvider';
import {
  ApiError,
  deleteChatById,
  deleteUploadedFile,
  fetchChatById,
  fetchChatList,
  fetchModels,
  generateChatTitleRemote,
  pinChatById,
  renameChatTitle,
  streamChat,
  unpinChatById,
  uploadFilesMultipart,
  type StreamHandle,
} from '../lib/apiClient';
import {
  extractReadyFileIds,
  inferAttachmentKind,
  isImageToolName,
  normalizeUploadFile,
  resolveAttachmentImageUrl,
  resolveImageToolLabel,
  toApiAttachments,
  toChatMessageAttachments,
} from '../lib/attachments';
import {
  getAutoReadReplies,
  getAutoScrollEnabled,
  getCachedChatList,
  getMessageDensity,
  getSelectedModelKey,
  getSendOnEnter,
  getShowModelBadges,
  getTtsSpeed,
  getTtsVoiceId,
  getWebSearchDefault,
  setCachedChatList,
  setSelectedModelKey,
  type MessageDensity,
} from '../lib/storage';
import { hapticLight, hapticSelection, hapticSuccess } from '../lib/haptics';
import {
  applyComposerModeToPrompt,
  getModelDisplayMeta,
  type ComposerMode,
} from '../lib/uiHelpers';
import { radius, spacing } from '../theme/colors';
import { AttachmentSheet } from '../components/AttachmentSheet';
import { ChatComposer, type ChatComposerInputRef } from '../components/ChatComposer';
import { ChatHistoryDrawer } from '../components/ChatHistoryDrawer';
import {
  ChatOptionsSheet,
  DeleteChatModal,
  RenameChatModal,
  UserMessageOptionsSheet,
} from '../components/ChatActionSheets';
import { ImageLightboxModal } from '../components/ImageLightboxModal';
import { MessageRow } from '../components/MessageRow';
import { ModelSelectorSheet } from '../components/ModelSelectorSheet';
import { VoiceModeModal } from '../components/VoiceModeModal';
import { WelcomeEmptyState } from '../components/WelcomeEmptyState';
import { playMessageReadAloud, stopActiveAudio } from '../lib/ttsPlayer';
import type {
  ChatMessage,
  ChatSummary,
  ImagePreviewItem,
  MessageAttachment,
  ModelInfo,
  PendingAttachment,
  ProviderInfo,
} from '../types/api';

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

  // Composer attachments (uploads + remote edit references) & modes
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [userMenuMessage, setUserMenuMessage] = useState<ChatMessage | null>(null);
  const [isTemporaryChat, setIsTemporaryChat] = useState(false);
  const [autoScrollPref, setAutoScrollPref] = useState(true);
  const [sendOnEnterPref, setSendOnEnterPref] = useState(false);
  const [autoReadPref, setAutoReadPref] = useState(false);
  const [ttsVoiceIdPref, setTtsVoiceIdPref] = useState<string | null>(null);
  const [ttsSpeedPref, setTtsSpeedPref] = useState<number>(1);
  const [messageDensityPref, setMessageDensityPref] = useState<MessageDensity>('comfortable');
  const [showModelBadgesPref, setShowModelBadgesPref] = useState(true);
  const [webSearchDefaultPref, setWebSearchDefaultPref] = useState(false);
  const composerInputRef = useRef<ChatComposerInputRef | null>(null);

  // Full-screen image viewer
  const [lightboxImage, setLightboxImage] = useState<ImagePreviewItem | null>(null);

  // Voice Mode & TTS read-aloud
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  // Drawer & chat history
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [serverSearchResults, setServerSearchResults] = useState<ChatSummary[] | null>(null);
  const [isSearchingServer, setIsSearchingServer] = useState(false);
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

  // Scroll tracking
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const stickToBottomRef = useRef(true);
  const [showScrollFab, setShowScrollFab] = useState(false);

  const streamRef = useRef<StreamHandle | null>(null);
  const lastBackPressRef = useRef(0);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    return () => {
      streamRef.current?.abort();
      streamRef.current = null;
      stopActiveAudio();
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

  // Reload user chat/voice preferences whenever returning from Settings.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void Promise.all([
        getAutoScrollEnabled(),
        getSendOnEnter(),
        getAutoReadReplies(),
        getTtsVoiceId(),
        getTtsSpeed(),
        getSelectedModelKey(),
        getMessageDensity(),
        getShowModelBadges(),
        getWebSearchDefault(),
      ]).then(
        ([
          autoScroll,
          sendOnEnter,
          autoRead,
          voiceId,
          speed,
          savedModel,
          density,
          badges,
          webSearchDef,
        ]) => {
          if (!active) return;
          setAutoScrollPref(autoScroll);
          setSendOnEnterPref(sendOnEnter);
          setAutoReadPref(autoRead);
          setTtsVoiceIdPref(voiceId);
          setTtsSpeedPref(speed);
          if (savedModel) setSelectedModelKeyState(savedModel);
          setMessageDensityPref(density);
          setShowModelBadgesPref(badges);
          setWebSearchDefaultPref(webSearchDef);
        }
      );
      return () => {
        active = false;
      };
    }, [])
  );

  // Debounced server-side chat search merged cleanly with instant local filter.
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!token || !drawerOpen || trimmed.length < 2) {
      setServerSearchResults(null);
      setIsSearchingServer(false);
      return;
    }
    let active = true;
    setIsSearchingServer(true);
    const timer = setTimeout(() => {
      void fetchChatList(apiBaseUrl, token, trimmed)
        .then((res) => {
          if (active && Array.isArray(res)) setServerSearchResults(res);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setIsSearchingServer(false);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, drawerOpen, apiBaseUrl, token]);

  // Android hardware back button hierarchy:
  // lightbox -> sheet -> modal -> drawer -> double-back to exit
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (voiceOpen) {
        setVoiceOpen(false);
        return true;
      }
      if (lightboxImage) {
        setLightboxImage(null);
        return true;
      }
      if (userMenuMessage) {
        setUserMenuMessage(null);
        return true;
      }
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
    voiceOpen,
    lightboxImage,
    userMenuMessage,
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

  // --- Native Attachment Picking & Upload -----------------------------------

  const uploadSinglePending = useCallback(
    async (item: PendingAttachment) => {
      if (!token) return;
      try {
        const uploaded = await uploadFilesMultipart(apiBaseUrl, token, [
          { uri: item.uri, name: item.name, mimeType: item.mimeType },
        ]);
        const meta = uploaded[0];
        if (!meta?.id) throw new Error('Upload succeeded without a file ID.');

        setPendingAttachments((prev) =>
          prev.map((att) =>
            att.localId === item.localId
              ? {
                  ...att,
                  status: 'ready',
                  fileId: meta.id,
                  name: meta.filename || att.name,
                  mimeType: meta.mimeType || att.mimeType,
                  size: meta.size || att.size,
                  kind: meta.kind || att.kind,
                  error: undefined,
                }
              : att
          )
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await handleUnauthorized();
          return;
        }
        const message = err instanceof Error ? err.message : 'Upload failed';
        setPendingAttachments((prev) =>
          prev.map((att) =>
            att.localId === item.localId ? { ...att, status: 'error', error: message } : att
          )
        );
        showToast(message, 'error');
      }
    },
    [apiBaseUrl, token, handleUnauthorized, showToast]
  );

  const enqueueFiles = useCallback(
    (items: Array<{ uri: string; name: string; mimeType: string; size: number }>) => {
      if (items.length === 0) return;
      const queued: PendingAttachment[] = items.map((f) => {
        const normalized = normalizeUploadFile(f);
        return {
          localId: makeLocalId('att'),
          uri: normalized.uri,
          name: normalized.name,
          mimeType: normalized.mimeType,
          size: f.size || 0,
          kind: inferAttachmentKind(normalized.name, normalized.mimeType),
          status: 'uploading',
        };
      });
      setPendingAttachments((prev) => [...prev, ...queued]);
      for (const item of queued) {
        void uploadSinglePending(item);
      }
    },
    [uploadSinglePending]
  );

  const showPermissionAlert = useCallback((label: string) => {
    Alert.alert(
      `${label} permission needed`,
      `Allow ${label.toLowerCase()} access for VANI AI in Android Settings to attach files.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void Linking.openSettings() },
      ]
    );
  }, []);

  const handlePickCamera = useCallback(async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        if (!perm.canAskAgain) showPermissionAlert('Camera');
        else showToast('Camera permission is required to take a photo.', 'error');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        exif: false,
      });
      if (result.canceled || !result.assets?.length) return;
      enqueueFiles(
        result.assets.map((asset, idx) => ({
          uri: asset.uri,
          name: asset.fileName || `camera-${Date.now()}-${idx + 1}.jpg`,
          mimeType: asset.mimeType || 'image/jpeg',
          size: asset.fileSize || 0,
        }))
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to open camera', 'error');
    }
  }, [enqueueFiles, showPermissionAlert, showToast]);

  const handlePickPhotos = useCallback(async () => {
    try {
      // On Android 13+, launchImageLibraryAsync uses the native Photo Picker
      // without needing full READ_MEDIA_IMAGES approval. Only block if OS
      // strictly requires permission and denies it outright.
      if (Platform.OS !== 'android') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted && perm.accessPrivileges !== 'limited') {
          if (!perm.canAskAgain) showPermissionAlert('Photos');
          else showToast('Photo library permission is required.', 'error');
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 5,
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.length) return;
      enqueueFiles(
        result.assets.map((asset, idx) => ({
          uri: asset.uri,
          name: asset.fileName || `photo-${Date.now()}-${idx + 1}.jpg`,
          mimeType: asset.mimeType || 'image/jpeg',
          size: asset.fileSize || 0,
        }))
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to open gallery', 'error');
    }
  }, [enqueueFiles, showPermissionAlert, showToast]);

  const handlePickFiles = useCallback(async () => {
    try {
      // Use '*/*' so Android SAF never hides PDF/MD/CSV/DOCX/XLSX files whose
      // MIME type varies across OEM file managers.
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      enqueueFiles(
        result.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.name || `document-${Date.now()}`,
          mimeType: asset.mimeType || 'application/octet-stream',
          size: asset.size || 0,
        }))
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to pick files', 'error');
    }
  }, [enqueueFiles, showToast]);

  const handleRemoveAttachment = useCallback(
    (localId: string) => {
      const target = pendingAttachments.find((a) => a.localId === localId);
      setPendingAttachments((prev) => prev.filter((a) => a.localId !== localId));
      // Best-effort cleanup of newly uploaded server files (never delete existing chat images!)
      if (target?.fileId && !target.isRemoteRef && token) {
        void deleteUploadedFile(apiBaseUrl, token, target.fileId).catch(() => {});
      }
    },
    [pendingAttachments, apiBaseUrl, token]
  );

  const handleRetryAttachment = useCallback(
    (localId: string) => {
      const target = pendingAttachments.find((a) => a.localId === localId);
      if (!target) return;
      const retrying: PendingAttachment = { ...target, status: 'uploading', error: undefined };
      setPendingAttachments((prev) =>
        prev.map((a) => (a.localId === localId ? retrying : a))
      );
      void uploadSinglePending(retrying);
    },
    [pendingAttachments, uploadSinglePending]
  );

  const handleEditImageFromLightbox = useCallback(
    (img: ImagePreviewItem) => {
      setLightboxImage(null);
      if (!img.fileId) {
        showToast('This image cannot be edited because it was not saved to the server.', 'error');
        return;
      }
      const resolved = resolveAttachmentImageUrl(
        { fileId: img.fileId, imageUrl: img.uri, mimeType: img.mimeType },
        apiBaseUrl
      );
      if (!resolved) return;

      const refAttachment: PendingAttachment = {
        localId: makeLocalId('edit'),
        uri: resolved.uri,
        name: img.prompt || img.name || 'image-to-edit.png',
        mimeType: img.mimeType || 'image/png',
        size: img.size || 0,
        kind: 'image',
        status: 'ready',
        fileId: img.fileId,
        isRemoteRef: true,
      };
      setPendingAttachments((prev) => {
        if (prev.some((a) => a.fileId === img.fileId)) return prev;
        return [...prev, refAttachment];
      });
      setTimeout(() => {
        composerInputRef.current?.focus();
      }, 260);
    },
    [apiBaseUrl, showToast]
  );

  // --- Chat Lifecycle & Streaming -------------------------------------------

  const handleStop = useCallback(() => {
    streamRef.current?.abort();
    streamRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((m) =>
        m.isStreaming
          ? {
              ...m,
              isStreaming: false,
              wasInterrupted: true,
              toolStatus: undefined,
              imageToolStatus: undefined,
            }
          : m
      )
    );
  }, []);

  const handleNewChat = useCallback(() => {
    stopActiveAudio();
    setSpeakingMessageId(null);
    streamRef.current?.abort();
    streamRef.current = null;
    setIsStreaming(false);
    setActiveChatId(null);
    setMessages([]);
    setPendingAttachments([]);
    setComposerMode(null);
    setEditingMessageId(null);
    setIsTemporaryChat(false);
    setInput('');
    stickToBottomRef.current = true;
    setShowScrollFab(false);
  }, []);

  const handleToggleSpeak = useCallback(
    async (msg: ChatMessage) => {
      if (!token || !msg.content.trim()) return;
      if (speakingMessageId === msg.id) {
        stopActiveAudio();
        setSpeakingMessageId(null);
        return;
      }
      setSpeakingMessageId(msg.id);
      try {
        await playMessageReadAloud({
          baseUrl: apiBaseUrl,
          token,
          text: msg.content,
          messageId: msg.id,
          voiceId: ttsVoiceIdPref,
          speed: ttsSpeedPref,
          onFinished: () => {
            setSpeakingMessageId((curr) => (curr === msg.id ? null : curr));
          },
        });
      } catch (err) {
        setSpeakingMessageId((curr) => (curr === msg.id ? null : curr));
        if ((err as { status?: number })?.status === 401) {
          await handleUnauthorized();
          return;
        }
        showToast(err instanceof Error ? err.message : 'Unable to play audio', 'error');
      }
    },
    [apiBaseUrl, token, speakingMessageId, ttsVoiceIdPref, ttsSpeedPref, handleUnauthorized, showToast]
  );

  const handleVoiceTurnComplete = useCallback(
    (turn: { userText: string; assistantText: string; chatId?: string | null }) => {
      setMessages((prev) => [
        ...prev,
        { id: makeLocalId('u'), role: 'user', content: turn.userText },
        { id: makeLocalId('a'), role: 'assistant', content: turn.assistantText },
      ]);
      if (turn.chatId) setActiveChatId(turn.chatId);
      scrollToBottom(true);
      void refreshChats();
    },
    [scrollToBottom, refreshChats]
  );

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
        setPendingAttachments([]);
        setComposerMode(null);
        setEditingMessageId(null);
        setIsTemporaryChat(false);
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
      historyForApi: Array<{
        role: 'user' | 'assistant';
        content: string;
        attachments?: Array<
          Pick<MessageAttachment, 'id' | 'fileId' | 'name' | 'mimeType' | 'size' | 'kind'>
        >;
      }>,
      assistantId: string,
      chatIdForRequest: string | null,
      isFirstTurn: boolean,
      fileIds?: string[],
      extraOpts?: { temporary?: boolean; preferWebSearch?: boolean }
    ) => {
      if (!token) return;
      const temporaryRun = Boolean(extraOpts?.temporary);
      let streamedReplyText = '';
      setIsStreaming(true);
      stickToBottomRef.current = autoScrollPref;
      setShowScrollFab(false);

      let resolvedChatId = chatIdForRequest;
      const firstUserText = historyForApi[0]?.content || '';

      const handle = streamChat({
        baseUrl: apiBaseUrl,
        token,
        messages: historyForApi,
        fileIds,
        chatId: temporaryRun ? null : chatIdForRequest,
        model: selectedModelKey,
        temporary: temporaryRun,
        preferWebSearch: Boolean(extraOpts?.preferWebSearch),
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
            const isImgTool = isImageToolName(event.tool.name);
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                if (event.tool?.status === 'start') {
                  if (isImgTool) {
                    return {
                      ...m,
                      imageToolStatus: resolveImageToolLabel(
                        event.tool.name,
                        event.tool.displayName
                      ),
                      toolStatus: undefined,
                    };
                  }
                  return {
                    ...m,
                    toolStatus: event.tool.displayName || event.tool.name || 'Working…',
                  };
                }
                return {
                  ...m,
                  imageToolStatus: isImgTool ? undefined : m.imageToolStatus,
                  toolStatus: isImgTool ? m.toolStatus : undefined,
                  ...(event.tool?.ok === false && event.tool.error
                    ? { error: event.tool.error }
                    : {}),
                };
              })
            );
            if (stickToBottomRef.current) scrollToBottom(false);
          }

          if (event.image) {
            const img = event.image;
            const imgAtt: MessageAttachment = {
              id: img.fileId,
              fileId: img.fileId,
              name: img.prompt || 'Generated image',
              prompt: img.prompt,
              mimeType: img.mimeType || 'image/png',
              size: img.size,
              kind: 'image',
              imageUrl: img.imageUrl,
              dataBase64: img.dataBase64,
            };
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const existing = m.attachments || [];
                const alreadyAdded =
                  img.fileId && existing.some((a) => a.fileId === img.fileId);
                return {
                  ...m,
                  imageToolStatus: undefined,
                  attachments: alreadyAdded ? existing : [...existing, imgAtt],
                };
              })
            );
            if (stickToBottomRef.current) scrollToBottom(true);
          }

          if (event.delta) {
            streamedReplyText = event.replace
              ? event.delta || ''
              : streamedReplyText + (event.delta || '');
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
            if (autoScrollPref && stickToBottomRef.current) {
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
                  ? {
                      ...m,
                      error: event.error,
                      isStreaming: false,
                      toolStatus: undefined,
                      imageToolStatus: undefined,
                    }
                  : m
              )
            );
          }

          if (event.done && event.chatId && !temporaryRun) {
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
                ? {
                    ...m,
                    error: err.message,
                    isStreaming: false,
                    toolStatus: undefined,
                    imageToolStatus: undefined,
                  }
                : m
            )
          );
        },
        onComplete: () => {
          streamRef.current = null;
          setIsStreaming(false);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    isStreaming: false,
                    toolStatus: undefined,
                    imageToolStatus: undefined,
                  }
                : m
            )
          );

          if (!temporaryRun && resolvedChatId && isFirstTurn && firstUserText && token) {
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
          } else if (!temporaryRun) {
            void refreshChats();
          }

          if (autoReadPref && streamedReplyText.trim() && token) {
            setSpeakingMessageId(assistantId);
            void playMessageReadAloud({
              baseUrl: apiBaseUrl,
              token,
              text: streamedReplyText,
              messageId: assistantId,
              voiceId: ttsVoiceIdPref,
              speed: ttsSpeedPref,
              onFinished: () => {
                setSpeakingMessageId((curr) => (curr === assistantId ? null : curr));
              },
            }).catch(() => {
              setSpeakingMessageId((curr) => (curr === assistantId ? null : curr));
            });
          }
        },
      });

      streamRef.current = handle;
      if (autoScrollPref) scrollToBottom(true);
    },
    [
      apiBaseUrl,
      token,
      selectedModelKey,
      autoScrollPref,
      autoReadPref,
      ttsVoiceIdPref,
      ttsSpeedPref,
      handleUnauthorized,
      refreshChats,
      scrollToBottom,
    ]
  );

  const handleSendText = useCallback(
    (rawText: string, options?: { skipModeTransform?: boolean }) => {
      if (isStreaming || !token) return;
      if (pendingAttachments.some((a) => a.status === 'uploading')) {
        showToast('Wait for uploads to finish before sending.');
        return;
      }

      const trimmedRaw = rawText.trim();
      if (composerMode === 'deep_research' && !options?.skipModeTransform) {
        setComposerMode(null);
        setInput('');
        router.push('/research');
        return;
      }

      const text = options?.skipModeTransform
        ? trimmedRaw
        : applyComposerModeToPrompt(trimmedRaw, composerMode);

      const readyMsgAtts = toChatMessageAttachments(pendingAttachments);
      const readyApiAtts = toApiAttachments(pendingAttachments);
      const fileIds = extractReadyFileIds(pendingAttachments);
      if (!text && readyApiAtts.length === 0) return;

      const editIdx = editingMessageId
        ? messages.findIndex((m) => m.id === editingMessageId)
        : -1;
      const baseHistory = editIdx >= 0 ? messages.slice(0, editIdx) : messages;

      const userMsg: ChatMessage = {
        id: makeLocalId('u'),
        role: 'user',
        content: text,
        ...(readyMsgAtts.length > 0 ? { attachments: readyMsgAtts } : {}),
      };
      const assistantId = makeLocalId('a');
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        isStreaming: true,
      };

      const isFirstTurn = baseHistory.length === 0 && !activeChatId;
      const historyForApi = [
        ...baseHistory
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .filter((m) => !m.error && (m.content.trim().length > 0 || (m.attachments?.length ?? 0) > 0))
          .map((m) => ({
            role: m.role as 'user' | 'assistant',
            content: m.content,
            ...(m.attachments?.length
              ? {
                  attachments: m.attachments.map((a) => ({
                    id: a.id || a.fileId,
                    fileId: a.fileId || a.id,
                    name: a.name,
                    mimeType: a.mimeType,
                    size: a.size,
                    kind: a.kind,
                  })),
                }
              : {}),
          })),
        {
          role: 'user' as const,
          content: text || (readyApiAtts.length > 0 ? 'Please analyze the attached file(s).' : ''),
          ...(readyApiAtts.length > 0 ? { attachments: readyApiAtts } : {}),
        },
      ];

      const wantWebSearch = composerMode === 'web_search' || webSearchDefaultPref;
      setMessages([...baseHistory, userMsg, assistantPlaceholder]);
      setInput('');
      setPendingAttachments([]);
      setComposerMode(null);
      setEditingMessageId(null);
      sendHistory(historyForApi, assistantId, activeChatId, isFirstTurn, fileIds, {
        temporary: isTemporaryChat,
        preferWebSearch: wantWebSearch,
      });
    },
    [
      isStreaming,
      token,
      pendingAttachments,
      composerMode,
      webSearchDefaultPref,
      editingMessageId,
      isTemporaryChat,
      messages,
      activeChatId,
      sendHistory,
      showToast,
    ]
  );

  const handleCopyUserMessage = useCallback(
    async (msg: ChatMessage) => {
      if (!msg.content.trim()) return;
      await Clipboard.setStringAsync(msg.content);
      hapticSuccess();
      showToast('Copied to clipboard', 'success');
    },
    [showToast]
  );

  const handleEditResendUserMessage = useCallback((msg: ChatMessage) => {
    setEditingMessageId(msg.id);
    setInput(msg.content);
    setComposerMode(null);
    setTimeout(() => {
      composerInputRef.current?.focus();
    }, 180);
  }, []);

  const handleTogglePinChat = useCallback(
    async (chat: ChatSummary) => {
      if (!token) return;
      const nextPinned = !chat.pinned;
      try {
        if (nextPinned) {
          await pinChatById(apiBaseUrl, token, chat._id);
        } else {
          await unpinChatById(apiBaseUrl, token, chat._id);
        }
        setChats((prev) => {
          const next = prev.map((c) =>
            c._id === chat._id ? { ...c, pinned: nextPinned } : c
          );
          void setCachedChatList(next);
          return next;
        });
        showToast(nextPinned ? 'Chat pinned' : 'Chat unpinned', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update pin state', 'error');
      }
    },
    [apiBaseUrl, token, showToast]
  );

  const handleRegenerate = useCallback(() => {
    if (isStreaming || !token) return;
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
      .filter((m) => m.content.trim().length > 0 || (m.attachments?.length ?? 0) > 0)
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
        ...(m.attachments?.length
          ? {
              attachments: m.attachments.map((a) => ({
                id: a.id || a.fileId,
                fileId: a.fileId || a.id,
                name: a.name,
                mimeType: a.mimeType,
                size: a.size,
                kind: a.kind,
              })),
            }
          : {}),
      }));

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
    const found = models.find((m) => m.key === selectedModelKey);
    return found ? getModelDisplayMeta(found).shortName : selectedModelKey;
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
              hapticLight();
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
              hapticSelection();
              setModelSheetOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Select model"
            style={({ pressed }) => [
              styles.modelPill,
              { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="sparkles" size={14} color={colors.accent} />
            <Text style={[styles.modelPillText, { color: colors.text }]} numberOfLines={1}>
              {activeModelLabel}
            </Text>
            <Ionicons name="chevron-down" size={15} color={colors.textMuted} />
          </Pressable>

          <View style={styles.rightActions}>
            <Pressable
              onPress={() => {
                hapticSelection();
                setIsTemporaryChat((prev) => {
                  const next = !prev;
                  if (next) {
                    setActiveChatId(null);
                    setMessages([]);
                    showToast('Temporary chat enabled');
                  } else {
                    showToast('Standard chat restored');
                  }
                  return next;
                });
              }}
              accessibilityRole="button"
              accessibilityLabel={
                isTemporaryChat ? 'Disable temporary chat' : 'Enable temporary chat'
              }
              style={({ pressed }) => [
                styles.barIconBtnSmall,
                isTemporaryChat && { backgroundColor: colors.accentSoft },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons
                name={isTemporaryChat ? 'eye-off' : 'eye-off-outline'}
                size={20}
                color={isTemporaryChat ? colors.accent : colors.text}
              />
            </Pressable>
            <Pressable
              onPress={() => {
                hapticLight();
                handleNewChat();
              }}
              accessibilityRole="button"
              accessibilityLabel="New chat"
              style={({ pressed }) => [styles.barIconBtnSmall, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="create-outline" size={21} color={colors.text} />
            </Pressable>
          </View>
        </View>

        {isTemporaryChat ? (
          <View
            style={[
              styles.tempBanner,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
              },
            ]}
          >
            <Ionicons name="eye-off-outline" size={14} color={colors.accent} />
            <Text style={[styles.tempBannerText, { color: colors.textSecondary }]}>
              Temporary Chat • Won't appear in history or update memory
            </Text>
          </View>
        ) : null}

        {/* Main Content */}
        <View style={styles.flex}>
          {isLoadingChat ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          ) : messages.length === 0 ? (
            <WelcomeEmptyState
              userName={user?.name}
              onSelectPrompt={(prompt) => handleSendText(prompt, { skipModeTransform: true })}
              onOpenResearch={() => router.push('/research')}
            />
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
                  isSpeaking={speakingMessageId === item.id}
                  compact={messageDensityPref === 'compact'}
                  showModelBadge={showModelBadgesPref}
                  apiBaseUrl={apiBaseUrl}
                  authToken={token}
                  onRegenerate={handleRegenerate}
                  onToggleSpeak={(msg) => {
                    void handleToggleSpeak(msg);
                  }}
                  onOpenImage={setLightboxImage}
                  onLongPressUserMessage={(msg) => setUserMenuMessage(msg)}
                />
              )}
            />
          )}

          {showScrollFab ? (
            <Pressable
              onPress={() => {
                hapticLight();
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
              <Ionicons name="arrow-down" size={16} color={colors.text} />
              <Text style={[styles.scrollFabText, { color: colors.text }]}>Latest</Text>
            </Pressable>
          ) : null}
        </View>

        <ChatComposer
          value={input}
          onChangeText={setInput}
          onSend={() => handleSendText(input)}
          onStop={handleStop}
          onAttachPress={() => {
            Keyboard.dismiss();
            setAttachmentsOpen(true);
          }}
          onVoicePress={() => {
            stopActiveAudio();
            setSpeakingMessageId(null);
            Keyboard.dismiss();
            setVoiceOpen(true);
          }}
          isStreaming={isStreaming}
          keyboardOpen={keyboardOpen}
          attachments={pendingAttachments}
          authToken={token}
          activeMode={composerMode}
          onClearMode={() => setComposerMode(null)}
          sendOnEnter={sendOnEnterPref}
          isEditingMessage={Boolean(editingMessageId)}
          onCancelEdit={() => {
            setEditingMessageId(null);
            setInput('');
          }}
          onRemoveAttachment={handleRemoveAttachment}
          onRetryAttachment={handleRetryAttachment}
          inputRef={composerInputRef}
        />
      </KeyboardAvoidingView>

      {/* Swipeable Chat History Drawer */}
      <ChatHistoryDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        chats={chats}
        serverSearchResults={serverSearchResults}
        isSearchingServer={isSearchingServer}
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
        onOpenChatOptions={(chat) => setOptionsChat(chat)}
        onOpenLibrary={() => router.push('/library')}
        onOpenResearch={() => router.push('/research')}
        onOpenMemory={() => router.push('/memory')}
        onOpenSettings={() => router.push('/settings')}
        user={user}
      />

      <VoiceModeModal
        visible={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        apiBaseUrl={apiBaseUrl}
        token={token}
        chatId={activeChatId}
        modelKey={selectedModelKey}
        existingMessages={messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .filter((m) => m.content.trim().length > 0)
          .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }))}
        onTurnComplete={handleVoiceTurnComplete}
        onUnauthorized={handleUnauthorized}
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

      <AttachmentSheet
        visible={attachmentsOpen}
        onClose={() => setAttachmentsOpen(false)}
        onPickCamera={() => {
          void handlePickCamera();
        }}
        onPickPhotos={() => {
          void handlePickPhotos();
        }}
        onPickFiles={() => {
          void handlePickFiles();
        }}
        onSelectWebSearch={() => {
          setComposerMode('web_search');
          setTimeout(() => composerInputRef.current?.focus(), 180);
        }}
        onSelectDeepResearch={() => {
          router.push('/research');
        }}
        onSelectGenerateImage={() => {
          setComposerMode('image_gen');
          setTimeout(() => composerInputRef.current?.focus(), 180);
        }}
      />

      <ImageLightboxModal
        image={lightboxImage}
        apiBaseUrl={apiBaseUrl}
        token={token}
        onClose={() => setLightboxImage(null)}
        onEditImage={handleEditImageFromLightbox}
      />

      <ChatOptionsSheet
        chat={optionsChat}
        onClose={() => setOptionsChat(null)}
        onTogglePinPress={(chat) => {
          setOptionsChat(null);
          void handleTogglePinChat(chat);
        }}
        onRenamePress={(chat) => {
          setOptionsChat(null);
          setRenameChat(chat);
        }}
        onDeletePress={(chat) => {
          setOptionsChat(null);
          setDeleteChat(chat);
        }}
      />

      <UserMessageOptionsSheet
        message={userMenuMessage}
        onClose={() => setUserMenuMessage(null)}
        onCopyPress={(msg) => {
          void handleCopyUserMessage(msg);
        }}
        onEditResendPress={handleEditResendUserMessage}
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
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  barIconBtnSmall: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginHorizontal: spacing.md,
    marginTop: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  tempBannerText: {
    fontSize: 11.5,
    fontWeight: '600',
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
  messageList: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
  scrollFab: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: spacing.md,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: spacing.md + 2,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  scrollFabText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
