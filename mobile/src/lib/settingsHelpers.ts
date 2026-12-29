import type { ChatDetail, TtsVoiceOption } from '../types/api';

let hapticsEnabledState = true;

/** Globally enable or disable haptic feedback across the mobile app. */
export function setHapticsEnabledState(value: boolean): void {
  hapticsEnabledState = Boolean(value);
}

export function isHapticsEnabled(): boolean {
  return hapticsEnabledState;
}

export interface StylePreset {
  id: string;
  label: string;
  snippet: string;
}

export const STYLE_PRESETS: readonly StylePreset[] = [
  {
    id: 'hinglish',
    label: 'Hinglish',
    snippet: 'Respond naturally in conversational Hinglish when I write in Hindi/Hinglish.',
  },
  {
    id: 'concise',
    label: 'Concise',
    snippet: 'Keep answers crisp, concise, and straight to the point without fluff.',
  },
  {
    id: 'friendly',
    label: 'Friendly',
    snippet: 'Use a warm, encouraging, and approachable tone.',
  },
  {
    id: 'detailed',
    label: 'Detailed',
    snippet: 'Provide thorough explanations with clear structure and examples.',
  },
  {
    id: 'coding',
    label: 'Coding Focus',
    snippet: 'Prioritize clean, production-ready code with concise trade-offs.',
  },
] as const;

export function hasStylePreset(text: string, snippet: string): boolean {
  return text.toLowerCase().includes(snippet.toLowerCase());
}

/** Toggle a preset guidance snippet cleanly inside the Response Style field. */
export function toggleStylePreset(current: string, snippet: string): string {
  const normalized = current.trim();
  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const idx = lines.findIndex((l) => l.toLowerCase() === snippet.toLowerCase());
  if (idx >= 0) {
    lines.splice(idx, 1);
    return lines.join('\n');
  }
  if (hasStylePreset(normalized, snippet)) {
    return normalized
      .replace(new RegExp(snippet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')
      .replace(/\n{2,}/g, '\n')
      .trim();
  }
  return [...lines, snippet].join('\n');
}

export const FALLBACK_ELEVENLABS_VOICES: readonly TtsVoiceOption[] = [
  { id: 'cgSgspJ2msm6clMCkdW9', name: 'Jessica', gender: 'female', style: 'warm, expressive' },
  { id: 'pFZP5JQG7iQjIQuC4Bku', name: 'Lily', gender: 'female', style: 'calm, velvety' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', gender: 'female', style: 'soft, reassuring' },
  { id: '9BWtsMINqrJLrRacOk9x', name: 'Aria', gender: 'female', style: 'clear, energetic' },
  { id: 'JBFqnCBsd6RMkjVDRZzb', name: 'George', gender: 'male', style: 'warm, narrative' },
  { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', gender: 'male', style: 'deep, steady' },
] as const;

export const SPEECH_SPEED_OPTIONS = [0.85, 1.0, 1.15, 1.25] as const;
export type SpeechSpeed = (typeof SPEECH_SPEED_OPTIONS)[number];

export type VoiceInputLanguage = 'auto' | 'hinglish' | 'hi' | 'en';

export const VOICE_LANGUAGE_OPTIONS: ReadonlyArray<{
  id: VoiceInputLanguage;
  label: string;
}> = [
  { id: 'auto', label: 'Auto' },
  { id: 'hinglish', label: 'Hinglish' },
  { id: 'hi', label: 'Hindi' },
  { id: 'en', label: 'English' },
] as const;

export function formatHealthStatus(health: {
  online: boolean;
  latencyMs: number | null;
}): string {
  if (!health.online) return 'Offline';
  if (typeof health.latencyMs === 'number' && Number.isFinite(health.latencyMs)) {
    return `Online • ${Math.max(1, Math.round(health.latencyMs))}ms`;
  }
  return 'Online';
}

export function formatChatsExportMarkdown(chats: ChatDetail[]): string {
  const lines: string[] = [
    '# VANI AI — Exported Conversations',
    `Exported at: ${new Date().toISOString()}`,
    `Total chats: ${chats.length}`,
    '',
  ];
  for (const chat of chats) {
    lines.push(`## ${chat.title || 'Untitled Chat'}`);
    lines.push(`Updated: ${chat.updatedAt || ''}`);
    lines.push('');
    for (const msg of chat.messages || []) {
      if (msg.role === 'system') continue;
      const speaker = msg.role === 'user' ? 'You' : 'VANI';
      lines.push(`**${speaker}:** ${msg.content || ''}`);
      lines.push('');
    }
    lines.push('---', '');
  }
  return lines.join('\n');
}

export function formatChatsExportJson(chats: ChatDetail[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      total: chats.length,
      chats: chats.map((c) => ({
        id: c._id,
        title: c.title,
        pinned: Boolean(c.pinned),
        updatedAt: c.updatedAt,
        messages: (c.messages || []).map((m) => ({
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
        })),
      })),
    },
    null,
    2
  );
}
