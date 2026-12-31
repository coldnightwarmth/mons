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
