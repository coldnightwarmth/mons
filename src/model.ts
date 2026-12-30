import type { Tone } from './tone';

// Gen 2 primary + supplemental slots, normalized for trailing whitespace.
// https://opensea.io/collection/super-metal-mons-gen-2/traits
export const traits = {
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
export type Trait = keyof typeof traits;
export const fields = Object.keys(traits) as Trait[];
export type Field = Trait | 'name' | 'starred' | 'disabled' | 'landscape' | 'background';
export const labels = {
  name: 'Name',
  type: 'Type',
  material: 'Material',
  personality: 'Personality',
  brilliance: 'GAN Brilliance',
  background: 'Background',
  landscape: 'Landscape',
  starred: 'Starred',
  disabled: 'Disabled',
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
  type: string;
  material: string;
  personality: string;
  brilliance: string;
  starred: number;
  disabled: number;
  background: number;
  landscape: number;
  edit: string;
  crop: string;
};
// Landscape mode keeps the Mon settings dormant so switching back is reversible.
export const hasBackground = (m: Mon) => !m.landscape && !!m.background;
export const traitValue = (m: Mon, key: Trait) => (m.landscape ? '' : m[key]);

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
