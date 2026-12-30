import assert from 'node:assert/strict';
import test from 'node:test';
import { repair } from '../src/heal.ts';

const tile = () => ({
  width: 32,
  height: 24,
  data: new Uint8ClampedArray(Array(32 * 24).fill([213, 186, 74, 255]).flat()),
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
