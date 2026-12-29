import type { VoicePhase } from '../types/api';

export function getVoicePhaseLabel(phase: VoicePhase, muted: boolean): string {
  if (phase === 'listening') return muted ? 'Microphone muted' : 'Listening…';
  if (phase === 'thinking') return 'Thinking…';
  if (phase === 'speaking') return 'Speaking…';
  if (phase === 'error') return 'Voice unavailable';
  return 'Tap to speak';
}

export function formatVoiceError(err: unknown): string {
  const status = (err as { status?: number })?.status;
  const code = (err as { code?: string })?.code;
  const message = err instanceof Error ? err.message : '';

  if (status === 403 || status === 4403 || code === 'QUOTA_EXCEEDED' || code === 'FEATURE_LOCKED') {
    return message || 'Voice quota reached or unavailable on your current plan.';
  }
  if (status === 429) {
    return 'Too many voice requests. Please pause a moment and try again.';
  }
  if (/permission/i.test(message)) {
    return 'Microphone permission is required for voice mode.';
  }
  return message || 'Something went wrong with voice mode. Please try again.';
}

export function audioExtensionForMime(mimeType?: string, format?: string): string {
  const fmt = (format || '').toLowerCase();
  if (fmt === 'mp3' || fmt === 'wav' || fmt === 'ogg' || fmt === 'm4a' || fmt === 'aac') {
    return fmt;
  }
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  return 'mp3';
}

export function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
