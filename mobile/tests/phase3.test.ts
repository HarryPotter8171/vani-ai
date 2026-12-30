import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  audioExtensionForMime,
  computeMeterLevel,
  formatRecordingDuration,
  formatVoiceError,
  getVoicePhaseLabel,
  stripMarkdownForSpeech,
} from '../src/lib/voiceHelpers.ts';
import {
  applyResearchSseEvent,
  createInitialResearchState,
  extractDomain,
  formatResearchStatus,
  removeResearchFromList,
} from '../src/lib/researchHelpers.ts';

describe('voiceHelpers', () => {
  it('formats phase labels for idle, listening, muted, thinking, speaking, and error', () => {
    assert.equal(getVoicePhaseLabel('idle', false), 'Tap to speak');
    assert.equal(getVoicePhaseLabel('listening', false), 'Listening…');
    assert.equal(getVoicePhaseLabel('listening', true), 'Microphone muted');
    assert.equal(getVoicePhaseLabel('thinking', false), 'Thinking…');
    assert.equal(getVoicePhaseLabel('speaking', false), 'Speaking…');
    assert.equal(getVoicePhaseLabel('error', false), 'Microphone access needed');
  });

  it('formats quota 403/4403, rate limit 429, and permission errors clearly', () => {
    assert.match(formatVoiceError({ status: 403, message: '' }), /quota|plan/i);
    assert.match(formatVoiceError({ status: 4403, message: '' }), /quota|plan/i);
    assert.match(formatVoiceError({ status: 429 }), /too many/i);
    assert.match(formatVoiceError(new Error('Permission denied')), /microphone permission/i);
  });

  it('maps audio MIME types/formats to safe cache file extensions', () => {
    assert.equal(audioExtensionForMime('audio/mpeg'), 'mp3');
    assert.equal(audioExtensionForMime('audio/wav'), 'wav');
    assert.equal(audioExtensionForMime('audio/mp4'), 'm4a');
    assert.equal(audioExtensionForMime('application/octet-stream', 'ogg'), 'ogg');
  });

  it('strips Markdown fences, links, and formatting for cleaner TTS playback', () => {
    const out = stripMarkdownForSpeech(
      '# Title\n\nCheck [Expo](https://expo.dev) and **this**:\n```js\nconsole.log(1);\n```'
    );
    assert.equal(out, 'Title Check Expo and this: code block omitted.');
  });

  it('formats recording durations and normalizes metering dB cleanly', () => {
    assert.equal(formatRecordingDuration(0), '0:00');
    assert.equal(formatRecordingDuration(4200), '0:04');
    assert.equal(formatRecordingDuration(72500), '1:12');
    assert.equal(computeMeterLevel(undefined), 0);
    assert.equal(computeMeterLevel(-60), 0);
    assert.equal(computeMeterLevel(-30), 0.5);
    assert.equal(computeMeterLevel(0), 1);
    assert.equal(computeMeterLevel(5), 1);
  });
});

describe('researchHelpers', () => {
  it('reduces SSE lifecycle events into live progress, sources, and final report', () => {
    let state = createInitialResearchState('Tallest peaks');
    state = applyResearchSseEvent(state, {
      type: 'session_start',
      sessionId: 'rs-1',
      chatId: 'chat-1',
      status: 'running',
    });
    state = applyResearchSseEvent(state, {
      type: 'phase',
      phase: 'searching',
      detail: 'Searching web sources',
      progress: 35,
    });
    state = applyResearchSseEvent(state, {
      type: 'source',
      source: { url: 'https://www.example.com/everest', title: 'Everest' },
    });
    // Duplicate source URL is deduplicated
    state = applyResearchSseEvent(state, {
      type: 'source',
      source: { url: 'https://www.example.com/everest', title: 'Everest dup' },
    });
    state = applyResearchSseEvent(state, {
      type: 'completed',
      report: '## Summary\nEverest is 8,849 m.',
      confidence: 0.91,
    });

    assert.equal(state.sessionId, 'rs-1');
    assert.equal(state.chatId, 'chat-1');
    assert.equal(state.status, 'completed');
    assert.equal(state.progress, 100);
    assert.equal(state.sources.length, 1);
    assert.equal(state.confidence, 0.91);
    assert.match(state.report, /Everest/);
  });

  it('handles cancellation, error events, domain extraction, and list deletion', () => {
    const cancelled = applyResearchSseEvent(createInitialResearchState('q'), {
      type: 'cancelled',
      reason: 'User stopped',
    });
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.error, 'User stopped');

    assert.equal(extractDomain('https://www.docs.expo.dev/versions/latest'), 'docs.expo.dev');
    assert.equal(formatResearchStatus('completed'), 'Completed');

    const next = removeResearchFromList(
      [
        { id: '1', query: 'a', status: 'completed' },
        { id: '2', query: 'b', status: 'completed' },
      ],
      '1'
    );
    assert.deepEqual(next, [{ id: '2', query: 'b', status: 'completed' }]);
  });
});
