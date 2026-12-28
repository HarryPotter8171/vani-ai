import type { ChatSummary } from '../types/api';

export interface ChatGroup {
  title: string;
  data: ChatSummary[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Group conversations into Pinned, Today, Yesterday, Previous 7 Days, and Older
 * while preserving descending recency within each bucket.
 */
export function groupChatsByDate(
  chats: ChatSummary[],
  now: Date = new Date()
): ChatGroup[] {
  const todayStart = startOfLocalDay(now);
  const yesterdayStart = todayStart - DAY_MS;
  const weekStart = todayStart - 7 * DAY_MS;

  const pinned: ChatSummary[] = [];
  const today: ChatSummary[] = [];
  const yesterday: ChatSummary[] = [];
  const previous7Days: ChatSummary[] = [];
  const older: ChatSummary[] = [];

  const sorted = [...chats].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  for (const chat of sorted) {
    if (chat.pinned) {
      pinned.push(chat);
      continue;
    }
    const ts = new Date(chat.updatedAt).getTime();
    if (!Number.isFinite(ts) || ts < weekStart) {
      older.push(chat);
    } else if (ts >= todayStart) {
      today.push(chat);
    } else if (ts >= yesterdayStart) {
      yesterday.push(chat);
    } else {
      previous7Days.push(chat);
    }
  }

  const groups: ChatGroup[] = [];
  if (pinned.length > 0) groups.push({ title: 'Pinned', data: pinned });
  if (today.length > 0) groups.push({ title: 'Today', data: today });
  if (yesterday.length > 0) groups.push({ title: 'Yesterday', data: yesterday });
  if (previous7Days.length > 0) groups.push({ title: 'Previous 7 Days', data: previous7Days });
  if (older.length > 0) groups.push({ title: 'Older', data: older });
  return groups;
}

export function filterChats(chats: ChatSummary[], query: string): ChatSummary[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return chats;
  return chats.filter(
    (c) =>
      (c.title || '').toLowerCase().includes(needle) ||
      (c.lastMessage || '').toLowerCase().includes(needle)
  );
}
