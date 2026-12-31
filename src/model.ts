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

export const countedFields = ['type', 'material', 'type2', 'material2'] as const;
export type CountedField = (typeof countedFields)[number];
export function isCounted(field: string): field is CountedField {
  return countedFields.some((key) => key === field);
}
export type Counts = { assigned: number; unassigned: number; values: Map<string, number> };
export function traitCounts(source?: Record<CountedField, Counts>) {
  const copy = (key: CountedField): Counts => ({
    assigned: source?.[key].assigned ?? 0,
    unassigned: source?.[key].unassigned ?? 0,
    values: new Map(source?.[key].values),
  });
  return {
    type: copy('type'),
    material: copy('material'),
    type2: copy('type2'),
    material2: copy('material2'),
  };
}
export type TraitCounts = ReturnType<typeof traitCounts>;

function tally(counts: TraitCounts, m: Mon, field: CountedField, delta: number) {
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
  if (was === now && before && countedFields.every((key) => before[key] === after[key])) return;
  for (const key of countedFields) {
    if (was) tally(counts, before, key, -1);
    if (now) tally(counts, after, key, 1);
  }
}

// A filter shows the result of picking each alternative while holding the
// other filters fixed. Sort counts describe only the current results.
export function filterTraits(
  candidates: Mon[],
  filters: Record<CountedField, string>,
  disabledOnly: boolean,
  allCounts?: TraitCounts,
) {
  const active = countedFields.filter((field) => filters[field]);
  if (!active.length && allCounts)
    return { matching: candidates, filterCounts: allCounts, sortCounts: allCounts };
  const filterCounts = traitCounts();
  const sortCounts = traitCounts();
  const matching = candidates.filter((m) => {
    const misses = active.filter((field) => !matchesTrait(m, field, filters[field]));
    if (!m.landscape && !!m.disabled === disabledOnly) {
      if (!misses.length) {
        for (const field of countedFields) {
          tally(filterCounts, m, field, 1);
          tally(sortCounts, m, field, 1);
        }
      } else if (misses.length === 1) tally(filterCounts, m, misses[0], 1);
    }
    return !misses.length;
  });
  return { matching, filterCounts, sortCounts };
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
export const tag = (id: number) => '#' + String(id).padStart(3, '0');
export const fileKey = (m: Mon, kind: 'full' | 'thumb' | 'original' = 'full') => {
  const key = (kind !== 'original' && m.edit) || m.source;
  return key + (kind === 'thumb' ? '.thumb' : '');
};
