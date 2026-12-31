// Reference labels live in private D1. Never send the full naming corpus to the browser.
const vowels = /[aeiouy]/;
const skip =
  /^(?:with|from|the|little|king|lord|queen|blue|green|super|pink|gold|white|gray|dark|black|pale|light|mana|metal|armored|royal|prince|baby|spiked|helmet)$/;
export const foldName = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]/g, '')
    .replace(/(.)\1{2,}/g, '$1$1');

// Exact, case, accent and ornament variants collide. Give longer names a wider
// edit-distance margin. Stop as soon as every prefix is outside the margin.
export function tooClose(a: string, b: string) {
  const length = Math.max(a.length, b.length);
  const limit = length >= 12 ? 3 : length >= 7 ? 2 : 1;
  if (Math.abs(a.length - b.length) > limit) return false;
  if (a === b) return true;
  const row = new Uint16Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) row[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0],
      best = i;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(old + 1, row[j - 1] + 1, prev + Number(a[i - 1] !== b[j - 1]));
      best = Math.min(best, row[j]);
      prev = old;
    }
    if (best > limit) return false;
  }
  return row[b.length] <= limit;
}

function roots(names: string[]) {
  return names.flatMap((s) =>
    (s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(
      (w) => w.length <= 12 && vowels.test(w) && !skip.test(w),
    ),
  );
}

// The thumbnail feature encodes one of 15 palettes and four silhouettes.
const tones = [
  'ruby pyrr ember chili flare scarlet',
  'amber kiln rust ochre copper spice',
  'sol gild yolk honey coin lemon',
  'lime zest bud citron pollen volt',
  'moss verd fern leaf clover grove',
  'jade mint virid malachite reed patina',
  'aqua tide dew glass teal lagoon',
  'floe rime sky rain glacial drift',
  'lazu cobalt dusk deep azure wave',
  'vio nyx amethyst lunar dusk bruise',
  'orchid plum mauve dusk velvet lilac',
  'rose gum blush candy petal peach',
  'opal pearl milk ivory ghost chalk',
  'tin steel grey chrome ash mirror',
  'nox ink soot tar shade eclipse',
].map((s) => s.split(' '));
const forms = [
  'orb pebble pip bubble pod pearl bean jelly button',
  'spire quill pin spike tower crest thorn needle crown',
  'wing fin drift feather ray sail cloud ribbon wave',
  'bulwark crag heft iron brick tank boulder helm fist',
].map((s) => s.split(' '));

const terrain = [
  'lake basin pool spring crater lagoon oasis',
  'peak cliff tower spire summit ridge sky',
  'horizon shore valley tide drift strand plain',
  'stone mountain crag temple ridge monolith fortress',
].map((s) => s.split(' '));
const curios = (
  'omen riddle moat shrine key veil mote mist salt altar prism orbit maze cipher rune vinyl pollen ' +
  'slime velvet breeze mana fossil dust fever sprout dusk torch dream pearl meteor clover bone bloom ' +
  'goblin echo amber silver syrup puddle velvet fang moon ember shard wax tooth petal horn jelly glass ' +
  'static halo comet silk medal mask soda spore gloom bell glove relic moss mirror blade sugar oracle'
).split(' ');
const roles = (
  'hermit dreamer rival heir bellhop courier archivist scout diver mimic warden double intern ' +
  'medium ace juggler collector phantom keeper pilot herald disciple squire thief caller trickster ' +
  'familiar pilgrim runaway witch knight baron jester dealer drummer child sprite witness'
).split(' ');
const titles = [
  'Sir',
  'Star',
  'Dr.',
  'False',
  'Saint',
  'Chief',
  'Pale',
  'Lil',
  'Rare',
  'Tiny',
  'Prime',
  'Lost',
  'Twin',
  'Professor',
  'Lucky',
  'Super',
  'Ultra',
  'Infinite',
  'Akashic',
  'Hollow',
  'Prince',
  'Duke',
  'Baby',
  'Ancient',
];
const tails = [
  'the Odd',
  'in Exile',
  'the Lesser',
  'the Unseen',
  'with a Secret',
  'in Reverse',
  'on Ice',
  'the First',
  'the Elder',
  'After Dark',
  'of the Deep',
  'in Bloom',
  'the Impostor',
  'of Io',
  'Jr.',
  'Mk. II',
  'Prime',
  'Forever',
];
const places = (
  'Vale Pass Mirror Mere Shore Sea Gate Hollow Heights Wells Delta Plains Ruins Rift ' +
  'Spire Crossing Orchard Marsh Isle Sound Sanctuary Falls Portal Garden Summit Depths'
).split(' ');
const marks = ['✰', '⋆', '⟡', '✧', '☾', '❀', '✶', '∿', '◈', '⦅'];
const initials =
  'b bl br ch d dj dr f fl g gl gr h j k kl kr l m n p pl pr r s sh sk sl sm sn sp st sw t tr v w y z'.split(
    ' ',
  );
const vowelsBySound = 'a e i o u ee oo ow ou au ai oi'.split(' ');
const finals =
  'bo biz by cci dle ff g gie go gum in io it ix k ki lo lp mp n nip ny oo op p pi q ri sh t th to tt ur v w x xy y zz'.split(
    ' ',
  );
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const invalid = /[^aeiouy]{5}|[aeiouy]{4}|(.)\1\1|fuck|shit|cunt|nigg|dick|piss|cock|bitch|rape|slut/;
type Pick = <T>(list: T[]) => T;

// Select a vowel/consonant seam, retaining recognizable sounds on both sides.
function blend(start: string, end: string, pick: Pick) {
  const cuts: number[] = [];
  for (let c = Math.max(0, end.length - 5); c <= end.length - 2; c++) {
    if (vowels.test(end[c]) !== vowels.test(start.at(-1)!)) cuts.push(c);
  }
  return start + (cuts.length ? end.slice(pick(cuts)) : pick(vowelsBySound) + end.slice(-2));
}

export function generateNames(
  reference: string[],
  current: string[],
  previous: string[],
  hint?: number,
  landscape = false,
  random = Math.random,
  rounds = 1,
) {
  const pick: Pick = (list) => list[Math.floor(random() * list.length)];
  const historic = roots(reference);
  const modern = roots(current);
  const corpus = [...reference, ...current, ...previous].filter(Boolean);
  const blocked = [...new Set([...corpus.map(foldName), ...roots(corpus.filter((s) => s.includes(' ')))])];
  const collides = (s: string) => blocked.some((n) => tooClose(n, s));
  const word = () =>
    pick(
      modern.length && (!historic.length || random() < 0.36) ? modern : historic.length ? historic : curios,
    );
  const visual = hint !== undefined && Number.isInteger(hint) && hint >= 0 && hint < 60 ? hint : undefined;
  const palette = visual === undefined ? [] : [...tones[visual % 15]];
  const shapes = visual === undefined ? [] : [...(landscape ? terrain : forms)[Math.floor(visual / 15)]];
  const result: string[] = [];
  const usedFormats = new Set<string>();
  const usedCues = new Set<string>();

  for (let round = 0; round < rounds; round++) {
    // Each trio includes a coined name, a wordplay/character name and a wild card.
    const trio: string[] = [];
    for (let slot = 0; slot < 3; slot++) {
      const cues = slot === 0 ? palette : slot === 1 ? shapes : [...palette, ...shapes];
      const fresh = cues.filter((c) => !usedCues.has(c));
      const formats =
        slot === 0
          ? ['splice', 'echo', 'sound', 'suffix']
          : slot === 1
            ? ['fused', 'title', 'role', 'pair', 'tale', 'relic']
            : ['splice', 'echo', 'sound', 'suffix', 'fused', 'pair', 'serial', 'glyph', 'alias', 'tale'];
      const unused = formats.filter((f) => !usedFormats.has(f));
      const format = pick(unused.length ? unused : formats);
      for (let attempt = 0; attempt < 120; attempt++) {
        const cue = fresh.length ? pick(fresh) : undefined;
        const root = word();
        const head = cue ?? root.slice(0, 2 + Math.floor(random() * Math.min(root.length - 2, 4)));
        const syllable = pick(initials) + pick(vowelsBySound);
        const mode = attempt > 30 ? 'splice' : format;
        let base = blend(head, attempt < 50 ? word() : pick(curios), pick);
        if (landscape && slot === 1) base = (cue ?? pick(curios)) + ' ' + pick(places).toLowerCase();
        else if (landscape && slot === 2)
          base = attempt < 8 ? (cue ?? pick(curios)) + ' ' + pick(curios) : base;
        else if (mode === 'echo') {
          const echo = cue ? cue.slice(0, 3) : syllable;
          base = echo + echo + pick(['', 'i', 'u', 'n', 'z', 'o', 'ly', 'bo', 'ki']);
        } else if (mode === 'sound')
          base = cue ? blend(syllable, cue, pick) : syllable + pick(finals) + pick(['', 'i', 'o', 'u', 'a']);
        else if (mode === 'suffix') base = head + pick(finals) + pick(['', 'y', 'o', 'u', 'i', 'ee']);
        else if (mode === 'fused') base = (cue ?? pick(curios)) + pick([...curios, ...roles]);
        else if (mode === 'pair' || mode === 'relic')
          base = (cue ?? pick(curios)) + ' ' + pick(mode === 'pair' ? roles : curios);
        else if (mode === 'role') base = blend(head, word(), pick) + ' ' + pick(roles);
        if (
          base.length < 4 ||
          base.length > 22 ||
          /^(\w+) \1$/.test(base) ||
          invalid.test(base.replaceAll(' ', ''))
        )
          continue;
        const bare = foldName(base);
        if (collides(bare)) continue;
        let name = random() < 0.09 ? base : base.split(' ').map(cap).join(' ');
        if (landscape && slot === 2) name = pick(places) + ' of ' + name;
        else if (landscape && slot === 1) name = base.split(' ').map(cap).join(' ');
        else if (mode === 'title') name = pick(titles) + ' ' + name;
        else if (mode === 'tale') name += ' ' + pick(tails);
        else if (mode === 'serial') name += pick(['-', ' V.', ' X', ' #']) + (1 + Math.floor(random() * 99));
        else if (mode === 'alias') name = cap(syllable + pick(finals)) + ' ' + name;
        else if (mode === 'glyph' || (!landscape && slot === 2 && random() < 0.05)) {
          const m = pick(marks);
          name = m + name + (m === '☾' ? '☽' : m === '⦅' ? '⦆' : m);
        }
        const normalized = foldName(name);
        if (name.length > 32 || invalid.test(normalized) || (normalized !== bare && collides(normalized)))
          continue;
        trio.push(name);
        blocked.push(bare, normalized);
        if (cue) usedCues.add(cue);
        usedFormats.add(mode);
        break;
      }
    }
    if (trio.length !== 3) throw new Error('Could not find three distinct names.');
    result.push(...trio);
  }
  return result;
}

export function nameSets(names: string[]) {
  if (names.length !== 9) throw new Error('Expected nine suggestions.');
  return [names.slice(0, 3), names.slice(3, 6), names.slice(6, 9)];
}

// The visible set doubles as the cursor. A stale request cannot skip a trio.
// Once a free roll is visible it no longer matches any set here.
export function nextNames(sets: string[][], previous: string) {
  if (!previous) return sets[0];
  const index = sets.findIndex((group) => JSON.stringify(group) === previous);
  return index < 0 ? undefined : sets[index + 1];
}
