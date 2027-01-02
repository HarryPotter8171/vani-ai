import type { ModelInfo } from '../types/api';

export type ComposerMode = 'web_search' | 'deep_research' | 'image_gen';

export interface ComposerModeMeta {
  id: ComposerMode;
  label: string;
  placeholder: string;
  accent: string;
  icon: 'globe-outline' | 'library-outline' | 'color-wand-outline';
}

export const COMPOSER_MODES: Record<ComposerMode, ComposerModeMeta> = {
  web_search: {
    id: 'web_search',
    label: 'Web Search',
    placeholder: 'Search the web and ask anything…',
    accent: '#3B82F6',
    icon: 'globe-outline',
  },
  deep_research: {
    id: 'deep_research',
    label: 'Deep Research',
    placeholder: 'Enter a topic to research deeply…',
    accent: '#10A37F',
    icon: 'library-outline',
  },
  image_gen: {
    id: 'image_gen',
    label: 'Create Image',
    placeholder: 'Describe the image you want to create…',
    accent: '#D946EF',
    icon: 'color-wand-outline',
  },
};

export function applyComposerModeToPrompt(
  text: string,
  mode: ComposerMode | null
): string {
  const trimmed = text.trim();
  if (!trimmed || !mode) return trimmed;
  if (mode === 'web_search') {
    return `Search the web for current information and answer: ${trimmed}`;
  }
  if (mode === 'image_gen') {
    return /^generate\b|^create\b|^draw\b/i.test(trimmed)
      ? trimmed
      : `Generate an image: ${trimmed}`;
  }
  return trimmed;
}

/** Time-aware greeting for the empty chat welcome screen. */
export function getTimeAwareGreeting(
  fullName?: string | null,
  now: Date = new Date()
): string {
  const firstName = (fullName || '').trim().split(/\s+/)[0] || '';
  const hour = now.getHours();
  let prefix = 'Good evening';
  if (hour >= 5 && hour < 12) prefix = 'Good morning';
  else if (hour >= 12 && hour < 17) prefix = 'Good afternoon';
  else if (hour >= 22 || hour < 5) prefix = 'Late-night ideas';

  if (!firstName) {
    return hour >= 22 || hour < 5 ? 'Late-night ideas?' : prefix;
  }
  return hour >= 22 || hour < 5 ? `${prefix}, ${firstName}?` : `${prefix}, ${firstName}`;
}

export interface ModelDisplayMeta {
  order: number;
  shortName: string;
  tags: string[];
  accent: string;
  subtitle: string;
}

const FLAGSHIP_MODEL_META: Record<string, ModelDisplayMeta> = {
  'google/gemini-3.1-flash-lite': {
    order: 1,
    shortName: 'Gemini 3.1 Flash Lite',
    tags: ['Fast', 'Vision'],
    accent: '#5B8DEF',
    subtitle: 'Default everyday speed & vision',
  },
  'google/gemini-4-hydrogen': {
    order: 2,
    shortName: 'Gemini 4 Hydrogen',
    tags: ['Pro', 'Reasoning'],
    accent: '#4F7DF3',
    subtitle: 'Deep analysis & complex tasks',
  },
  'anthropic/claude-sonnet-5.6': {
    order: 3,
    shortName: 'Claude Sonnet 5.6',
    tags: ['Pro', 'Vision'],
    accent: '#D97757',
    subtitle: 'Software engineering & nuance',
  },
  'openai/gpt-5.6-terra': {
    order: 4,
    shortName: 'GPT-5.6 Terra',
    tags: ['Pro', 'Vision'],
    accent: '#10A37F',
    subtitle: 'Creative flagship & multimodal chat',
  },
  'openai/gpt-5.6-luna': {
    order: 5,
    shortName: 'GPT-5.6 Luna',
    tags: ['Fast', 'Vision'],
    accent: '#14B8A6',
    subtitle: 'Crisp answers with low latency',
  },
  'deepseek/deepseek-v4.1-flash-1214': {
    order: 6,
    shortName: 'DeepSeek V4.1 Flash',
    tags: ['Fast', 'Vision'],
    accent: '#6366F1',
    subtitle: 'High-value reasoning & vision',
  },
  'perplexity/sonar': {
    order: 7,
    shortName: 'Perplexity Sonar',
    tags: ['Search', 'Fast'],
    accent: '#06B6D4',
    subtitle: 'Live web search & citations',
  },
  'meta-llama/llama-4-maverick': {
    order: 8,
    shortName: 'Llama 4 Maverick',
    tags: ['Fast', 'Vision'],
    accent: '#8B5CF6',
    subtitle: 'Open-weight multimodal speed',
  },
};

export function getModelDisplayMeta(model: ModelInfo): ModelDisplayMeta {
  const exact = FLAGSHIP_MODEL_META[model.id];
  if (exact) return exact;

  const caps = (model.capabilities || []).map((c) => c.toLowerCase());
  const hay = `${model.key} ${model.id} ${model.displayName}`.toLowerCase();
  const tags: string[] = [];
  if (/flash|lite|mini|luna|haiku|fast/.test(hay) || caps.includes('fast')) tags.push('Fast');
  else if (/pro|hydrogen|terra|sonnet|opus|maverick/.test(hay)) tags.push('Pro');
  if (caps.includes('vision') || /vision|gemini|gpt-5|claude|deepseek-v4/.test(hay)) tags.push('Vision');
  if (/reason|hydrogen|r1|o3|o4/.test(hay) || caps.includes('reasoning')) tags.push('Reasoning');
  if (/sonar|perplexity/.test(hay)) tags.push('Search');
  if (tags.length === 0) tags.push('Pro');

  const accent =
    model.id.includes('gemini') || model.provider === 'gemini'
      ? '#5B8DEF'
      : model.id.includes('claude') || model.provider === 'anthropic'
        ? '#D97757'
        : model.id.includes('gpt') || model.provider === 'openai'
          ? '#10A37F'
          : '#8B5CF6';

  return {
    order: 99,
    shortName: model.displayName.replace(/\s*\(via OpenRouter\)\s*/i, ''),
    tags: tags.slice(0, 2),
    accent,
    subtitle: model.contextWindow
      ? `${Math.round(model.contextWindow / 1000)}K context window`
      : model.provider,
  };
}

export function sortFlagshipModels(models: ModelInfo[]): ModelInfo[] {
  return [...models].sort((a, b) => {
    const orderA = getModelDisplayMeta(a).order;
    const orderB = getModelDisplayMeta(b).order;
    if (orderA !== orderB) return orderA - orderB;
    return a.displayName.localeCompare(b.displayName);
  });
}

export function getUserInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'V').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
