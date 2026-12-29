import type {
  ResearchDetail,
  ResearchSource,
  ResearchSseEvent,
  ResearchSummary,
  ResearchTimelineEntry,
} from '../types/api';

export interface ActiveResearchState {
  sessionId: string | null;
  chatId: string | null;
  query: string;
  status: string;
  phase: string;
  progress: number;
  sources: ResearchSource[];
  timeline: ResearchTimelineEntry[];
  report: string;
  confidence: number | null;
  followUpQuestions: string[];
  error: string | null;
}

export function createInitialResearchState(query: string): ActiveResearchState {
  return {
    sessionId: null,
    chatId: null,
    query,
    status: 'planning',
    phase: 'Starting research…',
    progress: 5,
    sources: [],
    timeline: [{ kind: 'status', label: 'Starting research', status: 'running' }],
    report: '',
    confidence: null,
    followUpQuestions: [],
    error: null,
  };
}

export function applyResearchSseEvent(
  state: ActiveResearchState,
  event: ResearchSseEvent
): ActiveResearchState {
  const next: ActiveResearchState = {
    ...state,
    sessionId: event.sessionId || state.sessionId,
    chatId: event.chatId || state.chatId,
    progress: typeof event.progress === 'number' ? Math.max(state.progress, event.progress) : state.progress,
  };

  switch (event.type) {
    case 'session_start':
      next.status = event.status || 'running';
      next.phase = 'Planning research';
      break;

    case 'phase':
      next.phase = event.detail || event.phase || next.phase;
      if (event.status) next.status = event.status;
      next.timeline = [
        ...state.timeline,
        {
          kind: 'phase',
          label: event.phase || 'Step',
          detail: event.detail,
          status: 'active',
        },
      ].slice(-25);
      break;

    case 'progress':
      if (event.detail) next.phase = event.detail;
      break;

    case 'plan':
      next.timeline = [
        ...state.timeline,
        { kind: 'plan', label: 'Research plan created', status: 'completed' },
      ].slice(-25);
      break;

    case 'source':
      if (event.source?.url) {
        const exists = state.sources.some((s) => s.url === event.source?.url);
        if (!exists) next.sources = [...state.sources, event.source];
      }
      break;

    case 'timeline':
      if (event.entry) {
        next.timeline = [...state.timeline, event.entry].slice(-25);
      }
      break;

    case 'delta': {
      const piece = event.delta || event.text || '';
      if (piece) next.report = state.report + piece;
      break;
    }

    case 'completed':
      next.status = 'completed';
      next.phase = 'Completed';
      next.progress = 100;
      if (typeof event.report === 'string' && event.report) next.report = event.report;
      if (typeof event.confidence === 'number') next.confidence = event.confidence;
      if (Array.isArray(event.sources) && event.sources.length > 0) next.sources = event.sources;
      if (Array.isArray(event.followUpQuestions)) next.followUpQuestions = event.followUpQuestions;
      next.timeline = [
        ...state.timeline,
        { kind: 'status', label: 'Research completed', status: 'completed' },
      ].slice(-25);
      break;

    case 'cancelled':
      next.status = 'cancelled';
      next.phase = 'Cancelled';
      next.error = event.reason || 'Research cancelled';
      break;

    case 'error':
      next.status = 'failed';
      next.phase = 'Failed';
      next.error = event.error || 'Research failed';
      break;

    case 'done':
      if (event.status && next.status !== 'completed') next.status = event.status;
      if (typeof event.confidence === 'number') next.confidence = event.confidence;
      break;

    default:
      break;
  }

  return next;
}

export function extractDomain(url?: string): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url.slice(0, 32);
  }
}

export function formatResearchStatus(status?: string): string {
  const s = (status || '').toLowerCase();
  if (s === 'completed') return 'Completed';
  if (s === 'failed') return 'Failed';
  if (s === 'cancelled') return 'Cancelled';
  if (s === 'paused') return 'Paused';
  if (s === 'planning') return 'Planning';
  if (s === 'searching') return 'Searching';
  if (s === 'reading') return 'Reading';
  if (s === 'synthesizing') return 'Synthesizing';
  return 'In progress';
}

export function stateFromResearchDetail(detail: ResearchDetail): ActiveResearchState {
  return {
    sessionId: detail.id,
    chatId: detail.chatId || null,
    query: detail.query,
    status: detail.status || 'completed',
    phase: detail.phase || formatResearchStatus(detail.status),
    progress: typeof detail.progress === 'number' ? detail.progress : 100,
    sources: Array.isArray(detail.sources) ? detail.sources : [],
    timeline: Array.isArray(detail.timeline) ? detail.timeline : [],
    report: detail.report || '',
    confidence: typeof detail.confidence === 'number' ? detail.confidence : null,
    followUpQuestions: Array.isArray(detail.followUpQuestions) ? detail.followUpQuestions : [],
    error: detail.error || null,
  };
}

export function removeResearchFromList(
  list: ResearchSummary[],
  id: string
): ResearchSummary[] {
  return list.filter((item) => item.id !== id);
}
