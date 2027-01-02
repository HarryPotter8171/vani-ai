export type AiModeId = 'default' | 'coding' | 'business' | 'tutor' | 'fun';

export interface AiModeOption {
  id: AiModeId;
  label: string;
  shortLabel: string;
  description: string;
}

export const AI_MODES: readonly AiModeOption[] = [
  {
    id: 'default',
    label: 'Default',
    shortLabel: 'Default',
    description: 'Natural, warm VANI voice',
  },
  {
    id: 'coding',
    label: 'Coding Pro',
    shortLabel: 'Coding',
    description: 'Concise, production-grade code & debugging',
  },
  {
    id: 'business',
    label: 'Business',
    shortLabel: 'Business',
    description: 'Sharp strategy, growth & finance clarity',
  },
  {
    id: 'tutor',
    label: 'Study Tutor',
    shortLabel: 'Tutor',
    description: 'Step-by-step explanations & examples',
  },
  {
    id: 'fun',
    label: 'Fun & Witty',
    shortLabel: 'Witty',
    description: 'Playful, clever & lighthearted tone',
  },
] as const;

export const AI_MODE_STORAGE_KEY = 'vani-ai-mode';

export function isAiModeId(value: unknown): value is AiModeId {
  return AI_MODES.some((m) => m.id === value);
}

export function readStoredAiMode(): AiModeId {
  if (typeof window === 'undefined') return 'default';
  try {
    const raw = window.localStorage.getItem(AI_MODE_STORAGE_KEY);
    return isAiModeId(raw) ? raw : 'default';
  } catch {
    return 'default';
  }
}

export function persistAiMode(mode: AiModeId) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AI_MODE_STORAGE_KEY, mode);
  } catch {
    /* ignore quota / private mode */
  }
}

export function getAiModeOption(mode: AiModeId): AiModeOption {
  return AI_MODES.find((m) => m.id === mode) ?? AI_MODES[0]!;
}
