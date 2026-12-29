import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractReasoningBlock,
  parseMarkdownBlocks,
  tokenizeCodeLine,
} from '../src/lib/markdownParser.ts';
import {
  applyComposerModeToPrompt,
  getModelDisplayMeta,
  getTimeAwareGreeting,
  getUserInitials,
  sortFlagshipModels,
} from '../src/lib/uiHelpers.ts';

describe('Phase 1 UI overhaul helpers', () => {
  it('formats time-aware greetings with optional first name', () => {
    assert.equal(
      getTimeAwareGreeting('Himanshu Gupta', new Date(2026, 0, 1, 9, 0)),
      'Good morning, Himanshu'
    );
    assert.equal(
      getTimeAwareGreeting('Himanshu', new Date(2026, 0, 1, 14, 0)),
      'Good afternoon, Himanshu'
    );
    assert.equal(
      getTimeAwareGreeting('Himanshu', new Date(2026, 0, 1, 19, 0)),
      'Good evening, Himanshu'
    );
    assert.equal(
      getTimeAwareGreeting('Himanshu', new Date(2026, 0, 1, 23, 30)),
      'Late-night ideas, Himanshu?'
    );
    assert.equal(
      getTimeAwareGreeting('', new Date(2026, 0, 1, 8, 0)),
      'Good morning'
    );
  });

  it('parses GFM markdown tables cleanly', () => {
    const md = [
      'Here is a comparison:',
      '',
      '| Model | Speed | Best For |',
      '| --- | :---: | --- |',
      '| Gemini 2.5 Flash | Fast | Everyday |',
      '| Claude Sonnet 4 | Medium | Coding |',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    assert.equal(blocks.length, 2);
    assert.equal(blocks[0].type, 'paragraph');
    assert.deepEqual(blocks[1], {
      type: 'table',
      headers: ['Model', 'Speed', 'Best For'],
      rows: [
        ['Gemini 2.5 Flash', 'Fast', 'Everyday'],
        ['Claude Sonnet 4', 'Medium', 'Coding'],
      ],
    });
  });

  it('extracts closed and streaming <think> reasoning blocks', () => {
    const closed = extractReasoningBlock('<think>Step 1\nStep 2</think>\n\nFinal answer');
    assert.deepEqual(closed, {
      reasoning: 'Step 1\nStep 2',
      isThinkingOpen: false,
      answer: 'Final answer',
    });

    const streaming = extractReasoningBlock('<think>Analyzing options...');
    assert.deepEqual(streaming, {
      reasoning: 'Analyzing options...',
      isThinkingOpen: true,
      answer: '',
    });

    const plain = extractReasoningBlock('Hello world');
    assert.deepEqual(plain, {
      reasoning: null,
      isThinkingOpen: false,
      answer: 'Hello world',
    });
  });

  it('tokenizes code lines with keywords, strings, comments, and numbers', () => {
    const tsTokens = tokenizeCodeLine('const n = 42; // answer', 'ts');
    assert.equal(tsTokens[0].kind, 'keyword');
    assert.equal(tsTokens[0].text, 'const');
    assert.ok(tsTokens.some((t) => t.kind === 'number' && t.text === '42'));
    assert.ok(tsTokens.some((t) => t.kind === 'comment' && t.text === '// answer'));

    const pyTokens = tokenizeCodeLine('def greet(): # hi', 'python');
    assert.ok(pyTokens.some((t) => t.kind === 'keyword' && t.text === 'def'));
    assert.ok(pyTokens.some((t) => t.kind === 'comment' && t.text === '# hi'));
  });

  it('sorts and decorates flagship OpenRouter models with concise tags', () => {
    const models = [
      { key: 'openrouter/openai/gpt-4o', id: 'openai/gpt-4o', provider: 'openrouter', displayName: 'GPT-4o' },
      { key: 'openrouter/anthropic/claude-sonnet-4', id: 'anthropic/claude-sonnet-4', provider: 'openrouter', displayName: 'Claude Sonnet 4' },
      { key: 'openrouter/google/gemini-2.5-flash', id: 'google/gemini-2.5-flash', provider: 'openrouter', displayName: 'Gemini 2.5 Flash' },
    ];
    const sorted = sortFlagshipModels(models);
    assert.deepEqual(
      sorted.map((m) => m.id),
      ['google/gemini-2.5-flash', 'anthropic/claude-sonnet-4', 'openai/gpt-4o']
    );
    assert.deepEqual(getModelDisplayMeta(sorted[1]).tags, ['Best for Code', 'Reasoning']);
  });

  it('applies active composer modes and computes user initials', () => {
    assert.equal(
      applyComposerModeToPrompt('latest React Native news', 'web_search'),
      'Search the web for current information and answer: latest React Native news'
    );
    assert.equal(
      applyComposerModeToPrompt('a neon cyberpunk alley', 'image_gen'),
      'Generate an image: a neon cyberpunk alley'
    );
    assert.equal(
      applyComposerModeToPrompt('Generate an owl', 'image_gen'),
      'Generate an owl'
    );
    assert.equal(getUserInitials('Himanshu Gupta', 'h@example.com'), 'HG');
    assert.equal(getUserInitials('', 'vani@example.com'), 'VA');
  });
});
