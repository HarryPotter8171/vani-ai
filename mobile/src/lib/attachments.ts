import type { MessageAttachment, PendingAttachment } from '../types/api';

export function inferAttachmentKind(name = '', mimeType = ''): string {
  const lower = name.toLowerCase();
  const mime = mimeType.toLowerCase();

  if (mime.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(lower)) {
    return 'image';
  }
  if (mime === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (mime.includes('wordprocessingml') || lower.endsWith('.docx')) return 'docx';
  if (mime === 'text/csv' || lower.endsWith('.csv')) return 'csv';
  if (
    mime.includes('spreadsheetml') ||
    mime === 'application/vnd.ms-excel' ||
    /\.xlsx?$/i.test(lower)
  ) {
    return 'xlsx';
  }
  if (mime === 'text/markdown' || /\.(md|markdown)$/i.test(lower)) return 'markdown';
  if (mime.startsWith('text/') || lower.endsWith('.txt')) return 'text';
  return 'file';
}

export function isImageAttachment(att: Pick<MessageAttachment, 'kind' | 'mimeType' | 'name'>): boolean {
  const kind = (att.kind || '').toLowerCase();
  const mime = (att.mimeType || '').toLowerCase();
  const name = (att.name || '').toLowerCase();
  return (
    kind === 'image' ||
    mime.startsWith('image/') ||
    /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(name)
  );
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function toChatMessageAttachments(
  pending: PendingAttachment[]
): MessageAttachment[] {
  return pending
    .filter((item) => item.status === 'ready' && Boolean(item.fileId))
    .map((item) => ({
      id: item.fileId,
      fileId: item.fileId,
      name: item.name,
      mimeType: item.mimeType,
      size: item.size,
      kind: item.kind,
      localUri: item.isRemoteRef ? undefined : item.uri,
    }));
}

export function toApiAttachments(pending: PendingAttachment[]) {
  return pending
    .filter((item) => item.status === 'ready' && Boolean(item.fileId))
    .map((item) => ({
      id: item.fileId as string,
      fileId: item.fileId as string,
      name: item.name,
      mimeType: item.mimeType,
      size: item.size,
      kind: item.kind,
    }));
}

export function extractReadyFileIds(pending: PendingAttachment[]): string[] {
  return pending
    .filter((item) => item.status === 'ready' && Boolean(item.fileId))
    .map((item) => item.fileId as string);
}

export function isImageToolName(name?: string): boolean {
  const n = (name || '').toLowerCase();
  return n === 'image_generation' || n === 'image_edit' || n.includes('image_gen') || n.includes('image_edit');
}

export function resolveImageToolLabel(name?: string, displayName?: string): string {
  const n = (name || '').toLowerCase();
  if (n === 'image_edit' || n.includes('image_edit')) return 'Editing image…';
  if (n === 'image_generation' || n.includes('image_gen')) return 'Generating image…';
  return displayName || 'Working on image…';
}

export function resolveAttachmentImageUrl(
  att: Pick<MessageAttachment, 'fileId' | 'id' | 'imageUrl' | 'dataBase64' | 'mimeType' | 'localUri'>,
  apiBaseUrl: string
): { uri: string; needsAuth: boolean } | null {
  if (att.localUri) {
    return { uri: att.localUri, needsAuth: false };
  }
  const fileId = att.fileId || (att.id && /^[0-9a-f-]{36}$/i.test(att.id) ? att.id : undefined);
  if (fileId) {
    const cleanBase = apiBaseUrl.replace(/\/+$/, '');
    return { uri: `${cleanBase}/files/${encodeURIComponent(fileId)}/content`, needsAuth: true };
  }
  if (att.imageUrl) {
    if (/^https?:\/\//i.test(att.imageUrl)) {
      return { uri: att.imageUrl, needsAuth: true };
    }
    const origin = apiBaseUrl.replace(/\/api\/?$/, '');
    const path = att.imageUrl.startsWith('/') ? att.imageUrl : `/${att.imageUrl}`;
    return { uri: `${origin}${path}`, needsAuth: true };
  }
  if (att.dataBase64) {
    const mime = att.mimeType || 'image/png';
    return { uri: `data:${mime};base64,${att.dataBase64}`, needsAuth: false };
  }
  return null;
}

export function extensionForMime(mimeType?: string): string {
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  return 'png';
}

export function sanitizeFilename(raw: string, fallback = 'vani-image'): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}
