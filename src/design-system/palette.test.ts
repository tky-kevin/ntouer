import test from 'node:test';
import assert from 'node:assert/strict';
import { customTokens, contrast, readCustom, defaultCustom, isHex, themes } from './palette.ts';

test('custom palette validates saved values and never accepts CSS injection', () => {
  for (const value of [
    null,
    {},
    { canvas: 'red', accent: '#ffffff' },
    { canvas: '#123456', accent: 'var(--text)' },
  ])
    assert.deepEqual(readCustom(value), defaultCustom);
  assert.equal(isHex('#abc'), false);
  assert.deepEqual(readCustom({ canvas: '#ABCDEF', accent: '#aabbcc' }), {
    canvas: '#ABCDEF',
    accent: '#aabbcc',
  });
});
test('custom colors keep foregrounds readable across light, dark and saturated backgrounds', () => {
  for (const canvas of [
    '#000000',
    '#ffffff',
    '#777777',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    '#101820',
    '#faf5ee',
  ]) {
    for (const accent of ['#000000', '#ffffff', '#777777', '#ff0000', '#80d8f7', canvas]) {
      const t = customTokens({ canvas, accent });
      for (const bg of [t.canvas, t.surface])
        for (const fg of [t.text, t.muted, t['accent-text'], t.danger])
          assert.ok(contrast(bg, fg) >= 4.5, `${canvas} / ${accent} / ${fg}`);
      assert.ok(contrast(t.accent, t['on-accent']) >= 4.5);
    }
  }
});

test('accent fills preserve the requested yellow and light presets remain readable', () => {
  const yellow = customTokens({ canvas: '#ffffff', accent: '#e5c52a' });
  assert.equal(yellow.accent, '#e5c52a');
  assert.equal(yellow['on-accent'], '#000000');
  assert.equal(yellow['accent-text'], '#000000');
  for (const theme of themes.slice(4)) {
    const t = customTokens({ canvas: theme.canvas, accent: theme.color });
    assert.equal(t['color-scheme'], 'light');
    assert.equal(t.accent, theme.color);
    assert.ok(contrast(t['on-accent'], t.accent) >= 4.5);
    assert.ok(contrast(t['accent-text'], t.canvas) >= 4.5);
  }
});
