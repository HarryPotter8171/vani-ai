import { SseParser } from './sseParser';
import { normalizeUploadFile } from './attachments';
import {
  friendlyHttpErrorMessage,
  isCloudflareChallenge,
  sendMultipartXhr,
  type XhrLike,
} from './httpHelpers';
export { friendlyHttpErrorMessage, isCloudflareChallenge, type XhrLike };
import type {
  AuthResponse,
  AuthUser,
  ChatDetail,
  ChatSseEvent,
  ChatSummary,
  CustomInstructions,
  MediaLibraryItem,
  MemoryCategory,
  MemoryItem,
  MemoryListResponse,
  MessageAttachment,
  ModelsResponse,
  ResearchDetail,
  ResearchSseEvent,
  ResearchSummary,
  TtsVoiceOption,
  UploadedFileMeta,
  UserSettingsResponse,
  VoiceSession,
  VoiceSttResponse,
  VoiceTtsResponse,
} from '../types/api';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
}

async function apiRequest<T>(
  baseUrl: string,
  path: string,
  { method = 'GET', body, token, signal }: RequestOptions = {},
  attempt = 0
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Request cancelled.'
        : 'Unable to reach VANI servers. Check your connection or API URL.';
    throw new ApiError(msg, 0, 'NETWORK_ERROR');
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const cfChallenge = isCloudflareChallenge(res.headers.get('cf-mitigated'), text);
  if (res.status === 429 && !cfChallenge && attempt < 1) {
    await new Promise((r) => setTimeout(r, 1500));
    return apiRequest<T>(baseUrl, path, { method, body, token, signal }, attempt + 1);
  }

  let json: Record<string, unknown> | null = null;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }
  }

  if (!res.ok) {
    const message = friendlyHttpErrorMessage(res.status, json, 'Request failed', cfChallenge);
    const code = cfChallenge
      ? 'CLOUDFLARE_CHALLENGE'
      : typeof json?.code === 'string'
        ? json.code
        : undefined;
    throw new ApiError(message, res.status, code);
  }

  return (json as T) ?? ({} as T);
}

// --- Auth --------------------------------------------------------------------

export function loginWithGoogleMobile(
  baseUrl: string,
  idToken: string
): Promise<AuthResponse> {
  return apiRequest<AuthResponse>(baseUrl, '/auth/google-mobile', {
    method: 'POST',
    body: { idToken },
  });
}

export function loginMobileDev(
  baseUrl: string,
  payload?: { email?: string; name?: string }
): Promise<AuthResponse> {
  return apiRequest<AuthResponse>(baseUrl, '/auth/mobile-dev-login', {
    method: 'POST',
    body: payload ?? {},
  });
}

export function fetchMe(baseUrl: string, token: string): Promise<{ user: AuthUser }> {
  return apiRequest<{ user: AuthUser }>(baseUrl, '/auth/me', { token });
}

export function logoutBackend(baseUrl: string, token: string | null): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>(baseUrl, '/auth/logout', {
    method: 'POST',
    token,
  });
}

// --- Models ------------------------------------------------------------------

export function fetchModels(baseUrl: string, token: string): Promise<ModelsResponse> {
  return apiRequest<ModelsResponse>(baseUrl, '/models', { token });
}

// --- Health & Latency --------------------------------------------------------

export async function checkBackendHealth(
  baseUrl: string
): Promise<{ online: boolean; latencyMs: number | null }> {
  const rootUrl = baseUrl.replace(/\/api\/?$/, '');
  const started = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(`${rootUrl}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { online: false, latencyMs: null };
    return { online: true, latencyMs: Math.max(1, Date.now() - started) };
  } catch {
    return { online: false, latencyMs: null };
  }
}

// --- User Settings (Memory toggle + Custom Instructions) ---------------------

export function fetchUserSettings(
  baseUrl: string,
  token: string
): Promise<UserSettingsResponse> {
  return apiRequest<UserSettingsResponse>(baseUrl, '/memory/settings', { token });
}

export function updateUserSettings(
  baseUrl: string,
  token: string,
  patch: {
    enabled?: boolean;
    customInstructions?: Partial<CustomInstructions>;
  }
): Promise<UserSettingsResponse> {
  return apiRequest<UserSettingsResponse>(baseUrl, '/memory/settings', {
    method: 'PATCH',
    token,
    body: patch,
  });
}

export function clearAllMemories(
  baseUrl: string,
  token: string
): Promise<{ deletedCount?: number; deleted?: number }> {
  return apiRequest(baseUrl, '/memory/clear', {
    method: 'POST',
    token,
    body: {},
  });
}

export function fetchTtsVoices(
  baseUrl: string,
  token: string
): Promise<{ voices: TtsVoiceOption[]; defaultVoiceId: string }> {
  return apiRequest(baseUrl, '/tts/voices', { token });
}

export function fetchMediaLibrary(
  baseUrl: string,
  token: string
): Promise<{ items: MediaLibraryItem[]; total: number }> {
  return apiRequest(baseUrl, '/chat/media', { token });
}

export function deleteAllChats(
  baseUrl: string,
  token: string
): Promise<{ deleted: boolean; deletedCount: number }> {
  return apiRequest(baseUrl, '/chat', {
    method: 'DELETE',
    token,
  });
}

// --- Files -------------------------------------------------------------------

export interface UploadableLocalFile {
  uri: string;
  name: string;
  mimeType: string;
}



export function buildMultipartUploadFormData(files: UploadableLocalFile[]): FormData {
  const form = new FormData();
  for (const raw of files) {
    const file = normalizeUploadFile(raw);
    form.append('files', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    } as unknown as Blob);
  }
  return form;
}

/**
 * Upload one or more files via multipart `POST /api/files/upload` using native
 * XMLHttpRequest instead of `expo/fetch`, because Expo's winter fetch polyfill
 * throws `Unsupported FormDataPart implementation` for React Native `{ uri, name, type }`
 * parts on Android. Leaves `Content-Type` unset so OkHttp adds the boundary.
 */
export async function uploadFilesMultipart(
  baseUrl: string,
  token: string,
  files: UploadableLocalFile[],
  attempt = 0,
  xhrFactory?: () => XhrLike
): Promise<UploadedFileMeta[]> {
  const form = buildMultipartUploadFormData(files);
  let res: { status: number; responseText: string; cfMitigated: string | null };
  try {
    res = await sendMultipartXhr(`${baseUrl}/files/upload`, token, form, { xhrFactory });
  } catch (err) {
    if (err instanceof Error && err.message === 'TIMEOUT') {
      throw new ApiError('Upload timed out. Please try again.', 0, 'TIMEOUT');
    }
    const detail =
      err instanceof Error && err.message && err.message !== 'NETWORK_ERROR'
        ? ` (${err.message})`
        : '';
    throw new ApiError(
      `Upload failed. Check your connection and try again.${detail}`,
      0,
      'NETWORK_ERROR'
    );
  }

  const text = res.responseText || '';
  const cfChallenge = isCloudflareChallenge(res.cfMitigated, text);
  if (res.status === 429 && !cfChallenge && attempt < 1) {
    await new Promise((r) => setTimeout(r, 1500));
    return uploadFilesMultipart(baseUrl, token, files, attempt + 1, xhrFactory);
  }

  let json: Record<string, unknown> | null = null;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }
  }

  if (res.status < 200 || res.status >= 300) {
    const message = friendlyHttpErrorMessage(res.status, json, 'Upload failed', cfChallenge);
    const code = cfChallenge
      ? 'CLOUDFLARE_CHALLENGE'
      : typeof json?.code === 'string'
        ? json.code
        : undefined;
    throw new ApiError(message, res.status, code);
  }

  return Array.isArray(json?.files) ? (json.files as UploadedFileMeta[]) : [];
}

export function deleteUploadedFile(
  baseUrl: string,
  token: string,
  fileId: string
): Promise<void> {
  return apiRequest<void>(baseUrl, `/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    token,
  });
}

// --- Memory ------------------------------------------------------------------

export function fetchMemories(
  baseUrl: string,
  token: string,
  params?: { q?: string; category?: MemoryCategory | 'all'; limit?: number }
): Promise<MemoryListResponse> {
  const qs = new URLSearchParams();
  qs.set('limit', String(params?.limit ?? 100));
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  if (params?.category && params.category !== 'all') qs.set('category', params.category);
  return apiRequest<MemoryListResponse>(baseUrl, `/memory?${qs.toString()}`, { token });
}

export function createMemoryItem(
  baseUrl: string,
  token: string,
  payload: { content: string; category?: MemoryCategory }
): Promise<{ memory: MemoryItem; deduplicated?: boolean }> {
  return apiRequest(baseUrl, '/memory', {
    method: 'POST',
    token,
    body: {
      content: payload.content,
      category: payload.category || 'fact',
      source: 'manual',
    },
  });
}

export function updateMemoryItem(
  baseUrl: string,
  token: string,
  id: string,
  payload: { content?: string; category?: MemoryCategory }
): Promise<{ memory: MemoryItem }> {
  return apiRequest(baseUrl, `/memory/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function deleteMemoryItem(
  baseUrl: string,
  token: string,
  id: string
): Promise<{ deleted: boolean }> {
  return apiRequest(baseUrl, `/memory/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
  });
}

// --- Voice & TTS -------------------------------------------------------------

export function createVoiceSession(
  baseUrl: string,
  token: string,
  payload?: { chatId?: string | null; mode?: string }
): Promise<{ session: VoiceSession }> {
  return apiRequest(baseUrl, '/voice/session', {
    method: 'POST',
    token,
    body: {
      mode: payload?.mode || 'push-to-talk',
      ...(payload?.chatId ? { chatId: payload.chatId } : {}),
    },
  });
}

export function deleteVoiceSession(
  baseUrl: string,
  token: string,
  sessionId: string
): Promise<unknown> {
  return apiRequest(baseUrl, `/voice/session/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    token,
  });
}

export function interruptVoiceSession(
  baseUrl: string,
  token: string,
  sessionId: string
): Promise<unknown> {
  return apiRequest(baseUrl, '/voice/interrupt', {
    method: 'POST',
    token,
    body: { sessionId },
  });
}

export async function transcribeVoiceAudio(
  baseUrl: string,
  token: string,
  params: {
    uri: string;
    mimeType: string;
    name?: string;
    sessionId?: string;
    language?: string;
  }
): Promise<VoiceSttResponse> {
  const form = new FormData();
  form.append('audio', {
    uri: params.uri,
    name: params.name || `voice-${Date.now()}.m4a`,
    type: params.mimeType || 'audio/mp4',
  } as unknown as Blob);
  if (params.sessionId) {
    form.append('sessionId', params.sessionId);
  }
  if (params.language && params.language !== 'auto') {
    form.append('language', params.language);
  }

  let res: { status: number; responseText: string; cfMitigated: string | null };
  try {
    res = await sendMultipartXhr(`${baseUrl}/voice/stt`, token, form);
  } catch {
    throw new ApiError('Unable to reach voice transcription service.', 0, 'NETWORK_ERROR');
  }

  const text = res.responseText || '';
  const cfChallenge = isCloudflareChallenge(res.cfMitigated, text);
  let json: Record<string, unknown> | null = null;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }
  }
  if (res.status < 200 || res.status >= 300) {
    const message = friendlyHttpErrorMessage(
      res.status,
      json,
      'Transcription failed',
      cfChallenge
    );
    const code = cfChallenge
      ? 'CLOUDFLARE_CHALLENGE'
      : typeof json?.code === 'string'
        ? json.code
        : undefined;
    throw new ApiError(message, res.status, code);
  }
  return (json as unknown as VoiceSttResponse) ?? { transcript: '' };
}

export function synthesizeVoiceTts(
  baseUrl: string,
  token: string,
  payload: { text: string; sessionId?: string; voice?: string; speed?: number }
): Promise<VoiceTtsResponse> {
  return apiRequest<VoiceTtsResponse>(baseUrl, '/voice/tts', {
    method: 'POST',
    token,
    body: payload,
  });
}

// --- Deep Research -----------------------------------------------------------

export function listResearchRuns(
  baseUrl: string,
  token: string
): Promise<ResearchSummary[]> {
  return apiRequest<ResearchSummary[]>(baseUrl, '/research', { token });
}

export function getResearchRun(
  baseUrl: string,
  token: string,
  sessionId: string
): Promise<ResearchDetail> {
  return apiRequest<ResearchDetail>(
    baseUrl,
    `/research/sessions/${encodeURIComponent(sessionId)}`,
    { token }
  );
}

export function cancelResearchRun(
  baseUrl: string,
  token: string,
  sessionId: string
): Promise<{ ok: boolean; status: string }> {
  return apiRequest(
    baseUrl,
    `/research/sessions/${encodeURIComponent(sessionId)}/cancel`,
    { method: 'POST', token, body: { reason: 'Cancelled by user' } }
  );
}

export function deleteResearchRun(
  baseUrl: string,
  token: string,
  sessionId: string
): Promise<{ deleted: boolean; id: string }> {
  return apiRequest(
    baseUrl,
    `/research/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE', token }
  );
}

export function streamResearchRun(params: {
  baseUrl: string;
  token: string;
  query: string;
  onEvent: (event: ResearchSseEvent) => void;
  onError: (err: ApiError) => void;
  onComplete: () => void;
}): StreamHandle {
  const xhr = new XMLHttpRequest();
  const parser = new SseParser();
  let lastProcessedLength = 0;
  let aborted = false;
  let settled = false;

  const finishOnce = (cb: () => void) => {
    if (settled) return;
    settled = true;
    cb();
  };

  const drain = (flush: boolean) => {
    if (aborted) return;
    const text = xhr.responseText || '';
    if (text.length > lastProcessedLength) {
      const slice = text.slice(lastProcessedLength);
      lastProcessedLength = text.length;
      for (const evt of parser.push(slice)) {
        params.onEvent(evt as unknown as ResearchSseEvent);
      }
    }
    if (flush) {
      for (const evt of parser.flush()) {
        params.onEvent(evt as unknown as ResearchSseEvent);
      }
    }
  };

  xhr.open('POST', `${params.baseUrl}/research/run`, true);
  xhr.setRequestHeader('Content-Type', 'application/json');
  xhr.setRequestHeader('Accept', 'text/event-stream');
  xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);

  xhr.onprogress = () => {
    if (xhr.status >= 200 && xhr.status < 300) drain(false);
  };

  xhr.onreadystatechange = () => {
    if (xhr.readyState !== XMLHttpRequest.DONE || aborted) return;
    if (xhr.status === 0) {
      finishOnce(() =>
        params.onError(new ApiError('Connection lost during research.', 0, 'NETWORK_ERROR'))
      );
      return;
    }
    if (xhr.status < 200 || xhr.status >= 300) {
      let message = `Research request failed (${xhr.status})`;
      let code: string | undefined;
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
        if (typeof parsed.error === 'string') message = parsed.error;
        if (typeof parsed.code === 'string') code = parsed.code;
      } catch {
        /* ignore */
      }
      finishOnce(() => params.onError(new ApiError(message, xhr.status, code)));
      return;
    }
    drain(true);
    finishOnce(() => params.onComplete());
  };

  xhr.onerror = () => {
    if (aborted) return;
    finishOnce(() =>
      params.onError(new ApiError('Unable to reach research service.', 0, 'NETWORK_ERROR'))
    );
  };

  xhr.send(JSON.stringify({ query: params.query }));

  return {
    abort: () => {
      if (settled || aborted) return;
      aborted = true;
      settled = true;
      try {
        xhr.abort();
      } catch {
        /* ignore */
      }
    },
  };
}

// --- Chats -------------------------------------------------------------------

export function fetchChatList(
  baseUrl: string,
  token: string,
  query?: string
): Promise<ChatSummary[]> {
  const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  return apiRequest<ChatSummary[]>(baseUrl, `/chat/list${qs}`, { token });
}

export function fetchChatById(
  baseUrl: string,
  token: string,
  chatId: string
): Promise<ChatDetail> {
  return apiRequest<ChatDetail>(baseUrl, `/chat/${encodeURIComponent(chatId)}`, { token });
}

export function renameChatTitle(
  baseUrl: string,
  token: string,
  chatId: string,
  title: string
): Promise<{ _id: string; title: string; updatedAt: string }> {
  return apiRequest(baseUrl, `/chat/${encodeURIComponent(chatId)}/title`, {
    method: 'PATCH',
    token,
    body: { title },
  });
}

export function deleteChatById(
  baseUrl: string,
  token: string,
  chatId: string
): Promise<{ message: string; id: string }> {
  return apiRequest(baseUrl, `/chat/${encodeURIComponent(chatId)}`, {
    method: 'DELETE',
    token,
  });
}

export function pinChatById(
  baseUrl: string,
  token: string,
  chatId: string
): Promise<{ _id: string; title: string; pinned: boolean; updatedAt: string }> {
  return apiRequest(baseUrl, `/chat/${encodeURIComponent(chatId)}/pin`, {
    method: 'POST',
    token,
    body: { pinned: true },
  });
}

export function unpinChatById(
  baseUrl: string,
  token: string,
  chatId: string
): Promise<{ _id: string; title: string; pinned: boolean; updatedAt: string }> {
  return apiRequest(baseUrl, `/chat/${encodeURIComponent(chatId)}/unpin`, {
    method: 'POST',
    token,
  });
}

export function generateChatTitleRemote(
  baseUrl: string,
  token: string,
  chatId: string,
  message: string
): Promise<{ title: string; generated: boolean }> {
  return apiRequest(baseUrl, `/chat/${encodeURIComponent(chatId)}/generate-title`, {
    method: 'POST',
    token,
    body: { message },
  });
}

// --- Progressive SSE Chat Streaming (XMLHttpRequest) -------------------------

export interface StreamChatParams {
  baseUrl: string;
  token: string;
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    attachments?: Array<Pick<MessageAttachment, 'id' | 'fileId' | 'name' | 'mimeType' | 'size' | 'kind'>>;
  }>;
  fileIds?: string[];
  chatId?: string | null;
  model?: string | null;
  mode?: string | null;
  voiceMode?: boolean;
  temporary?: boolean;
  preferWebSearch?: boolean;
  onEvent: (event: ChatSseEvent) => void;
  onError: (err: ApiError) => void;
  onComplete: () => void;
}

export interface StreamHandle {
  abort: () => void;
}

/**
 * Stream `POST /api/chat` progressively in React Native using XMLHttpRequest
 * `onprogress` rather than `fetch().body.getReader()`, because OkHttp/Hermes
 * dispatches incremental `responseText` slices reliably during `text/event-stream`
 * responses while `fetch` often buffers or lacks ReadableStream support.
 */
export function streamChat(params: StreamChatParams): StreamHandle {
  let activeXhr: XMLHttpRequest | null = null;
  let aborted = false;
  let settled = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const finishOnce = (cb: () => void) => {
    if (settled) return;
    settled = true;
    cb();
  };

  const startAttempt = (attempt: number) => {
    if (aborted || settled) return;
    const xhr = new XMLHttpRequest();
    activeXhr = xhr;
    const parser = new SseParser();
    let lastProcessedLength = 0;

    const drain = (flush: boolean) => {
      if (aborted) return;
      const text = xhr.responseText || '';
      if (text.length > lastProcessedLength) {
        const slice = text.slice(lastProcessedLength);
        lastProcessedLength = text.length;
        const events = parser.push(slice);
        for (const evt of events) params.onEvent(evt);
      }
      if (flush) {
        const remaining = parser.flush();
        for (const evt of remaining) params.onEvent(evt);
      }
    };

    xhr.open('POST', `${params.baseUrl}/chat`, true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Accept', 'text/event-stream');
    xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);

    xhr.onprogress = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        drain(false);
      }
    };

    xhr.onreadystatechange = () => {
      if (xhr.readyState !== XMLHttpRequest.DONE || aborted) return;

      if (xhr.status === 0) {
        finishOnce(() =>
          params.onError(
            new ApiError('Connection lost. Check your network and try again.', 0, 'NETWORK_ERROR')
          )
        );
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const bodyText = xhr.responseText || '';
        const cfChallenge = isCloudflareChallenge(
          typeof xhr.getResponseHeader === 'function'
            ? xhr.getResponseHeader('cf-mitigated')
            : null,
          bodyText
        );
        let parsed: Record<string, unknown> | null = null;
        try {
          parsed = JSON.parse(bodyText || '{}') as Record<string, unknown>;
        } catch {
          parsed = null;
        }
        // Automatically retry once on transient non-Cloudflare 429 before surfacing error.
        if (xhr.status === 429 && !cfChallenge && attempt < 1 && !aborted) {
          retryTimer = setTimeout(() => startAttempt(attempt + 1), 1500);
          return;
        }
        const message = friendlyHttpErrorMessage(xhr.status, parsed, 'Request failed', cfChallenge);
        const code = cfChallenge
          ? 'CLOUDFLARE_CHALLENGE'
          : typeof parsed?.code === 'string'
            ? parsed.code
            : undefined;
        finishOnce(() => params.onError(new ApiError(message, xhr.status, code)));
        return;
      }

      drain(true);
      finishOnce(() => params.onComplete());
    };

    xhr.onerror = () => {
      if (aborted) return;
      finishOnce(() =>
        params.onError(
          new ApiError('Unable to reach VANI servers. Check your connection.', 0, 'NETWORK_ERROR')
        )
      );
    };

    xhr.ontimeout = () => {
      if (aborted) return;
      finishOnce(() =>
        params.onError(new ApiError('Response timed out. Please try again.', 0, 'TIMEOUT'))
      );
    };

    const payload: Record<string, unknown> = {
      messages: params.messages,
    };
    if (params.fileIds && params.fileIds.length > 0) payload.fileIds = params.fileIds;
    if (params.chatId && !params.temporary) payload.chatId = params.chatId;
    if (params.model) payload.model = params.model;
    if (params.mode && params.mode !== 'default') payload.mode = params.mode;
    if (params.voiceMode) payload.voiceMode = true;
    if (params.temporary) payload.temporary = true;
    if (params.preferWebSearch) payload.preferWebSearch = true;

    xhr.send(JSON.stringify(payload));
  };

  startAttempt(0);

  return {
    abort: () => {
      if (settled || aborted) return;
      aborted = true;
      settled = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      try {
        activeXhr?.abort();
      } catch {
        /* ignore */
      }
    },
  };
}
