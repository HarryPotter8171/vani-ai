import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUploadFile, resolveAttachmentImageUrl } from '../src/lib/attachments.ts';
import { SseParser } from '../src/lib/sseParser.ts';
import {
  friendlyHttpErrorMessage,
  isCloudflareChallenge,
  sendMultipartXhr,
  type XhrLike,
} from '../src/lib/httpHelpers.ts';

describe('Android upload normalization fixes', () => {
  it('canonicalizes image/jpg and infers missing extensions for Android picker assets', () => {
    const jpg = normalizeUploadFile({
      uri: 'file:///cache/photo_123',
      name: 'IMG_001',
      mimeType: 'image/jpg',
    });
    assert.equal(jpg.name, 'IMG_001.jpg');
    assert.equal(jpg.mimeType, 'image/jpeg');

    const fromUri = normalizeUploadFile({
      uri: 'file:///data/user/0/com.vaniai.app/cache/ImagePicker/abc.png?t=1',
      name: 'photo',
      mimeType: '',
    });
    assert.equal(fromUri.name, 'photo.png');
    assert.equal(fromUri.mimeType, 'image/png');
  });

  it('preserves PDF and DOCX extensions and assigns canonical MIME types', () => {
    const pdf = normalizeUploadFile({
      uri: 'content://com.android.providers.downloads/document/42',
      name: 'My Report (Final)',
      mimeType: 'application/octet-stream',
    });
    assert.equal(pdf.mimeType, 'application/octet-stream');

    const pdfWithMime = normalizeUploadFile({
      uri: 'content://com.android.providers.downloads/document/42',
      name: 'Report',
      mimeType: 'application/pdf',
    });
    assert.equal(pdfWithMime.name, 'Report.pdf');
    assert.equal(pdfWithMime.mimeType, 'application/pdf');

    const docx = normalizeUploadFile({
      uri: 'file:///cache/notes.docx',
      name: 'notes.docx',
      mimeType: 'application/octet-stream',
    });
    assert.equal(docx.name, 'notes.docx');
    assert.equal(
      docx.mimeType,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
  });

  it('resolves data URIs without auth header and API file URLs with auth header', () => {
    const dataRes = resolveAttachmentImageUrl(
      { imageUrl: 'data:image/png;base64,iVBORw0KGgo=' },
      'https://vani-ai-si4x.onrender.com/api'
    );
    assert.deepEqual(dataRes, {
      uri: 'data:image/png;base64,iVBORw0KGgo=',
      needsAuth: false,
    });

    const apiRes = resolveAttachmentImageUrl(
      { fileId: '22222222-2222-4222-8222-222222222222' },
      'https://vani-ai-si4x.onrender.com/api'
    );
    assert.deepEqual(apiRes, {
      uri: 'https://vani-ai-si4x.onrender.com/api/files/22222222-2222-4222-8222-222222222222/content',
      needsAuth: true,
    });
  });

  it('preserves leading spaces and whitespace-only deltas across SSE chunks', () => {
    const parser = new SseParser();
    const rawFrames = [
      'data: {"delta":"No,"}\n\n',
      'data: {"delta":" "}\n\n',
      'data: {"delta":"I\'m"}\n\n',
      'data: {"delta":" VANI"}\n\n',
      'data: {"delta":". "}\n\n',
      'data: {"delta":"Gupta."}\n\n',
      'data: {"delta":" "}\n\n',
      'data: {"delta":"I\'m"}\n\n',
      'data: {"delta":" ready."}\n\n',
    ];
    let combined = '';
    for (const frame of rawFrames) {
      for (const evt of parser.push(frame)) {
        if (evt.delta) combined += evt.delta;
      }
    }
    assert.equal(combined, "No, I'm VANI. Gupta. I'm ready.");
  });

  it('uploads multipart FormData via XMLHttpRequest without manual Content-Type', async () => {
    const calls: Array<{
      method: string;
      url: string;
      headers: Record<string, string>;
      body: FormData | unknown;
    }> = [];

    const makeMockXhr = (status: number, body: string, cfHeader: string | null = null): (() => XhrLike) => {
      return () => {
        const headers: Record<string, string> = {};
        const xhr: XhrLike = {
          status: 0,
          readyState: 0,
          responseText: '',
          timeout: 0,
          onload: null,
          onerror: null,
          ontimeout: null,
          open(method, url) {
            calls.push({ method, url, headers, body: null });
          },
          setRequestHeader(name, value) {
            headers[name] = value;
          },
          getResponseHeader(name) {
            if (name.toLowerCase() === 'cf-mitigated') return cfHeader;
            return null;
          },
          send(payload) {
            calls[calls.length - 1].body = payload;
            xhr.status = status;
            xhr.readyState = 4;
            xhr.responseText = body;
            xhr.onload?.();
          },
        };
        return xhr;
      };
    };

    const form = new FormData();
    form.append('files', 'pdf-payload');

    const res = await sendMultipartXhr(
      'https://vani-ai-si4x.onrender.com/api/files/upload',
      'jwt-token-123',
      form,
      {
        xhrFactory: makeMockXhr(
          201,
          JSON.stringify({
            files: [{ id: 'file-1', filename: 'Naina_Gupta-kundli.pdf' }],
          })
        ),
      }
    );

    assert.equal(res.status, 201);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].url, 'https://vani-ai-si4x.onrender.com/api/files/upload');
    assert.equal(calls[0].headers.Authorization, 'Bearer jwt-token-123');
    assert.equal(calls[0].headers['Content-Type'], undefined);
    assert.ok(calls[0].body instanceof FormData);

    const cfRes = await sendMultipartXhr(
      'https://vani-ai-si4x.onrender.com/api/files/upload',
      'jwt-token-123',
      form,
      { xhrFactory: makeMockXhr(429, '<html>__cf_chl_opt</html>', 'challenge') }
    );
    assert.equal(isCloudflareChallenge(cfRes.cfMitigated, cfRes.responseText), true);
    assert.match(
      friendlyHttpErrorMessage(429, null, 'Upload failed', true),
      /Cloudflare/i
    );
    assert.match(
      friendlyHttpErrorMessage(429, null, 'Upload failed', false),
      /Too many requests/i
    );
  });
});
