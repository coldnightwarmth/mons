import assert from 'node:assert/strict';
import test from 'node:test';
import { foldName, generateNames, tooClose } from '../worker/names.ts';
import { namingHint } from '../src/compare/gallery.ts';

function seeded() {
  let n = 17;
  return () => ((n = (n * 16807) % 2147483647) / 2147483647);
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
