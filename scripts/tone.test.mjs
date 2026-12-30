import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustPixels, curveTable, straight, isTone, neutral, toneFilter } from '../src/tone.ts';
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

test('A curve uses bounded integer pairs with ordered inputs covering black through white', () => {
  assert(
    isTone({
      ...neutral,
      curve: [
        [0, 20],
        [70, 221],
        [255, 214],
      ],
    }),
  );
  for (const curve of [
    null,
    [],
    [
      [0, 0],
      [255, 256],
    ],
    [
      [0, 0],
      [0, 99],
      [255, 255],
    ],
    [
      [1, 0],
      [255, 255],
    ],
    [
      [0, 1],
      [70, 29.5],
      [255, 120],
    ],
    [
      [0, 0],
      [170, 160],
      [70, 30],
      [255, 255],
    ],
    [
      [0, 0],
      [254, 255],
    ],
  ]) {
    assert(!isTone({ ...neutral, curve }));
  }
});

test('The RGB curve passes through each point without overshoot and preserves transparency', () => {
  const points = [
    [0, 8],
    [52, 59],
    [69, 149],
    [99, 149],
    [156, 57],
    [255, 249],
  ];
  const table = curveTable(points);
  for (const [x, y] of points) assert.equal(table[x], y);
  for (let n = 1; n < points.length; n++) {
    const [from, start] = points[n - 1],
      [to, finish] = points[n];
    for (let x = from; x <= to; x++)
      assert(table[x] >= Math.min(start, finish) && table[x] <= Math.max(start, finish));
  }
  assert(curveTable(straight).every((v, i) => v === i));
  const pixel = new Uint8ClampedArray([52, 69, 255, 32]);
  adjustPixels(pixel, { ...neutral, curve: points });
  assert.deepEqual([...pixel], [59, 149, 249, 32]);
  adjustPixels(pixel, { ...neutral, curve: points, saturation: -100 });
  assert.equal(pixel[0], pixel[2]);
  assert.equal(pixel[3], 32);
});
