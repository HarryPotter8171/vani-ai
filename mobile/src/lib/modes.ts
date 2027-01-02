export type AiModeId = 'default' | 'coding' | 'business' | 'tutor' | 'fun';

export interface AiModeOption {
  id: AiModeId;
  label: string;
  shortLabel: string;
  description: string;
  icon: 'sparkles' | 'code-slash-outline' | 'briefcase-outline' | 'school-outline' | 'happy-outline';
}

export const AI_MODES: readonly AiModeOption[] = [
  {
    id: 'default',
    label: 'Default',
    shortLabel: 'Default',
    description: 'Natural, warm VANI voice',
    icon: 'sparkles',
  },
  {
    id: 'coding',
    label: 'Coding Pro',
    shortLabel: 'Coding',
    description: 'Concise, production-grade code & debugging',
    icon: 'code-slash-outline',
  },
  {
    id: 'business',
    label: 'Business',
    shortLabel: 'Business',
    description: 'Sharp strategy, growth & finance clarity',
    icon: 'briefcase-outline',
  },
  {
    id: 'tutor',
    label: 'Study Tutor',
    shortLabel: 'Tutor',
    description: 'Step-by-step explanations & examples',
    icon: 'school-outline',
  },
  {
    id: 'fun',
    label: 'Fun & Witty',
    shortLabel: 'Witty',
    description: 'Playful, clever & lighthearted tone',
    icon: 'happy-outline',
  },
] as const;

export function isAiModeId(value: unknown): value is AiModeId {
  return AI_MODES.some((m) => m.id === value);
}

export function getAiModeOption(mode: AiModeId): AiModeOption {
  return AI_MODES.find((m) => m.id === mode) ?? AI_MODES[0];
}
