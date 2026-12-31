import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fields,
  traitFields,
  hasBackground,
  placement,
  traitValue,
  traitOptions,
  matchesTrait,
  filterTraits,
  traitCounts,
  updateTraitCounts,
} from '../src/model.ts';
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

test('Optional slots use the same choices, exclude duplicates and match both general and specific filters', () => {
  const mon = { landscape: 0, type: 'Mystic', type2: 'Angel', material: 'Ice', material2: 'Super metal' };
  for (const [key, second] of [
    ['type', 'type2'],
    ['material', 'material2'],
  ]) {
    assert.equal(traitValue(mon, key), mon[key] + ' · ' + mon[second]);
    assert.equal(traitValue(mon, second), mon[second]);
    assert(matchesTrait(mon, key, mon[second]));
    assert(matchesTrait(mon, key, mon[key]));
    assert(matchesTrait(mon, second, mon[second]));
    assert(!matchesTrait(mon, second, mon[key]));
    assert(!matchesTrait(mon, second, '-'));
    assert(!traitOptions(mon, key).includes(mon[second]));
    assert(!traitOptions(mon, second).includes(mon[key]));
    const cleared = { ...mon, [second]: '' };
    assert.equal(traitValue(cleared, key), mon[key]);
    assert(matchesTrait(cleared, second, '-'));
    assert(!matchesTrait(cleared, key, '-'));
    assert(traitOptions(cleared, key).includes(mon[second]));
    assert.deepEqual(traitOptions({}, key), traitOptions({}, second));
  }
  const landscape = { ...mon, landscape: 1 };
  for (const key of traitFields) {
    assert.equal(traitValue(landscape, key), '');
    assert(!matchesTrait(landscape, key, '-'));
    assert(!matchesTrait(landscape, key, 'Angel'));
  }
});

const emptyTraits = { type: '', type2: '', material: '', material2: '' };
const first = {
  ...emptyTraits,
  type: 'Demon',
  type2: 'Angel',
  material: 'Bone',
  material2: 'Gem',
  disabled: 0,
  landscape: 0,
};

test('Live totals apply a change once, even across an optimistic update and sync replay', () => {
  const saved = traitCounts();
  updateTraitCounts(saved, undefined, first);
  const copy = traitCounts(saved);
  const edited = { ...first, type: 'Mystic', material2: 'Ice' };
  updateTraitCounts(copy, first, edited);
  assert.equal(copy.type.values.get('Mystic'), 1);
  assert.equal(copy.type.values.has('Demon'), false);
  assert.equal(copy.type.values.get('Angel'), 1);
  assert.equal(copy.type.assigned, 1);
  assert.equal(copy.type2.values.has('Mystic'), false);
  assert.equal(copy.material.values.get('Ice'), 1);
  assert.equal(copy.material2.values.has('Gem'), false);
  assert.equal(saved.material2.values.get('Gem'), 1);
  updateTraitCounts(saved, first, edited);
  updateTraitCounts(saved, edited, { ...edited, rev: 10 });
  assert.deepEqual(saved, copy);
  for (const flag of ['disabled', 'landscape']) {
    const excluded = { ...edited, [flag]: 1 };
    updateTraitCounts(saved, edited, excluded);
    assert.deepEqual(saved, traitCounts());
    updateTraitCounts(saved, excluded, edited);
    assert.deepEqual(saved, copy);
  }
  const swapping = { ...edited, type2: edited.type };
  updateTraitCounts(saved, edited, swapping);
  assert.equal(saved.type.values.get('Mystic'), 1);
  updateTraitCounts(saved, swapping, { ...swapping, type: '', material2: '' });
  assert.equal(saved.type.assigned, 1);
  assert.equal(saved.material2.unassigned, 1);
});

test('Dropdown alternatives honor other filters, while sort counts reflect actual matches', () => {
  const second = { ...first, type: 'Demon', type2: '', material: 'Ice', material2: '' };
  const third = { ...second, type: 'Mystic' };
  const bombed = { ...first, disabled: 1 };
  const landscape = { ...first, landscape: 1 };
  const rows = [first, second, third, bombed, landscape];
  const { matching, filterCounts, sortCounts } = filterTraits(
    rows,
    { ...emptyTraits, type: 'Demon', material: 'Ice' },
    false,
  );
  assert.deepEqual(matching, [second]);
  assert.deepEqual(
    [...filterCounts.type.values],
    [
      ['Demon', 1],
      ['Mystic', 1],
    ],
  );
  assert.deepEqual(
    [...filterCounts.material.values],
    [
      ['Bone', 1],
      ['Gem', 1],
      ['Ice', 1],
    ],
  );
  assert.equal(filterCounts.type2.unassigned, 1);
  assert.deepEqual([...sortCounts.material.values], [['Ice', 1]]);
  assert.equal(sortCounts.type.assigned, 1);
  const all = traitCounts();
  for (const row of rows) updateTraitCounts(all, undefined, row);
  const full = filterTraits(rows, emptyTraits, false, all);
  assert.equal(full.sortCounts, all);
  assert.equal(full.filterCounts, all);
  assert.equal(full.sortCounts.type.assigned, 3);
  assert.equal(full.sortCounts.type2.unassigned, 2);
  assert.equal(full.sortCounts.type2.values.get('Angel'), 1);
  assert.deepEqual(full.matching, rows);
  const disabled = filterTraits([bombed], emptyTraits, true);
  assert.equal(disabled.filterCounts.type2.assigned, 1);
  assert.equal(disabled.sortCounts.material.values.get('Gem'), 1);
});
