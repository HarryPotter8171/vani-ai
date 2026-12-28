import type { MemoryCategory, MemoryItem } from '../types/api';

export const MEMORY_CATEGORIES: MemoryCategory[] = [
  'profile',
  'preference',
  'fact',
  'project',
  'goal',
  'task',
  'tool',
  'conversation',
];

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  profile: 'Profile',
  preference: 'Preference',
  fact: 'Fact',
  project: 'Project',
  goal: 'Goal',
  task: 'Task',
  tool: 'Tool',
  conversation: 'Conversation',
};

export function formatCategoryLabel(category?: string): string {
  if (!category) return 'Fact';
  return CATEGORY_LABELS[category as MemoryCategory] || category;
}

export function formatMemoryDate(iso?: string, now: Date = new Date()): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

export function filterMemories(
  memories: MemoryItem[],
  query: string,
  category: MemoryCategory | 'all'
): MemoryItem[] {
  const needle = query.trim().toLowerCase();
  return memories.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (!needle) return true;
    const text = (item.content || item.value || '').toLowerCase();
    const key = (item.key || '').toLowerCase();
    const cat = (item.category || '').toLowerCase();
    return text.includes(needle) || key.includes(needle) || cat.includes(needle);
  });
}

export function upsertMemoryInList(
  memories: MemoryItem[],
  next: MemoryItem
): MemoryItem[] {
  const idx = memories.findIndex((m) => m.id === next.id);
  if (idx === -1) return [next, ...memories];
  const copy = [...memories];
  copy[idx] = next;
  return copy;
}

export function removeMemoryFromList(
  memories: MemoryItem[],
  id: string
): MemoryItem[] {
  return memories.filter((m) => m.id !== id);
}
