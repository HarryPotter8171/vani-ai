import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { synthesizeVoiceTts } from './apiClient';
import { audioExtensionForMime, stripMarkdownForSpeech } from './voiceHelpers';

let activePlayer: AudioPlayer | null = null;
let activeSub: { remove?: () => void } | null = null;
let activeOwnerId: string | null = null;
let activeFinishCb: (() => void) | null = null;

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function stopActiveAudio(): void {
  const cb = activeFinishCb;
  activeFinishCb = null;
  activeOwnerId = null;

  try {
    activeSub?.remove?.();
  } catch {
    /* ignore */
  }
  activeSub = null;

  if (activePlayer) {
    try {
      activePlayer.pause();
      activePlayer.remove();
    } catch {
      /* ignore */
    }
    activePlayer = null;
  }

  cb?.();
}

export function getActiveAudioOwnerId(): string | null {
  return activeOwnerId;
}

export async function playAudioBytes(
  bytes: Uint8Array,
  extension: string,
  ownerId: string,
  onFinished?: () => void,
  playbackRate = 1
): Promise<void> {
  stopActiveAudio();

  await setAudioModeAsync({
    allowsRecording: false,
    playsInSilentMode: true,
    shouldPlayInBackground: false,
    shouldRouteThroughEarpiece: false,
    interruptionMode: 'doNotMix',
  });

  const file = new File(Paths.cache, `vani-tts-${Date.now()}.${extension}`);
  file.create({ overwrite: true });
  file.write(bytes);

  const player = createAudioPlayer({ uri: file.uri });
  if (playbackRate && playbackRate !== 1 && typeof player.setPlaybackRate === 'function') {
    try {
      player.setPlaybackRate(playbackRate);
    } catch {
      /* ignore unsupported rate */
    }
  }
  activePlayer = player;
  activeOwnerId = ownerId;
  activeFinishCb = onFinished ?? null;

  activeSub = player.addListener('playbackStatusUpdate', (status) => {
    if (status.didJustFinish) {
      if (activePlayer === player) {
        stopActiveAudio();
      }
    }
  });

  player.play();
}

export async function playBase64Audio(
  base64: string,
  mimeType: string,
  format: string | undefined,
  ownerId: string,
  onFinished?: () => void,
  playbackRate = 1
): Promise<void> {
  const ext = audioExtensionForMime(mimeType, format);
  const bytes = base64ToBytes(base64);
  await playAudioBytes(bytes, ext, ownerId, onFinished, playbackRate);
}

/**
 * Play read-aloud TTS for an assistant message:
 *   1. Try `POST /api/tts` (ElevenLabs MP3) first for natural voice quality.
 *   2. Seamlessly fall back to `POST /api/voice/tts` when ElevenLabs isn't configured.
 */
export async function playMessageReadAloud({
  baseUrl,
  token,
  text,
  messageId,
  voiceId,
  speed = 1,
  onFinished,
}: {
  baseUrl: string;
  token: string;
  text: string;
  messageId: string;
  voiceId?: string | null;
  speed?: number;
  onFinished?: () => void;
}): Promise<void> {
  const spokenText = stripMarkdownForSpeech(text).slice(0, 4500);
  if (!spokenText) {
    throw new Error('Nothing readable to play.');
  }

  // Primary: ElevenLabs MP3 stream via /api/tts
  try {
    const res = await fetch(`${baseUrl}/tts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: spokenText,
        ...(voiceId ? { voiceId } : {}),
        ...(speed ? { speed } : {}),
      }),
    });
    if (res.status === 401) {
      const authErr = new Error('Session expired. Please sign in again.');
      (authErr as { status?: number }).status = 401;
      throw authErr;
    }
    if (res.ok) {
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength > 0) {
        await playAudioBytes(new Uint8Array(arrayBuf), 'mp3', messageId, onFinished, speed);
        return;
      }
    }
  } catch (err) {
    if ((err as { status?: number })?.status === 401) throw err;
    /* fall through to /api/voice/tts */
  }

  // Fallback: Gemini/backend /api/voice/tts
  const fallback = await synthesizeVoiceTts(baseUrl, token, { text: spokenText, speed });
  if (!fallback.audioBase64) {
    throw new Error('Speech is temporarily unavailable.');
  }
  await playBase64Audio(
    fallback.audioBase64,
    fallback.mimeType,
    fallback.format,
    messageId,
    onFinished,
    speed
  );
}
