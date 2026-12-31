// Node 24. Input, intermediate files, and output stay outside the Pages build.
import { readFileSync as read, writeFileSync as write, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { isMainThread, Worker, workerData } from 'node:worker_threads';
import { strict as assert } from 'node:assert';
import sharp from 'sharp';
import * as ort from 'onnxruntime-web';
import { features, frame, rankMatches, side, stride, splitFeatures } from '../src/compare/visual.ts';
import { sortCache } from './sort-cache.mjs';

const [root, manifest, thumbs] = process.argv.slice(2);
const dir = join(root, 'data'),
  out = join(root, 'out'),
  cache = join(root, 'cache');
const load = (file) => JSON.parse(read(file, 'utf8'));
const model = join(root, 'dinov2.onnx');
const hash = (b) => createHash('sha256').update(b).digest('hex');
const version = hash(read(new URL('../src/compare/visual.ts', import.meta.url))).slice(0, 10);
if (!isMainThread) {
  ort.env.wasm.numThreads = 1;
  let session;
  for (const { path, key } of workerData) {
    if (existsSync(key)) continue;
    session ??= await ort.InferenceSession.create(read(model));
    const rgba = await sharp(path)
      .resize(side, side, { fit: 'contain', background: 'white' })
      .flatten({ background: 'white' })
      .ensureAlpha()
      .raw()
      .toBuffer();
    const f = frame(rgba);
    const input = new ort.Tensor('float32', f.input, [1, 3, side, side]);
    const { last_hidden_state: h } = await session.run({ pixel_values: input });
    assert.deepEqual(h.dims, [1, 257, 384]);
    write(key, Buffer.concat(features(f, h.data).map((v) => Buffer.from(v.buffer))));
    h.dispose();
    input.dispose();
  }
} else {
  assert.equal(hash(read(model)), '3afdc8bc63b50558d6e5770f5b799bb82455c2311183a2de43803f343a29d917');
  mkdirSync(cache, { recursive: true });
  mkdirSync(out, { recursive: true });
  const refs = readdirSync(dir)
    .filter((n) => n.endsWith('.json'))
    .sort()
    .map((n) => load(join(dir, n)));
  assert.equal(refs.filter((x) => x.gen === 1).length, 144);
  assert.equal(refs.filter((x) => x.gen === 2).length, 777);
  assert.equal(new Set(refs.map((x) => x.url)).size, refs.length);
  const mons = load(manifest);
  const files = [...refs.map((r) => join(dir, r.id)), ...mons.map((m) => join(thumbs, m.id + '.webp'))];
  const jobs = files.map((path) => ({ path, key: join(cache, version + '-' + hash(read(path))) }));
  const threads = 4;
  console.log('Analyzing', refs.length, 'references and', mons.length, 'gallery images.');
  await Promise.all(
    Array.from(
      { length: threads },
      (_, i) =>
        new Promise((ok, fail) => {
          const worker = new Worker(new URL(import.meta.url), {
            argv: [root, manifest, thumbs],
            workerData: jobs.filter((_, j) => j % threads === i),
          });
          worker.on('error', fail);
          worker.on('exit', (code) => (code ? fail(new Error('Analysis stopped')) : ok()));
        }),
    ),
  );
  const vectors = jobs.map((j) => new Int8Array(read(j.key)));
  assert(vectors.every((v) => v.length === stride));
  const data = new Int8Array(Buffer.concat(vectors.slice(0, refs.length).map((v) => Buffer.from(v.buffer))));
  write(join(out, 'vectors'), data);
  const matches = {},
    percentages = {};
  for (const [i, m] of mons.entries()) {
    const vec = vectors[i + refs.length];
    const query = splitFeatures(vec);
    const { ids, percentages: scores } = rankMatches(query, data);
    assert.equal(new Set(ids).size, 6);
    matches[m.edit || m.source] = ids;
    percentages[m.edit || m.source] = scores;
  }
  let offset = 0;
  const catalog = [],
    images = [];
  for (const r of refs) {
    assert(/^https:\/\/opensea.io\/item\/ethereum\/0x[\da-f]{40}\/\d+$/.test(r.url));
    assert(r.name && Object.keys(r.traits).length);
    const image = await sharp(join(dir, r.id))
      .resize(420, 420, { fit: 'contain', background: 'white' })
      .webp({ quality: 93 })
      .toBuffer();
    images.push(image);
    catalog.push({ name: r.name, gen: r.gen, url: r.url, traits: r.traits, offset, length: image.length });
    offset += image.length;
  }
  write(join(out, 'previews'), Buffer.concat(images));
  write(join(out, 'index'), JSON.stringify({ catalog, matches, percentages }));
  const gallery = new Map(mons.map((m, i) => [m.edit || m.source, vectors[i + refs.length]]));
  write(join(out, 'sort-cache.sql'), sortCache(mons, gallery, percentages));
  write(join(out, 'model'), read(model));
  console.log(
    'Indexed',
    Object.keys(matches).length,
    'Mons.',
    images.length,
    'thumbnails.',
    offset,
    'bytes.',
  );
}
