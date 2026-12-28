import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SseParser, parseSseFrame } from '../src/lib/sseParser.ts';
import { filterChats, groupChatsByDate } from '../src/lib/chatGrouping.ts';
import { parseInlineMarkdown, parseMarkdownBlocks } from '../src/lib/markdownParser.ts';

describe('SseParser', () => {
  it('reassembles JSON frames split across arbitrary TCP chunks', () => {
    const parser = new SseParser();
    assert.deepEqual(parser.push('data: {"del'), []);
    assert.deepEqual(parser.push('ta":"Hel'), []);
    const events = parser.push('lo"}\n\ndata: {"delta":" world"}\n\n');
    assert.deepEqual(events, [{ delta: 'Hello' }, { delta: ' world' }]);
  });

  it('handles CRLF separators, comments, replace flags, and trailing flush', () => {
    const parser = new SseParser();
    const events = parser.push(
      ': keep-alive\r\n\r\ndata: {"meta":{"model":"gemini-2.5-flash","provider":"gemini"}}\r\n\r\ndata: {"delta":"final","replace":true}'
    );
    assert.equal(events.length, 1);
    assert.equal(events[0].meta?.provider, 'gemini');
    const flushed = parser.flush();
    assert.deepEqual(flushed, [{ delta: 'final', replace: true }]);
  });

  it('ignores malformed JSON frames and [DONE] sentinels safely', () => {
    assert.equal(parseSseFrame('data: [DONE]'), null);
    assert.equal(parseSseFrame('data: {not-json'), null);
    assert.equal(parseSseFrame(': heartbeat'), null);
  });

  it('parses tool, done, and error events cleanly', () => {
    const parser = new SseParser();
    const events = parser.push(
      'data: {"tool":{"status":"start","name":"web_search","displayName":"Searching web"}}\n\n' +
        'data: {"done":true,"chatId":"abc123","projectId":null}\n\n' +
        'data: {"error":"Rate limited"}\n\n'
    );
    assert.deepEqual(events, [
      { tool: { status: 'start', name: 'web_search', displayName: 'Searching web' } },
      { done: true, chatId: 'abc123', projectId: null },
      { error: 'Rate limited' },
    ]);
  });
});

describe('groupChatsByDate & filterChats', () => {
  const now = new Date(2026, 11, 28, 15, 0, 0); // Dec 28, 2026 15:00 local

  const sample = [
    { _id: '1', title: 'Pinned chat', pinned: true, updatedAt: new Date(2026, 10, 1).toISOString() },
    { _id: '2', title: 'Today chat', updatedAt: new Date(2026, 11, 28, 10, 0).toISOString() },
    { _id: '3', title: 'Yesterday chat', updatedAt: new Date(2026, 11, 27, 18, 0).toISOString() },
    { _id: '4', title: 'Last week chat', updatedAt: new Date(2026, 11, 23, 9, 0).toISOString() },
    { _id: '5', title: 'Ancient chat', updatedAt: new Date(2026, 9, 10, 9, 0).toISOString() },
  ];

  it('groups chats into Pinned, Today, Yesterday, Previous 7 Days, and Older', () => {
    const groups = groupChatsByDate(sample, now);
    assert.deepEqual(
      groups.map((g) => g.title),
      ['Pinned', 'Today', 'Yesterday', 'Previous 7 Days', 'Older']
    );
    assert.equal(groups[0].data[0]._id, '1');
    assert.equal(groups[1].data[0]._id, '2');
    assert.equal(groups[2].data[0]._id, '3');
    assert.equal(groups[3].data[0]._id, '4');
    assert.equal(groups[4].data[0]._id, '5');
  });

  it('filters chats case-insensitively by title or lastMessage', () => {
    const hits = filterChats(
      [
        { _id: '1', title: 'React Native Setup', lastMessage: 'Expo Router', updatedAt: now.toISOString() },
        { _id: '2', title: 'Grocery List', lastMessage: 'Apples', updatedAt: now.toISOString() },
      ],
      'expo'
    );
    assert.equal(hits.length, 1);
    assert.equal(hits[0]._id, '1');
  });
});

describe('markdownParser', () => {
  it('parses headings, lists, blockquotes, hr, paragraphs, and fenced code blocks', () => {
    const md = [
      '# Hello',
      '',
      'Some **bold** text.',
      '',
      '- item one',
      '- item two',
      '',
      '1. first',
      '2. second',
      '',
      '> quote line',
      '',
      '---',
      '',
      '```ts',
      'const x = 1;',
      '```',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['heading', 'paragraph', 'bullet', 'ordered', 'blockquote', 'hr', 'code']
    );
    assert.deepEqual(blocks[6], { type: 'code', language: 'ts', code: 'const x = 1;' });
  });

  it('handles unclosed fenced code blocks gracefully while streaming', () => {
    const blocks = parseMarkdownBlocks('```python\nprint("hi")');
    assert.deepEqual(blocks, [
      { type: 'code', language: 'python', code: 'print("hi")' },
    ]);
  });

  it('parses bold, italic, inline code, and https links', () => {
    const segs = parseInlineMarkdown('Use `npm ci` for **fast** *clean* [docs](https://expo.dev).');
    assert.deepEqual(segs, [
      { type: 'text', text: 'Use ' },
      { type: 'code', text: 'npm ci' },
      { type: 'text', text: ' for ' },
      { type: 'bold', text: 'fast' },
      { type: 'text', text: ' ' },
      { type: 'italic', text: 'clean' },
      { type: 'text', text: ' ' },
      { type: 'link', text: 'docs', url: 'https://expo.dev' },
      { type: 'text', text: '.' },
    ]);
  });
});
