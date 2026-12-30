import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUploadFile, resolveAttachmentImageUrl } from '../src/lib/attachments.ts';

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
});
