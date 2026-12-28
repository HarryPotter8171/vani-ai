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

export interface MessageAttachment {
  id?: string;
  fileId?: string;
  name?: string;
  mimeType?: string;
  size?: number;
  kind?: string;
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
  attachments?: MessageAttachment[];
  meta?: MessageMeta;
  wasInterrupted?: boolean;
  isStreaming?: boolean;
  error?: string;
  toolStatus?: string;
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
