import test from 'node:test';
import assert from 'node:assert/strict';
import { customTokens, contrast, readCustom, defaultCustom, isHex } from './palette.ts';

test('custom palette validates saved values and never accepts CSS injection',()=>{
  for(const value of [null,{}, {canvas:'red',accent:'#ffffff'},{canvas:'#123456',accent:'var(--text)'}]) assert.deepEqual(readCustom(value),defaultCustom);
  assert.equal(isHex('#abc'),false);
  assert.deepEqual(readCustom({canvas:'#ABCDEF',accent:'#aabbcc'}),{canvas:'#ABCDEF',accent:'#aabbcc'});
});
test('custom colors keep foregrounds readable across light, dark and saturated backgrounds',()=>{
  for(const canvas of ['#000000','#ffffff','#777777','#ff0000','#00ff00','#0000ff','#101820','#faf5ee']) {
    for(const accent of ['#000000','#ffffff','#777777','#ff0000','#80d8f7',canvas]) {
      const t=customTokens({canvas,accent});
      for(const bg of [t.canvas,t.surface]) for(const fg of [t.text,t.muted,t.accent,t.danger]) assert.ok(contrast(bg,fg)>=4.5,`${canvas} / ${accent} / ${fg}`);
      assert.ok(contrast(t.accent,t['on-accent'])>=4.5);
    }
  }
});
