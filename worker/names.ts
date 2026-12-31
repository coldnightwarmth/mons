// Reference labels live in private D1. Never send the full naming corpus to the browser.
const vowels = /[aeiouy]/;
const skip =
  /^(?:with|from|the|little|king|lord|queen|blue|green|super|pink|gold|white|gray|dark|black|pale|light|mana|metal|armored|royal|prince|baby|spiked|helmet)$/;
export const foldName = (name: string) =>
  name
    .normalize('NFKD')
    .toLowerCase()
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

const tones = [
  'ruby pyrr ember',
  'amber kiln rust',
  'sol gild yolk',
  'lime zest bud',
  'moss verd fern',
  'jade mint virid',
  'aqua tide dew',
  'floe rime sky',
  'lazu cobalt dusk',
  'vio nyx ameth',
  'orchid plum mauve',
  'rose gum blush',
  'opal pearl milk',
  'tin steel grey',
  'nox ink soot',
];
const forms = ['orb peb pip', 'spire quill pin', 'wing fin drift', 'bulwark crag heft'];
const titles = [
  'Prince',
  'Lil',
  'Royal',
  'Elder',
  'Armored',
  'Pale',
  'King',
  'Sir',
  'Lost',
  'Grand',
  'Prof.',
  'Saint',
];
const epithets = [
  'the Odd',
  'of the Veil',
  'the Last',
  'with cap',
  'Deluxe',
  'of Io',
  'the Seer',
  'the Collector',
  'in Bloom',
  'Mk. II',
  'the Wanderer',
];
const places = ['Vale', 'Pass', 'Mirror', 'Mere', 'Shore', 'Sea', 'Gate', 'Hollow', 'Heights'];
const marks = ['✰', '⋆', '⟡', '✧', '☾'];
const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);

export function generateNames(
  reference: string[],
  current: string[],
  previous: string[],
  hint?: number,
  landscape = false,
  random = Math.random,
) {
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  const historic = roots(reference);
  const modern = roots(current);
  const corpus = [...reference, ...current, ...previous].filter(Boolean);
  const blocked = [...new Set([...corpus.map(foldName), ...roots(corpus.filter((s) => s.includes(' ')))])];
  const fallback = [
    'dapple',
    'moon',
    'loamy',
    'shimmer',
    'cinder',
    'glimmer',
    'merry',
    'shard',
    'tumble',
    'honey',
    'drizzle',
    'wobble',
    'mallow',
    'shimmering',
    'hollow',
    'willow',
  ];
  // Give the smaller, evolving Gen 3 vocabulary about a third of the draws.
  const word = () => pick(modern.length && random() < 0.36 ? modern : historic.length ? historic : fallback);
  const visual = hint !== undefined && Number.isInteger(hint) && hint >= 0 && hint < 60 ? hint : undefined;
  const suggestions: string[] = [];
  for (let attempt = 0; attempt < 120 && suggestions.length < 3; attempt++) {
    const i = suggestions.length;
    let start = word(),
      end = word();
    // New uploads supply a palette and silhouette. Rerolls have no image hint.
    if (visual !== undefined && attempt < 60) {
      const color = tones[visual % 15].split(' ');
      const shape = forms[Math.floor(visual / 15)].split(' ');
      start = i === 0 ? pick(color) : i === 1 ? pick(shape) : pick([...color, ...shape]);
    } else {
      start = start.slice(0, 2 + Math.floor(random() * Math.min(start.length - 2, 4)));
    }
    // Join at a consonant/vowel boundary rather than simply appending whole names.
    const isVowel = vowels.test(start.at(-1)!);
    const cuts = [];
    for (let c = Math.max(1, end.length - 5); c <= end.length - 2; c++) {
      if (vowels.test(end[c]) !== isVowel) cuts.push(c);
    }
    if (!cuts.length) continue;
    end = end.slice(pick(cuts));
    let base = start + end;
    if (random() < 0.06) base = base.slice(0, 3) + base.slice(0, 3);
    if (
      base.length < 5 ||
      /[^aeiouy]{4}|[aeiouy]{4}|(.)\1\1|fuck|shit|cunt|nigg|dick|piss|cock|bitch|rape|slut/.test(base)
    )
      continue;
    if (blocked.some((n) => tooClose(n, base))) continue;
    let name = random() < 0.06 ? base : capitalize(base);
    const style = random();
    if (landscape && i === 2) name = pick(places) + ' of ' + name;
    else if (landscape && i === 1) name += ' ' + pick(places);
    else if (style < 0.035) {
      const m = pick(marks);
      name = m + name + (m === '☾' ? '☽' : m);
    } else if (style < 0.14) name = pick(titles) + ' ' + name;
    else if (style < 0.21) name += ' ' + pick(epithets);
    else if (style < 0.235) name += '-' + (1 + Math.floor(random() * 99));
    const normalized = foldName(name);
    if (normalized !== base && blocked.some((n) => tooClose(n, normalized))) continue;
    suggestions.push(name);
    blocked.push(base, normalized);
  }
  if (suggestions.length !== 3) throw new Error('Could not find three distinct names.');
  return suggestions;
}
