import test from 'node:test';
import assert from 'node:assert/strict';
import { cropRange, uniformCrop } from '../src/painting.ts';
import {
  closeness,
  closest,
  features,
  frame,
  rankMatches,
  side,
  splitFeatures,
  stride,
} from '../src/compare/visual.ts';

test('Uniform crop preserves placement and image scale, with equal insets', () => {
  const original = { x: 0, y: 0, w: 1024, h: 1024, scale: 66, dx: 5, dy: -20 };
  const half = uniformCrop(original, 1024, 1024, 50);
  assert.deepEqual(half, { ...original, x: 256, y: 256, w: 512, h: 512 });
  assert.equal(cropRange(half, 1024, 1024).value, 50);
  assert.deepEqual(uniformCrop(half, 1024, 1024, 0), original);
});

test('Free crops maintain their aspect ratio and stay inside the image', () => {
  const current = { x: 100, y: 90, w: 600, h: 300 };
  assert.deepEqual(uniformCrop(current, 1000, 800, 60), { x: 200, y: 140, w: 400, h: 200 });
  assert.deepEqual(uniformCrop(current, 1000, 800, 0), { x: 0, y: 0, w: 1000, h: 500 });
  for (let percent = 0; percent <= 100; percent++) {
    const { x, y, w, h } = uniformCrop(current, 1000, 800, percent);
    assert(w >= 24 && h >= 24 && x >= 0 && y >= 0 && x + w <= 1000 && y + h <= 800);
    assert(Math.abs(w / h - 2) < 0.05);
  }
});

test('Matching ignores surrounding whitespace and returns the six nearest distinct indices', () => {
  const figure = (size, r, g, b) => {
    const rgba = new Uint8Array(side * side * 4).fill(255);
    const margin = (side - size) / 2;
    for (let y = margin; y < side - margin; y++)
      for (let x = margin; x < side - margin; x++) rgba.set([r, g, b], (y * side + x) * 4);
    return features(frame(rgba));
  };
  const candidates = [
    [255, 0, 0],
    [255, 238, 19],
    [74, 74, 74],
    [15, 200, 90],
    [58, 10, 255],
    [200, 152, 20],
    [63, 201, 222],
    [255, 0, 180],
  ];
  const bytes = Int8Array.from(
    candidates.flatMap((rgb) => figure(126, ...rgb).flatMap((part) => Array.from(part))),
  );
  assert.equal(bytes.length, candidates.length * stride);
  const ids = closest(figure(70, 58, 10, 255), bytes, false);
  assert.equal(ids[0], 4);
  assert.equal(ids.length, 6);
  assert.equal(new Set(ids).size, 6);
  assert.equal(closest(splitFeatures(bytes.subarray(4 * stride, 5 * stride)), bytes)[0], 4);
  const exact = rankMatches(splitFeatures(bytes.subarray(4 * stride, 5 * stride)), bytes, false);
  assert.equal(exact.percentages[0], 100);
  assert.equal(exact.percentages.length, 6);
  const approximate = rankMatches(figure(126, 92, 37, 226), bytes, false);
  assert(approximate.percentages[0] < 100);
  assert(approximate.percentages.every((n, i, values) => n >= 0 && n <= (values[i - 1] ?? 100)));
});

test('Similarity scores use the complete catalog and handle a blank frame', () => {
  const blank = splitFeatures(new Int8Array(stride));
  const result = rankMatches(blank, new Int8Array(10 * stride));
  assert.deepEqual(result.ids, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(result.percentages, [0, 0, 0, 0, 0, 0]);
  assert.equal(closeness(result.percentages), 0);
});

test('Closeness favors a strong first match and gives every rank some influence', () => {
  const base = [85, 65, 58, 53, 40, 30];
  assert.equal(closeness(Array(6).fill(72)), 72);
  const overall = closeness(base);
  assert(overall < 85 && overall > 65);
  const increases = base.map((_, i) => closeness(base.with(i, base[i] + 1)) - overall);
  assert(increases.every((n, i) => n > 0 && (!i || n < increases[i - 1])));
  assert(closeness([90, 40, 35, 30, 25, 20]) > closeness(Array(6).fill(65)));
  assert.equal(closeness([100, 0, 0, 0, 0, 0]), Math.sqrt((10000 * 32) / 63));
});
