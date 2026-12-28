import { SseParser } from './sseParser';
import type {
  AuthResponse,
  AuthUser,
  ChatDetail,
  ChatSseEvent,
  ChatSummary,
  ModelsResponse,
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
  { method = 'GET', body, token, signal }: RequestOptions = {}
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

  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }
  }

  if (!res.ok) {
    const message =
      (typeof json?.error === 'string' && json.error) ||
      `Request failed (${res.status})`;
    const code = typeof json?.code === 'string' ? json.code : undefined;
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
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  chatId?: string | null;
  model?: string | null;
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
      let message = `Request failed (${xhr.status})`;
      let code: string | undefined;
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
        if (typeof parsed.error === 'string') message = parsed.error;
        if (typeof parsed.code === 'string') code = parsed.code;
      } catch {
        /* keep fallback message */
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
  if (params.chatId) payload.chatId = params.chatId;
  if (params.model && params.model !== 'auto') payload.model = params.model;

  xhr.send(JSON.stringify(payload));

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
