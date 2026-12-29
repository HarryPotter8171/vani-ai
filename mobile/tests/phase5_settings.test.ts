import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT_PRESETS,
  TEXT_SIZE_SCALES,
  amoledColors,
  applyAccentToTheme,
  darkColors,
  lightColors,
} from '../src/theme/colors.ts';
import {
  formatChatsExportJson,
  formatChatsExportMarkdown,
  formatHealthStatus,
  hasStylePreset,
  isHapticsEnabled,
  setHapticsEnabledState,
  STYLE_PRESETS,
  toggleStylePreset,
} from '../src/lib/settingsHelpers.ts';

describe('Phase 2 settings, theme accent, export & haptics helpers', () => {
  it('applies curated accent swatches dynamically across dark, AMOLED, and light themes', () => {
    assert.equal(ACCENT_PRESETS.length, 5);
    const blueDark = applyAccentToTheme(darkColors, 'blue', false);
    assert.equal(blueDark.accent, '#5B9BFF');
    assert.equal(blueDark.background, darkColors.background);

    const emeraldAmoled = applyAccentToTheme(amoledColors, 'emerald', false);
    assert.equal(emeraldAmoled.accent, '#2DD4A0');
    assert.equal(emeraldAmoled.background, '#000000');

    const roseLight = applyAccentToTheme(lightColors, 'rose', true);
    assert.equal(roseLight.accent, '#E11D48');
    assert.equal(roseLight.background, '#FFFFFF');
  });

  it('defines progressive text size scales', () => {
    assert.ok(TEXT_SIZE_SCALES.small < TEXT_SIZE_SCALES.default);
    assert.ok(TEXT_SIZE_SCALES.default < TEXT_SIZE_SCALES.large);
  });

  it('gates global haptics state cleanly', () => {
    setHapticsEnabledState(false);
    assert.equal(isHapticsEnabled(), false);
    setHapticsEnabledState(true);
    assert.equal(isHapticsEnabled(), true);
  });

  it('toggles style preset snippets idempotently inside Response Style', () => {
    const hinglish = STYLE_PRESETS.find((p) => p.id === 'hinglish')!;
    const concise = STYLE_PRESETS.find((p) => p.id === 'concise')!;

    let text = '';
    text = toggleStylePreset(text, hinglish.snippet);
    assert.equal(hasStylePreset(text, hinglish.snippet), true);

    text = toggleStylePreset(text, concise.snippet);
    assert.equal(hasStylePreset(text, concise.snippet), true);

    text = toggleStylePreset(text, hinglish.snippet);
    assert.equal(hasStylePreset(text, hinglish.snippet), false);
    assert.equal(hasStylePreset(text, concise.snippet), true);
  });

  it('formats live health status pill text accurately', () => {
    assert.equal(formatHealthStatus({ online: true, latencyMs: 84.4 }), 'Online • 84ms');
    assert.equal(formatHealthStatus({ online: true, latencyMs: null }), 'Online');
    assert.equal(formatHealthStatus({ online: false, latencyMs: null }), 'Offline');
  });

  it('formats exported chats cleanly as Markdown and JSON', () => {
    const sample = [
      {
        _id: 'c1',
        title: 'Expo Tips',
        pinned: true,
        updatedAt: '2026-12-29T10:00:00.000Z',
        messages: [
          { role: 'user' as const, content: 'How do I test?' },
          { role: 'assistant' as const, content: 'Run npm test!' },
        ],
      },
    ];
    const md = formatChatsExportMarkdown(sample);
    assert.ok(md.includes('## Expo Tips'));
    assert.ok(md.includes('**You:** How do I test?'));
    assert.ok(md.includes('**VANI:** Run npm test!'));

    const parsed = JSON.parse(formatChatsExportJson(sample));
    assert.equal(parsed.total, 1);
    assert.equal(parsed.chats[0].title, 'Expo Tips');
    assert.equal(parsed.chats[0].messages.length, 2);
  });
});
