import assert from 'node:assert/strict';
import test from 'node:test';
import { foldName, generateNames, nameSets, nextNames, tooClose } from '../worker/names.ts';
import { namingHint } from '../src/compare/gallery.ts';

function seeded() {
  let n = 17;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

test('Name comparisons ignore punctuation, decorations, case and accent changes', () => {
  assert.equal(foldName('✧ Vélooo ✧'), foldName('veloo'));
  assert(tooClose('pyrra', 'pyrru'));
  assert(tooClose('cranberry', 'clanberri'));
  assert(!tooClose('pyrra', 'jamboree'));
});

test('Rerolls use both vocabularies, avoid similar names and return three options', () => {
  const history = ['Trillium', 'Lagoon', 'Bright Chimes', 'Baron Tinsel', 'Lucent', 'Clawberry'];
  const gallery = ['Knickknack', 'Circlet', 'Sprig', 'Frolick', 'Saffron'];
  const random = seeded();
  let prior = [];
  const unique = new Set();
  for (let i = 0; i < 100; i++) {
    const choices = generateNames(history, gallery, prior, undefined, false, random);
    assert.equal(choices.length, 3);
    const avoid = [...history, ...gallery, ...prior].map(foldName);
    for (const name of choices) {
      assert(name.length <= 100);
      const folded = foldName(name);
      assert(!avoid.some((other) => tooClose(folded, other)));
      unique.add(folded);
      avoid.push(folded);
    }
    prior = choices;
  }
  assert(unique.size > 120);
  assert.notDeepEqual(
    generateNames(history, gallery, [], undefined, false, seeded()),
    generateNames(history, [], [], undefined, false, seeded()),
  );
});

test('Visual cues distinguish new images by dominant color and silhouette', () => {
  const parts = Array.from({ length: 5 }, () => new Int8Array(256));
  parts[4] = new Int8Array(65);
  parts[4][26] = 90;
  parts[2][7 * 16 + 1] = 100;
  const wideRed = namingHint(parts);
  assert.equal(wideRed, 30);
  parts[2].fill(0);
  parts[2][7] = 100;
  parts[4].fill(0);
  parts[4][34] = 90;
  const tallBlue = namingHint(parts);
  assert.equal(tallBlue, 23);
  const wide = generateNames([], [], [], wideRed, true, seeded());
  const tall = generateNames([], [], [], tallBlue, false, seeded());
  assert.notDeepEqual(wide, tall);
  assert.match(wide[2], / of /);
});

test('The visible trio advances once per roll and random rolls never restart the sequence', () => {
  const names = generateNames([], [], [], 43, false, seeded(), 3);
  const sets = nameSets(names);
  assert.equal(sets.length, 3);
  assert.deepEqual(nextNames(sets, ''), names.slice(0, 3));
  for (const [index, group] of sets.entries()) {
    const prev = JSON.stringify(group);
    assert.equal(group.length, 3);
    assert.deepEqual(nextNames(sets, prev), sets[index + 1]);
    assert.equal(nextNames(sets, JSON.stringify([...group].reverse())), undefined);
  }
  assert.equal(nextNames(sets, JSON.stringify(['Other', 'Random', 'Names'])), undefined);
  assert.equal(nextNames([], ''), undefined);
  assert.throws(() => nameSets(names.slice(1)));
});

test('All 60 thumbnail hints support three distinct trios and a later free roll', () => {
  const random = seeded();
  const corpus = ['Winklet', 'Circlet', 'Clawberry', 'Saffron'];
  const current = ['Violet', 'Echo', 'Glacier Kid'];
  for (const landscape of [false, true]) {
    for (let hint = 0; hint < 60; hint++) {
      const nine = generateNames(corpus, current, [], hint, landscape, random, 3);
      const later = generateNames(corpus, current, nine, undefined, landscape, random);
      const seen = [...corpus, ...current].map(foldName);
      assert.equal(nine.length, 9);
      assert.equal(later.length, 3);
      for (const name of [...nine, ...later]) {
        const folded = foldName(name);
        assert(!seen.some((n) => tooClose(folded, n)), name);
        seen.push(folded);
      }
      if (landscape) for (const group of nameSets(nine)) assert.match(group[2], / of /);
    }
  }
});
