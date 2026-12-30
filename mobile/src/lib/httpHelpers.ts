export interface XhrLike {
  open(method: string, url: string, async?: boolean): void;
  setRequestHeader(name: string, value: string): void;
  getResponseHeader(name: string): string | null;
  send(body?: unknown): void;
  status: number;
  readyState: number;
  responseText: string;
  timeout?: number;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  ontimeout: (() => void) | null;
}

export function isCloudflareChallenge(
  cfMitigatedHeader: string | null | undefined,
  bodyText = ''
): boolean {
  if (String(cfMitigatedHeader || '').toLowerCase().includes('challenge')) {
    return true;
  }
  return /__cf_chl_|challenges\.cloudflare\.com/i.test(bodyText);
}

export function friendlyHttpErrorMessage(
  status: number,
  json: Record<string, unknown> | null,
  fallbackPrefix: string,
  cfChallenge = false
): string {
  if (cfChallenge) {
    return 'Server edge security check blocked this request (Cloudflare challenge). Try switching networks (Wi-Fi / mobile data) or try again shortly.';
  }
  if (typeof json?.error === 'string' && json.error.trim()) {
    return json.error.trim();
  }
  if (status === 429) {
    return 'Too many requests right now. Please wait a few seconds and try again.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'Server is waking up or temporarily busy. Please try again in a moment.';
  }
  return `${fallbackPrefix} (${status})`;
}

export function sendMultipartXhr(
  url: string,
  token: string,
  form: FormData,
  opts?: {
    xhrFactory?: () => XhrLike;
  }
): Promise<{ status: number; responseText: string; cfMitigated: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr: XhrLike = opts?.xhrFactory
      ? opts.xhrFactory()
      : (new XMLHttpRequest() as unknown as XhrLike);
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    // Do NOT set Content-Type manually: RN OkHttp appends the multipart boundary.
    if (typeof xhr.timeout === 'number') {
      xhr.timeout = 90_000;
    }

    xhr.onload = () => {
      resolve({
        status: xhr.status,
        responseText: xhr.responseText || '',
        cfMitigated:
          typeof xhr.getResponseHeader === 'function'
            ? xhr.getResponseHeader('cf-mitigated')
            : null,
      });
    };
    xhr.onerror = () => {
      reject(new Error('NETWORK_ERROR'));
    };
    xhr.ontimeout = () => {
      reject(new Error('TIMEOUT'));
    };

    try {
      xhr.send(form);
    } catch (err) {
      reject(err instanceof Error ? err : new Error('NETWORK_ERROR'));
    }
  });
}
