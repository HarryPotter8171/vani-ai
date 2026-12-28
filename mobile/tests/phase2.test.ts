import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractReadyFileIds,
  formatFileSize,
  inferAttachmentKind,
  isImageAttachment,
  isImageToolName,
  resolveAttachmentImageUrl,
  resolveImageToolLabel,
  toApiAttachments,
} from '../src/lib/attachments.ts';
import {
  filterMemories,
  formatCategoryLabel,
  formatMemoryDate,
  removeMemoryFromList,
  upsertMemoryInList,
} from '../src/lib/memoryHelpers.ts';
import { SseParser } from '../src/lib/sseParser.ts';

describe('attachments helpers', () => {
  it('infers attachment kinds from MIME types and filenames', () => {
    assert.equal(inferAttachmentKind('photo.JPG', ''), 'image');
    assert.equal(inferAttachmentKind('report.pdf', 'application/pdf'), 'pdf');
    assert.equal(inferAttachmentKind('sheet.xlsx', ''), 'xlsx');
    assert.equal(inferAttachmentKind('notes.md', 'text/markdown'), 'markdown');
    assert.equal(inferAttachmentKind('doc.docx', ''), 'docx');
    assert.equal(inferAttachmentKind('data.csv', 'text/csv'), 'csv');
  });

  it('maps only ready attachments with fileId into API payloads', () => {
    const pending = [
      {
        localId: '1',
        uri: 'file:///a.jpg',
        name: 'a.jpg',
        mimeType: 'image/jpeg',
        size: 1024,
        kind: 'image',
        status: 'ready' as const,
        fileId: '11111111-1111-4111-8111-111111111111',
      },
      {
        localId: '2',
        uri: 'file:///b.pdf',
        name: 'b.pdf',
        mimeType: 'application/pdf',
        size: 2048,
        kind: 'pdf',
        status: 'uploading' as const,
      },
      {
        localId: '3',
        uri: 'file:///c.txt',
        name: 'c.txt',
        mimeType: 'text/plain',
        size: 10,
        kind: 'text',
        status: 'error' as const,
      },
    ];

    assert.deepEqual(extractReadyFileIds(pending), ['11111111-1111-4111-8111-111111111111']);
    assert.deepEqual(toApiAttachments(pending), [
      {
        id: '11111111-1111-4111-8111-111111111111',
        fileId: '11111111-1111-4111-8111-111111111111',
        name: 'a.jpg',
        mimeType: 'image/jpeg',
        size: 1024,
        kind: 'image',
      },
    ]);
  });

  it('resolves authenticated file URLs, relative imageUrl, and dataBase64 fallbacks', () => {
    const base = 'https://api.example.com/api';
    assert.deepEqual(
      resolveAttachmentImageUrl(
        { fileId: '22222222-2222-4222-8222-222222222222' },
        base
      ),
      {
        uri: 'https://api.example.com/api/files/22222222-2222-4222-8222-222222222222/content',
        needsAuth: true,
      }
    );
    assert.deepEqual(
      resolveAttachmentImageUrl({ imageUrl: '/api/files/abc/content' }, base),
      { uri: 'https://api.example.com/api/files/abc/content', needsAuth: true }
    );
    assert.deepEqual(
      resolveAttachmentImageUrl({ dataBase64: 'AAAA', mimeType: 'image/webp' }, base),
      { uri: 'data:image/webp;base64,AAAA', needsAuth: false }
    );
    assert.deepEqual(
      resolveAttachmentImageUrl({ localUri: 'file:///tmp/x.png' }, base),
      { uri: 'file:///tmp/x.png', needsAuth: false }
    );
  });

  it('detects image tools and formats sizes', () => {
    assert.equal(isImageToolName('image_generation'), true);
    assert.equal(isImageToolName('image_edit'), true);
    assert.equal(isImageToolName('web_search'), false);
    assert.equal(resolveImageToolLabel('image_generation'), 'Generating image…');
    assert.equal(resolveImageToolLabel('image_edit'), 'Editing image…');
    assert.equal(isImageAttachment({ name: 'pic.webp' }), true);
    assert.equal(isImageAttachment({ kind: 'pdf', name: 'doc.pdf' }), false);
    assert.equal(formatFileSize(1536), '1.5 KB');
  });
});

describe('image SSE events', () => {
  it('parses image tool start/done and generated image payloads', () => {
    const parser = new SseParser();
    const events = parser.push(
      'data: {"tool":{"status":"start","name":"image_edit","displayName":"Editing image"}}\n\n' +
        'data: {"image":{"fileId":"abc","mimeType":"image/png","prompt":"Make sky purple","imageUrl":"/api/files/abc/content","success":true}}\n\n' +
        'data: {"tool":{"status":"done","name":"image_edit","ok":true}}\n\n'
    );
    assert.equal(events.length, 3);
    assert.equal(events[0].tool?.name, 'image_edit');
    assert.equal(events[1].image?.fileId, 'abc');
    assert.equal(events[2].tool?.ok, true);
  });
});

describe('memoryHelpers', () => {
  const now = new Date(2026, 11, 28, 16, 0, 0);
  const items = [
    { id: 'm1', category: 'preference' as const, content: 'Prefers TypeScript strict mode' },
    { id: 'm2', category: 'project' as const, content: 'Building VANI AI Android app', key: 'android_app' },
  ];

  it('filters by category and search query', () => {
    assert.equal(filterMemories(items, '', 'preference').length, 1);
    assert.equal(filterMemories(items, 'android', 'all').length, 1);
    assert.equal(filterMemories(items, 'strict', 'project').length, 0);
  });

  it('upserts and removes memories immutably', () => {
    const added = upsertMemoryInList(items, {
      id: 'm3',
      category: 'fact',
      content: 'Lives in India',
    });
    assert.equal(added.length, 3);
    assert.equal(added[0].id, 'm3');

    const updated = upsertMemoryInList(added, {
      id: 'm1',
      category: 'preference',
      content: 'Prefers Expo SDK 58',
    });
    assert.equal(updated.length, 3);
    assert.equal(updated.find((m) => m.id === 'm1')?.content, 'Prefers Expo SDK 58');

    const removed = removeMemoryFromList(updated, 'm2');
    assert.equal(removed.length, 2);
    assert.equal(removed.some((m) => m.id === 'm2'), false);
  });

  it('formats category labels and relative dates', () => {
    assert.equal(formatCategoryLabel('preference'), 'Preference');
    assert.equal(formatMemoryDate(new Date(now.getTime() - 30_000).toISOString(), now), 'Just now');
    assert.equal(formatMemoryDate(new Date(now.getTime() - 5 * 60_000).toISOString(), now), '5m ago');
    assert.equal(formatMemoryDate(new Date(now.getTime() - 3 * 3600_000).toISOString(), now), '3h ago');
  });
});
