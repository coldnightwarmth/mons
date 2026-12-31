import type { Tone } from './tone';

// Gen 2 primary + supplemental slots, normalized for trailing whitespace.
// https://opensea.io/collection/super-metal-mons-gen-2/traits
const categories = {
  type: [
    'Ancient',
    'Angel',
    'Demon',
    'Drainer',
    'Fielder',
    'Mystic',
    'Spirit',
    'Trickster',
    'Vampire',
    'Zombie',
    '[SECRET RARE]',
  ],
  material: [
    'Bone',
    'Clay',
    'Dust',
    'Gem',
    'Gum',
    'Ice',
    'Liquid',
    'Mana',
    'Metal',
    'Slime',
    'Super mana',
    'Super metal',
    'Ultralight',
  ],
  personality: [
    'Calm',
    'Charming',
    'Cheerful',
    'Cool',
    'Cute',
    'Dope',
    'Holy',
    'Hyper',
    'Kind-hearted',
    'Lucky',
    'Mean',
    'Meh',
    'Mischievous',
    'Neat',
    'Noble',
    'Shy',
    'Sick',
    'Sleepy',
    'Strange',
    'Sweet',
    'Wise',
  ],
  brilliance: ['Fine', 'Good', 'Superb', 'Excellent', 'Perfect'],
};
// One column per category in the list and Compare, one field per saved value.
export const fields = Object.keys(categories) as (keyof typeof categories)[];
export const traits = { ...categories, type2: categories.type, material2: categories.material };
export type Trait = keyof typeof traits;
export const traitFields: Trait[] = ['type', 'material', 'type2', 'material2', 'personality', 'brilliance'];
export const otherSlot: Partial<Record<Trait, Trait>> = {
  type: 'type2',
  type2: 'type',
  material: 'material2',
  material2: 'material',
};
export type Field = Trait | 'name' | 'starred' | 'disabled' | 'landscape' | 'background';
export const labels = {
  name: 'Name',
  type: 'Type',
  type2: 'Type 2',
  material: 'Material',
  material2: 'Material 2',
  personality: 'Personality',
  brilliance: 'GAN Brilliance',
  background: 'Background',
  landscape: 'Landscape',
  starred: 'Starred',
  disabled: 'Disabled',
  closeness: 'Closeness',
  color: 'Color',
  random: 'Random',
  id: 'Mon ID',
  rev: 'Last edited',
};
export type Mon = {
  id: number;
  rev: number;
  file: string;
  source: string;
  name: string;
  suggestions: string;
  type: string;
  type2: string;
  material: string;
  material2: string;
  personality: string;
  brilliance: string;
  starred: number;
  disabled: number;
  background: number;
  landscape: number;
  edit: string;
  crop: string;
  // Read-only sort values for the current image version, outside the trait metadata.
  color?: number | null;
  closeness?: number | null;
};
// Landscape mode keeps the Mon settings dormant so switching back is reversible.
export const hasBackground = (m: Mon) => !m.landscape && !!m.background;
export function traitValues(m: Mon, key: Trait) {
  if (m.landscape) return [];
  const second = key === 'type' || key === 'material' ? otherSlot[key] : undefined;
  return (second ? [m[key], m[second]] : [m[key]]).filter(Boolean);
}
export const traitValue = (m: Mon, key: Trait) => traitValues(m, key).join(' · ');
export function matchesTrait(m: Mon, key: Trait, filter: string) {
  if (!filter) return true;
  if (m.landscape) return false;
  const values = traitValues(m, key);
  return filter === '-' ? values.length === 0 : values.includes(filter);
}
export function traitOptions(m: Mon, key: Trait) {
  const other = otherSlot[key];
  return other ? traits[key].filter((v) => v !== m[other] || v === m[key]) : traits[key];
}

export const isTrait = (field: string): field is Trait => Object.hasOwn(traits, field);
export type Counts = { assigned: number; unassigned: number; values: Map<string, number> };
function bucket(source?: Counts): Counts {
  return {
    assigned: source?.assigned ?? 0,
    unassigned: source?.unassigned ?? 0,
    values: new Map(source?.values),
  };
}
export type TraitCounts = Record<Trait, Counts>;
export function traitCounts(source?: TraitCounts): TraitCounts {
  return {
    type: bucket(source?.type),
    type2: bucket(source?.type2),
    material: bucket(source?.material),
    material2: bucket(source?.material2),
    personality: bucket(source?.personality),
    brilliance: bucket(source?.brilliance),
  };
}

function tally(counts: TraitCounts, m: Mon, field: Trait, delta: number) {
  const bucket = counts[field];
  const values = traitValues(m, field);
  if (values.length) bucket.assigned += delta;
  else bucket.unassigned += delta;
  for (const value of new Set(values)) {
    const next = (bucket.values.get(value) ?? 0) + delta;
    if (next) bucket.values.set(value, next);
    else bucket.values.delete(value);
  }
}

// Update just the changed Mon on sync or optimistic edits. Replayed revisions
// and edits unrelated to these counts have no effect.
export function updateTraitCounts(counts: TraitCounts, before: Mon | undefined, after: Mon) {
  const was = before && !before.landscape && !before.disabled;
  const now = !after.landscape && !after.disabled;
  if (was === now && before && traitFields.every((key) => before[key] === after[key])) return;
  for (const key of traitFields) {
    if (was) tally(counts, before, key, -1);
    if (now) tally(counts, after, key, 1);
  }
}

export const emptyFilters = {
  type: '',
  material: '',
  type2: '',
  material2: '',
  personality: '',
  brilliance: '',
  name: '',
  image: '',
  note: '',
  kind: '',
  background: '',
  status: '',
};
type Filter = keyof typeof emptyFilters;
type Filters = Record<Filter, string>;
const filterFields = Object.keys(emptyFilters) as Filter[];

function increment(counts: Counts, value: string) {
  counts.values.set(value, (counts.values.get(value) ?? 0) + 1);
}

// Search and Starred apply to every dropdown. Count each possible selection
// while keeping the other filters fixed. A piece missing just one filter can
// still contribute to that dropdown, including the All option.
export function filterGallery(
  candidates: Mon[],
  filters: Filters,
  bodies: Map<number, Set<string>>,
  allCounts?: TraitCounts,
  computed?: Partial<Record<'color' | 'closeness', ReadonlyMap<string, number>>>,
) {
  const active = filterFields.filter((field) => filters[field]);
  const cached = !active.length && allCounts;
  const filterCounts = {
    ...(cached || traitCounts()),
    name: bucket(),
    image: bucket(),
    status: bucket(),
    kind: bucket(),
    background: bucket(),
    note: bucket(),
  };
  const sortCounts = cached || traitCounts();
  const totals = Object.fromEntries(filterFields.map((k) => [k, 0])) as Record<Filter, number>;
  const results = { total: 0, named: 0, color: 0, closeness: 0 };
  const disabledOnly = filters.status === 'Disabled';
  const matching = candidates.filter((m) => {
    const notes = bodies.get(m.id);
    const attributes = {
      status: m.disabled ? 'Disabled' : 'Enabled',
      kind: m.landscape ? 'Landscape' : 'Mon',
      name: m.name.trim() ? 'Named' : 'Unnamed',
      image: m.edit ? 'Edited' : 'Original',
      background: m.landscape ? '' : m.background ? 'True' : 'False',
    };
    const misses = active.filter((key) => {
      if (isTrait(key)) return !matchesTrait(m, key, filters[key]);
      if (key === 'note') return !notes?.has(filters.note);
      return filters[key] !== attributes[key];
    });
    const matches = !misses.length;
    // Status is the one dropdown that always compares enabled and disabled pieces.
    if (matches || (misses.length === 1 && misses[0] === 'status')) {
      totals.status++;
      increment(filterCounts.status, attributes.status);
    }
    if (!!m.disabled !== disabledOnly) return matches;

    // Selecting Landscape clears incompatible Mon-only filters in the UI.
    if (m.landscape && misses.every((k) => k === 'kind' || k === 'background' || isTrait(k))) {
      increment(filterCounts.kind, 'Landscape');
    }
    if (misses.length > 1) return false;
    for (const key of matches ? filterFields : misses) {
      if (key === 'status') continue;
      totals[key]++;
      if (isTrait(key)) {
        if (!cached && !m.landscape) {
          tally(filterCounts, m, key, 1);
          if (matches) tally(sortCounts, m, key, 1);
        }
      } else if (key === 'note') {
        notes?.forEach((note) => increment(filterCounts.note, note));
      } else if (key === 'kind') {
        if (!m.landscape) increment(filterCounts.kind, 'Mon');
      } else if (attributes[key]) increment(filterCounts[key], attributes[key]);
    }
    if (matches) {
      results.total++;
      if (m.name.trim()) results.named++;
      if (m.color != null || computed?.color?.has(fileKey(m))) results.color++;
      if (m.closeness != null || computed?.closeness?.has(fileKey(m))) results.closeness++;
    }
    return matches;
  });
  return { matching, filterCounts, totals, sortCounts, results };
}

export type Note = { id: number; mon: number; created: number; author: string; body: string };
export type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
  scale?: number;
  dx?: number;
  dy?: number;
  tone?: Tone;
};
// The frame, padding and drag offsets are stored in unscaled source pixels.
// The editor, thumbnail renderer and PNG exporter use the same transform.
export function placement(w: number, h: number, b?: Box) {
  const factor = (b?.scale ?? 100) / 100;
  const x = ((1 - factor) * w) / 2 + (b?.dx ?? 0),
    y = ((1 - factor) * h) / 2 + (b?.dy ?? 0);
  return { factor, x, y, width: w * factor, height: h * factor };
}
export type Tool = 'Crop' | 'Brush' | 'Liquify' | 'Adjust';

// Keep the original column counts at normal zoom. Limit density so each
// tile still has room for the ID, star and bomb, even on a phone.
const gridLayouts = [
  { width: 1550, base: 6, min: 2, max: 11 },
  { width: 1121, base: 5, min: 2, max: 8 },
  { width: 781, base: 4, min: 2, max: 6 },
  { width: 671, base: 3, min: 1, max: 5 },
  { width: 530, base: 2, min: 1, max: 4 },
  { width: 0, base: 2, min: 1, max: 3 },
] as const;
export const gridLayout = (width: number) => gridLayouts.find((layout) => width >= layout.width)!;

export const tag = (id: number) => '#' + String(id).padStart(3, '0');
export const fileKey = (m: Mon, kind: 'full' | 'thumb' | 'original' = 'full') => {
  const key = (kind !== 'original' && m.edit) || m.source;
  return key + (kind === 'thumb' ? '.thumb' : '');
};
