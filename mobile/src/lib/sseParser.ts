import type { ChatSseEvent } from '../types/api';

/**
 * Incremental Server-Sent Events parser tailored for React Native progressive
 * streaming (XMLHttpRequest `onprogress` or ReadableStream chunks).
 * Buffers partial frames across arbitrary chunk boundaries so UTF-8 text and
 * JSON payloads are never dropped or prematurely parsed.
 */
export class SseParser {
  private buffer = '';

  /**
   * Feed the next raw text delta from the HTTP response and receive every
   * complete SSE event parsed from it.
   */
  push(chunk: string): ChatSseEvent[] {
    if (!chunk) return [];
    this.buffer += chunk.replace(/\r\n/g, '\n');

    const events: ChatSseEvent[] = [];
    let separatorIndex = this.buffer.indexOf('\n\n');

    while (separatorIndex !== -1) {
      const rawFrame = this.buffer.slice(0, separatorIndex);
      this.buffer = this.buffer.slice(separatorIndex + 2);
      const parsed = parseSseFrame(rawFrame);
      if (parsed) events.push(parsed);
      separatorIndex = this.buffer.indexOf('\n\n');
    }

    return events;
  }

  /**
   * Flush any trailing frame remaining when the stream closes without a final
   * blank line.
   */
  flush(): ChatSseEvent[] {
    const remaining = this.buffer.trim();
    this.buffer = '';
    if (!remaining) return [];
    const parsed = parseSseFrame(remaining);
    return parsed ? [parsed] : [];
  }

  reset(): void {
    this.buffer = '';
  }
}

export function parseSseFrame(frame: string): ChatSseEvent | null {
  if (!frame.trim()) return null;

  const dataLines: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith(':')) continue; // SSE comment / keep-alive
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  const payload = dataLines.join('\n').trim();
  if (!payload || payload === '[DONE]') return null;

  try {
    const parsed = JSON.parse(payload);
    if (parsed && typeof parsed === 'object') {
      return parsed as ChatSseEvent;
    }
    return null;
  } catch {
    return null;
  }
}
