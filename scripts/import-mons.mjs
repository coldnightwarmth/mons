import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const source = process.argv[2];
const files = fs
  .readdirSync(source)
  .filter((n) => n.endsWith('.png'))
  .sort();
for (const dir of ['private/mons', 'private/thumbs']) fs.mkdirSync(dir, { recursive: true });
// First import only. Use the in-app uploader for additional batches.
if (files.length !== 161) throw new Error('This import order is for the initial 161 PNGs.');
const lead = [
  54, 22, 16, 104, 51, 59, 39, 4, 106, 2, 68, 114, 136, 56, 13, 121, 31, 38, 10, 58, 102, 1, 50, 70, 11,
  115, 101, 53, 69, 60, 8, 73, 78, 88, 92, 131, 28, 57, 40, 14, 67, 19, 105, 76, 65, 75, 47, 12, 23, 3,
  96, 25, 24, 81, 79, 128, 41, 26, 49, 52,
];
const order = [...new Set([...lead, ...files.map((_, i) => i + 1)])];
const manifest = [];
for (let i = 0; i < order.length; i++) {
  const file = files[order[i] - 1],
    id = i + 1;
  const art = sharp(path.join(source, file));
  await art
    .clone()
    .png({ compressionLevel: 8, adaptiveFiltering: true })
    .toFile('private/mons/' + id + '.png');
  await art
    .clone()
    .resize(560)
    .webp({ quality: 91 })
    .toFile('private/thumbs/' + id + '.webp');
  manifest.push({ id, file });
}
fs.writeFileSync('private/originals.json', JSON.stringify(manifest, null, 2) + '\n');
