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
      { key: 'openrouter/openai/gpt-5.6-terra', id: 'openai/gpt-5.6-terra', provider: 'openrouter', displayName: 'GPT-5.6 Terra' },
      { key: 'openrouter/anthropic/claude-sonnet-5.6', id: 'anthropic/claude-sonnet-5.6', provider: 'openrouter', displayName: 'Claude Sonnet 5.6' },
      { key: 'openrouter/google/gemini-3.1-flash-lite', id: 'google/gemini-3.1-flash-lite', provider: 'openrouter', displayName: 'Gemini 3.1 Flash Lite' },
      { key: 'openrouter/perplexity/sonar', id: 'perplexity/sonar', provider: 'openrouter', displayName: 'Perplexity Sonar' },
    ];
    const sorted = sortFlagshipModels(models);
    assert.deepEqual(
      sorted.map((m) => m.id),
      [
        'google/gemini-3.1-flash-lite',
        'anthropic/claude-sonnet-5.6',
        'openai/gpt-5.6-terra',
        'perplexity/sonar',
      ]
    );
    assert.deepEqual(getModelDisplayMeta(sorted[0]).tags, ['Fast', 'Vision']);
    assert.deepEqual(getModelDisplayMeta(sorted[1]).tags, ['Pro', 'Vision']);
    assert.deepEqual(getModelDisplayMeta(sorted[3]).tags, ['Search', 'Fast']);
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
