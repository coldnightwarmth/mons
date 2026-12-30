import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustPixels, isTone, neutral, toneFilter } from '../src/tone.ts';
import { uniformCrop } from '../src/painting.ts';

test('Adjustment values are bounded and survive a change of framing', () => {
  const tone = { brightness: -100, contrast: 100, saturation: -34 };
  assert(isTone(tone));
  for (const bad of [
    null,
    {},
    { ...tone, contrast: 101 },
    { ...tone, saturation: -101 },
    { ...tone, brightness: '0' },
    { ...tone, extra: 0 },
  ])
    assert.equal(isTone(bad), false);
  const frame = { x: 0, y: 0, w: 1024, h: 1024, scale: 80, tone };
  assert.deepEqual(uniformCrop(frame, 1024, 1024, 20).tone, tone);
  assert.equal(toneFilter(tone), 'brightness(0%) contrast(200%) saturate(66%)');
  assert.equal(toneFilter(neutral), 'none');
});

test('Color rendering preserves alpha, supports full desaturation and resets to neutral', () => {
  const pixel = (change) => {
    const p = new Uint8ClampedArray([200, 100, 40, 37]);
    adjustPixels(p, { ...neutral, ...change });
    return Array.from(p);
  };
  assert.deepEqual(pixel({}), [200, 100, 40, 37]);
  assert.deepEqual(pixel({ brightness: -50 }), [100, 50, 20, 37]);
  assert.deepEqual(pixel({ contrast: -100 }), [128, 128, 128, 37]);
  const [r, g, b, a] = pixel({ saturation: -100 });
  assert.equal(r, g);
  assert.equal(g, b);
  assert.equal(a, 37);
});
