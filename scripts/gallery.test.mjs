import assert from 'node:assert/strict';
import test from 'node:test';
import { fields, hasBackground, placement, traitValue } from '../src/model.ts';
import { uniformCrop } from '../src/painting.ts';

test('Landscape hides all Mon traits without losing the prior settings', () => {
  const mon = {
    landscape: 0,
    background: 1,
    name: 'Sample',
    type: 'Mystic',
    material: 'Ice',
    personality: 'Cute',
    brilliance: 'Fine',
  };
  const landscape = { ...mon, landscape: 1 };
  assert(!hasBackground(landscape));
  assert(fields.every((key) => traitValue(landscape, key) === ''));
  const restored = { ...landscape, landscape: 0 };
  assert(hasBackground(restored));
  assert(fields.every((key) => traitValue(restored, key) === mon[key]));
});

test('Offsets are independent of the frame, including full-scale and wide images', () => {
  const frame = { x: 0, y: 0, w: 1152, h: 768, dx: -93, dy: 64, scale: 100 };
  const crop = uniformCrop(frame, frame.w, frame.h, 30);
  const pos = placement(frame.w, frame.h, frame);
  assert.deepEqual(pos, { factor: 1, x: -93, y: 64, width: 1152, height: 768 });
  assert.deepEqual(placement(frame.w, frame.h, crop), pos);
  assert.deepEqual(placement(frame.w, frame.h, { ...crop, scale: 50 }), {
    factor: 0.5,
    x: 195,
    y: 256,
    width: 576,
    height: 384,
  });
});
