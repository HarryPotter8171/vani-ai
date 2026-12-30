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
    if (/^data:/i.test(att.imageUrl)) {
      return { uri: att.imageUrl, needsAuth: false };
    }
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

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heic',
  'image/bmp': '.bmp',
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-excel': '.xls',
  'text/csv': '.csv',
  'text/plain': '.txt',
  'text/markdown': '.md',
};

const EXT_TO_CANONICAL_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heic',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.zip': 'application/zip',
};

/**
 * Normalize Android/iOS picker file metadata before multipart FormData upload
 * so filenames always carry a valid extension and canonical MIME type.
 */
export function normalizeUploadFile(file: {
  uri: string;
  name?: string | null;
  mimeType?: string | null;
}): { uri: string; name: string; mimeType: string } {
  let mime = String(file.mimeType || '').toLowerCase().trim();
  if (mime === 'image/jpg') mime = 'image/jpeg';
  if (mime === 'image/heif') mime = 'image/heic';

  const rawName = String(file.name || '').trim().split('/').pop() || '';
  const dotIdx = rawName.lastIndexOf('.');
  let ext = dotIdx > 0 ? rawName.slice(dotIdx).toLowerCase() : '';

  if (!ext || !EXT_TO_CANONICAL_MIME[ext]) {
    const uriClean = String(file.uri || '').split('?')[0].split('#')[0];
    const uriDot = uriClean.lastIndexOf('.');
    const uriExt = uriDot > uriClean.lastIndexOf('/') ? uriClean.slice(uriDot).toLowerCase() : '';
    if (uriExt && EXT_TO_CANONICAL_MIME[uriExt]) {
      ext = uriExt;
    } else if (MIME_TO_EXT[mime]) {
      ext = MIME_TO_EXT[mime];
    } else if (mime.startsWith('image/')) {
      ext = '.jpg';
    }
  }

  const base = (dotIdx > 0 ? rawName.slice(0, dotIdx) : rawName)
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || `upload-${Date.now()}`;
  const finalName = ext ? `${base}${ext}` : base;
  const finalMime =
    (ext && EXT_TO_CANONICAL_MIME[ext]) ||
    (mime && mime !== 'application/octet-stream' ? mime : 'application/octet-stream');

  return {
    uri: file.uri,
    name: finalName,
    mimeType: finalMime,
  };
}
