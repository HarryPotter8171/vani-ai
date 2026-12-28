import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import {
  extensionForMime,
  resolveAttachmentImageUrl,
  sanitizeFilename,
} from './attachments';
import type { ImagePreviewItem } from '../types/api';

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Materialize an authenticated backend image, dataBase64 fallback, or local URI
 * into a local cache file suitable for Gallery saving or native Android sharing.
 */
async function materializeImageToCache(
  item: ImagePreviewItem,
  apiBaseUrl: string,
  token: string | null
): Promise<string> {
  if (item.uri && item.uri.startsWith('file://')) {
    return item.uri;
  }

  const ext = extensionForMime(item.mimeType);
  const baseName = sanitizeFilename(item.prompt || item.name || 'vani-image');
  const dest = new File(Paths.cache, `${baseName}-${Date.now()}.${ext}`);

  if (item.dataBase64) {
    dest.create({ overwrite: true });
    dest.write(base64ToBytes(item.dataBase64));
    return dest.uri;
  }

  const resolved = resolveAttachmentImageUrl(
    {
      fileId: item.fileId,
      imageUrl: item.uri,
      mimeType: item.mimeType,
      dataBase64: item.dataBase64,
    },
    apiBaseUrl
  );

  if (!resolved) {
    throw new Error('Image source is unavailable.');
  }

  if (resolved.uri.startsWith('data:')) {
    const commaIdx = resolved.uri.indexOf(',');
    if (commaIdx === -1) throw new Error('Invalid image data.');
    dest.create({ overwrite: true });
    dest.write(base64ToBytes(resolved.uri.slice(commaIdx + 1)));
    return dest.uri;
  }

  if (resolved.uri.startsWith('file://')) {
    return resolved.uri;
  }

  const headers: Record<string, string> = {};
  if (resolved.needsAuth && token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const downloaded = await File.downloadFileAsync(resolved.uri, dest, {
    headers,
    idempotent: true,
  });
  return downloaded.uri;
}

export async function saveImageToGallery(
  item: ImagePreviewItem,
  apiBaseUrl: string,
  token: string | null
): Promise<void> {
  const permission = await MediaLibrary.requestPermissionsAsync(true);
  if (!permission.granted) {
    throw new Error('Gallery permission is required to save images.');
  }
  const localUri = await materializeImageToCache(item, apiBaseUrl, token);
  await MediaLibrary.saveToLibraryAsync(localUri);
}

export async function shareImageFile(
  item: ImagePreviewItem,
  apiBaseUrl: string,
  token: string | null
): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('Sharing is not available on this device.');
  }
  const localUri = await materializeImageToCache(item, apiBaseUrl, token);
  await Sharing.shareAsync(localUri, {
    mimeType: item.mimeType || 'image/png',
    dialogTitle: 'Share image from VANI AI',
  });
}
