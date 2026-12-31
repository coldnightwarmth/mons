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
  filterGallery,
  gridLayout,
  emptyFilters,
  traitCounts,
  updateTraitCounts,
} from '../src/model.ts';
import { uniformCrop } from '../src/painting.ts';

test('Gallery zoom has room in both directions around each responsive default', () => {
  for (const [width, expected] of [
    [320, 2], [670, 2], [671, 3], [780, 3], [781, 4], [1120, 4],
    [1121, 5], [1549, 5], [1550, 6], [1920, 6],
  ]) {
    const { base, min, max } = gridLayout(width);
    assert.equal(base, expected);
    assert(min >= 1 && min < base && base < max);
  }
});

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

const emptyTraits = { type: '', type2: '', material: '', material2: '', personality: '', brilliance: '' };
const first = {
  ...emptyTraits,
  name: '',
  edit: '',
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
  const { matching, filterCounts, sortCounts } = filterGallery(
    rows,
    { ...emptyFilters, type: 'Demon', material: 'Ice' },
    new Map(),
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
  const full = filterGallery(rows, emptyFilters, new Map(), all);
  assert.equal(full.sortCounts, all);
  for (const field of traitFields) assert.equal(full.filterCounts[field], all[field]);
  assert.equal(full.sortCounts.type.assigned, 3);
  assert.equal(full.sortCounts.type2.unassigned, 2);
  assert.equal(full.sortCounts.type2.values.get('Angel'), 1);
  assert.deepEqual(full.matching, rows);
  const disabled = filterGallery(rows, { ...emptyFilters, status: 'Disabled' }, new Map());
  assert.equal(disabled.filterCounts.type2.assigned, 1);
  assert.equal(disabled.sortCounts.material.values.get('Gem'), 1);
});

test('Personality and brilliance follow saved and optimistic changes including clearing a trait', () => {
  const counts = traitCounts();
  updateTraitCounts(counts, undefined, first);
  const edited = { ...first, personality: 'Kind-hearted', brilliance: 'Excellent' };
  updateTraitCounts(counts, first, edited);
  assert.equal(counts.personality.values.get('Kind-hearted'), 1);
  assert.equal(counts.brilliance.values.get('Excellent'), 1);
  const closed = { ...edited, personality: '', brilliance: 'Perfect' };
  updateTraitCounts(counts, edited, closed);
  assert.equal(counts.personality.unassigned, 1);
  assert.equal(counts.personality.values.size, 0);
  assert.deepEqual([...counts.brilliance.values], [['Perfect', 1]]);
  updateTraitCounts(counts, closed, { ...closed, landscape: 1 });
  assert.deepEqual(counts, traitCounts());
});

test('Every filter counts distinct pieces across combined filters, notes, status and landscape switches', () => {
  const one = {
    ...first,
    id: 1,
    name: 'Lilly',
    edit: 'a',
    background: 1,
    personality: 'Shy',
    brilliance: 'Good',
    color: 0,
  };
  const two = {
    ...first,
    id: 2,
    name: '  ',
    edit: '',
    background: 0,
    personality: 'Wise',
    brilliance: 'Good',
    closeness: 0,
  };
  const view = { ...one, id: 3, landscape: 1 };
  const off = { ...two, id: 4, disabled: 1 };
  const notes = new Map([
    [1, new Set(['tag', 'tag', '-'])],
    [3, new Set(['tag'])],
    [4, new Set(['tag'])],
  ]);
  const filter = (values = {}) =>
    filterGallery([one, two, view, off], { ...emptyFilters, ...values }, notes, undefined, {
      closeness: new Map([['a', 3]]),
    });
  const { filterCounts: c, totals, results } = filter();
  assert.deepEqual(results, { total: 3, named: 2, color: 2, closeness: 3 });
  assert.equal(totals.status, 4);
  assert.equal(totals.note, 3);
  assert.equal(totals.type, 3);
  assert.equal(c.status.values.get('Disabled'), 1);
  assert.equal(c.name.values.get('Unnamed'), 1);
  assert.equal(c.kind.values.get('Landscape'), 1);
  assert.equal(c.note.values.get('tag'), 2);
  assert.equal(c.note.values.get('-'), 1);
  assert.equal(c.image.values.get('Edited'), 2);
  assert.equal(c.background.values.get('True'), 1);
  assert.equal(c.background.values.get('False'), 1);
  const combined = filter({ personality: 'Wise', brilliance: 'Good', kind: 'Mon', background: 'False' });
  assert.deepEqual(combined.matching, [two, off]);
  assert.equal(combined.filterCounts.kind.values.get('Landscape'), 1);
  assert.equal(combined.sortCounts.personality.assigned, 1);
  assert.equal(combined.filterCounts.status.values.get('Disabled'), 1);
  assert.equal(combined.filterCounts.note.values.size, 0);
  assert.equal(filter({ status: 'Disabled' }).filterCounts.note.values.get('tag'), 1);
  assert.equal(filter({ note: '-' }).totals.note, 3);
  assert.equal(filter({ note: '-', name: 'Unnamed' }).filterCounts.name.values.get('Named'), 1);
  assert.equal(filter({ note: 'tag' }).totals.background, 2);
  assert.equal(filter({ personality: 'Shy' }).filterCounts.personality.values.get('Wise'), 1);
});
