import assert from 'node:assert/strict';
import test from 'node:test';
import { repair } from '../src/heal.ts';

const tile = () => ({
  width: 32,
  height: 24,
  data: new Uint8ClampedArray(
    Array(32 * 24)
      .fill([213, 186, 74, 255])
      .flat(),
  ),
});

test('Smart Heal removes isolated marks and edge marks without touching unselected pixels', () => {
  const image = tile();
  const mask = new Uint8Array(image.width * image.height);
  for (const start of [0, 273, 669]) {
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const index = start + i * image.width + j;
        mask[index] = 255;
        image.data.set([8, 2, 3, 255], index * 4);
      }
  }
  image.data.set([13, 14, 15, 255], 447 * 4);
  const expected = tile();
  expected.data.set([13, 14, 15, 255], 447 * 4);
  assert.deepEqual(repair(image, mask), expected);
});

test('Smart Heal blends the selection edge and requires some source pixels', () => {
  const image = tile();
  const mask = new Uint8Array(image.width * image.height);
  assert.deepEqual(repair(image, mask), tile());
  image.data[0] = 13;
  mask[0] = 128;
  assert.equal(repair(image, mask).data[0], 113);
  assert.throws(() => repair(image, mask.fill(255)), /unpainted/);
});

function fixture(pixel, select, size = 128) {
  const image = { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < mask.length; i++) {
    const x = i % size,
      y = Math.floor(i / size);
    const v = pixel(x, y);
    image.data.set([v, v, v, 255], 4 * i);
    if (select(x, y)) mask[i] = 255;
  }
  const expected = image.data.slice();
  for (let i = 0; i < mask.length; i++) if (mask[i]) image.data.set([245, 12, 129, 255], 4 * i);
  return { image, expected, mask };
}

const disk = (x, y) => (x - 64) ** 2 + (y - 64) ** 2 <= 13 ** 2;
for (const [name, paint] of [
  ['thin stripe', (x, y) => (Math.abs(x - y) < 3 ? 230 : 65)],
  ['diagonal edge', (x, y) => (x < y ? 40 : 211)],
  ['repeating texture', (x, y) => 90 + (x % 7 < 3 ? 90 : 0) + (y % 6 < 3 ? 40 : 0)],
  ['linear shading', (x, y) => 35 + x + y / 2],
]) {
  test('Smart Heal continues ' + name + ' across a damaged patch', () => {
    const { image, mask, expected } = fixture(paint, disk);
    assert.deepEqual(repair(image, mask).data, expected);
  });
}

test('Smart Heal preserves a curved highlight and never samples the marked pixels', () => {
  const { image, mask, expected } = fixture(
    (x, y) => 80 + x * 0.25 + 80 * Math.exp(-((x - 70 + y * 0.3) ** 2) / 100),
    disk,
  );
  const other = structuredClone(image);
  for (let i = 0; i < mask.length; i++) if (mask[i]) other.data.fill(0, 4 * i, 4 * i + 4);
  const result = repair(image, mask);
  assert.deepEqual(result, repair(other, mask));
  for (let i = 0; i < expected.length; i++)
    assert.ok(Math.abs(expected[i] - result.data[i]) <= (mask[i >> 2] ? 3 : 0));
});

test('local texture fill ignores the damage even on long strokes along image boundaries', () => {
  const { image, mask, expected } = fixture(
    (x, y) => 70 + ((x * 17 + y * 11 + x * y) % 151),
    (x, y) => x < 5 + Math.sin(y) * 2 && y < 116,
  );
  const other = structuredClone(image);
  for (let i = 0; i < mask.length; i++) if (mask[i]) other.data.fill(0, 4 * i, 4 * i + 4);
  const result = repair(image, mask);
  assert.deepEqual(result, repair(other, mask));
  for (let i = 0; i < expected.length; i++) if (!mask[i >> 2]) assert.equal(result.data[i], expected[i]);
});

test('Clone Heal preserves the chosen texture across a sloping change in light and color', () => {
  const { image, mask, expected } = fixture(
    (x, y) => 70 + (x % 8 < 4 ? 30 : 0) + (y % 5 < 2 ? 24 : 0) + (x >= 48 ? x : 0),
    disk,
  );
  repair(image, mask, { x: -48, y: 0 });
  for (let i = 0; i < expected.length; i++)
    assert.ok(Math.abs(expected[i] - image.data[i]) <= (mask[i >> 2] ? 1 : 0));
});

test('Clone Heal clips the sample at the image edge and applies opacity once', () => {
  const { image, mask } = fixture(
    () => 120,
    (x, y) => x < 5 && y < 5,
    16,
  );
  mask.fill(0);
  mask[0] = 255;
  mask[4] = 128;
  image.data.fill(120);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
  image.data[4 * 2] = 220;
  const result = repair(image, mask, { x: -2, y: 0 });
  assert.equal(result.data[0], 120);
  assert.equal(result.data[4 * 4], 170);
});
