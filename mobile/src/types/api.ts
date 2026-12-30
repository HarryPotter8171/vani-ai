export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  provider?: 'google' | 'email';
  role?: 'user' | 'admin';
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface ChatSummary {
  _id: string;
  title: string;
  lastMessage?: string;
  pinned?: boolean;
  updatedAt: string;
  project?: string | null;
}

export interface UploadedFileMeta {
  id: string;
  filename: string;
  size: number;
  mimeType: string;
  kind: string;
  createdAt?: string;
}

export interface MessageAttachment {
  id?: string;
  fileId?: string;
  name?: string;
  mimeType?: string;
  size?: number;
  kind?: string;
  imageUrl?: string;
  dataBase64?: string;
  prompt?: string;
  localUri?: string;
}

export interface PendingAttachment {
  localId: string;
  uri: string;
  name: string;
  mimeType: string;
  size: number;
  kind: string;
  status: 'uploading' | 'ready' | 'error';
  fileId?: string;
  error?: string;
  /** True when reusing an already-uploaded server image (e.g. Edit Image). */
  isRemoteRef?: boolean;
}

export interface ImagePreviewItem {
  fileId?: string;
  uri?: string;
  dataBase64?: string;
  mimeType?: string;
  name?: string;
  size?: number;
  prompt?: string;
}

export interface MessageMeta {
  model?: string;
  provider?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  latencyMs?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  reasoning?: string;
  attachments?: MessageAttachment[];
  meta?: MessageMeta;
  wasInterrupted?: boolean;
  isStreaming?: boolean;
  error?: string;
  toolStatus?: string;
  imageToolStatus?: string;
  createdAt?: string;
}

export interface ChatDetail {
  _id: string;
  title: string;
  messages: Array<{
    _id?: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    attachments?: MessageAttachment[];
    meta?: MessageMeta;
    wasInterrupted?: boolean;
    createdAt?: string;
  }>;
  lastMessage?: string;
  pinned?: boolean;
  model?: string;
  updatedAt: string;
  project?: string | null;
}

export interface ModelInfo {
  key: string;
  id: string;
  provider: string;
  displayName: string;
  capabilities?: string[];
  contextWindow?: number;
  enabled?: boolean;
}

export interface ProviderInfo {
  id: string;
  displayName: string;
  configured: boolean;
}

export interface ModelsResponse {
  models: ModelInfo[];
  providers: ProviderInfo[];
  defaults: {
    model: string;
    autoRoute: boolean;
  };
}

export interface ChatSseEvent {
  delta?: string;
  replace?: boolean;
  meta?: {
    model?: string;
    provider?: string;
    modelKey?: string;
    reason?: string;
    displayName?: string;
    fallback?: boolean;
  };
  usage?: {
    modelKey?: string;
    provider?: string;
    inputTokens?: number;
    outputTokens?: number;
    costUsd?: number;
    latencyMs?: number;
  };
  tool?: {
    status: 'start' | 'done';
    id?: string;
    name?: string;
    displayName?: string;
    ok?: boolean;
    error?: string;
  };
  image?: {
    mimeType?: string;
    prompt?: string;
    fileId?: string;
    size?: number;
    imageUrl?: string;
    success?: boolean;
    dataBase64?: string;
  };
  rag?: { used: boolean; chars: number };
  memory?: { used: boolean; count: number };
  done?: boolean;
  chatId?: string | null;
  projectId?: string | null;
  error?: string;
}

export type MemoryCategory =
  | 'profile'
  | 'preference'
  | 'fact'
  | 'project'
  | 'goal'
  | 'task'
  | 'tool'
  | 'conversation';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  content: string;
  value?: string;
  key?: string | null;
  importance?: number;
  scope?: 'temporary' | 'long_term' | 'pinned';
  expiresAt?: string | null;
  confidence?: number;
  tags?: string[];
  source?: string;
  chatId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface MemoryListResponse {
  memories: MemoryItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface CustomInstructions {
  enabled: boolean;
  aboutUser: string;
  responseStyle: string;
}

export interface UserSettingsResponse {
  enabled: boolean;
  customInstructions: CustomInstructions;
}

export interface TtsVoiceOption {
  id: string;
  name: string;
  gender: 'female' | 'male';
  style: string;
}

export interface MediaLibraryItem {
  id: string;
  fileId?: string;
  name: string;
  mimeType: string;
  size: number;
  imageUrl?: string;
  role: 'user' | 'assistant' | 'system';
  isGenerated?: boolean;
  chatId: string;
  chatTitle: string;
  createdAt?: string;
}

// --- Voice & TTS -------------------------------------------------------------

export type VoicePhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface VoiceSession {
  id: string;
  mode?: string;
  state?: string;
  voice?: string;
  speed?: number;
  language?: string;
  muted?: boolean;
}

export interface VoiceSttResponse {
  transcript: string;
  language?: string;
  durationSec?: number;
}

export interface VoiceTtsResponse {
  audioBase64: string;
  mimeType: string;
  format?: string;
  sampleRate?: number;
  voice?: string;
  charCount?: number;
}

// --- Deep Research -----------------------------------------------------------

export type ResearchStatus =
  | 'idle'
  | 'planning'
  | 'searching'
  | 'reading'
  | 'synthesizing'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ResearchSource {
  id?: string | number;
  url: string;
  title?: string;
  snippet?: string;
  domain?: string;
  score?: number;
}

export interface ResearchTimelineEntry {
  kind?: string;
  label?: string;
  detail?: string;
  status?: string;
  timestamp?: number;
}

export interface ResearchSummary {
  id: string;
  query: string;
  status: ResearchStatus | string;
  progress?: number;
  confidence?: number | null;
  chatId?: string | null;
  updatedAt?: string;
}

export interface ResearchDetail {
  id: string;
  query: string;
  chatId?: string | null;
  status: ResearchStatus | string;
  phase?: string;
  progress?: number;
  plan?: unknown;
  sources?: ResearchSource[];
  timeline?: ResearchTimelineEntry[];
  citations?: Array<{ id?: number | string; url?: string; title?: string }>;
  followUpQuestions?: string[];
  report?: string;
  confidence?: number | null;
  error?: string | null;
  updatedAt?: string | number;
}

export interface ResearchSseEvent {
  type?: string;
  sessionId?: string;
  chatId?: string;
  query?: string;
  status?: string;
  phase?: string;
  detail?: string;
  progress?: number;
  source?: ResearchSource;
  sources?: ResearchSource[];
  entry?: ResearchTimelineEntry;
  delta?: string;
  text?: string;
  report?: string;
  citations?: Array<{ id?: number | string; url?: string; title?: string }>;
  followUpQuestions?: string[];
  confidence?: number | null;
  done?: boolean;
  error?: string;
  reason?: string;
}

