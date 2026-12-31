import { artwork, comparisonFile } from '../sync';
import { closeness, rankMatches, features, frame, side, stride } from './visual';

export type Reference = {
  gen: 1 | 2;
  name: string;
  url: string;
  offset: number;
  length: number;
  traits: Record<string, string>;
};
type Index = {
  catalog: Reference[];
  matches: Record<string, number[]>;
  percentages?: Record<string, number[]>;
};
let index: Promise<Index> | undefined;
let vectors: Promise<Int8Array> | undefined;

export function comparisonIndex() {
  return (index ??= comparisonFile('index')
    .then((r) => r.json() as Promise<Index>)
    .catch((err) => {
      index = undefined;
      throw err;
    }));
}

export async function imageFeatures(key: string, deep: boolean) {
  const blob = await artwork(key + '.thumb');
  const img = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d')!;
  const factor = side / Math.max(img.width, img.height);
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, side, side);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    img,
    (side - img.width * factor) / 2,
    (side - img.height * factor) / 2,
    img.width * factor,
    img.height * factor,
  );
  img.close();
  const f = frame(ctx.getImageData(0, 0, side, side).data);
  // Browsers without WASM SIMD can still match silhouette, shading, and color.
  const embedding = deep
    ? await import('./inference').then((m) => m.embed(f.input)).catch(() => undefined)
    : undefined;
  return { parts: features(f, embedding), basic: !embedding };
}

async function analyze(key: string, catalogSize: number) {
  vectors ??= comparisonFile('vectors')
    .then((r) => r.arrayBuffer())
    .then((b) => new Int8Array(b))
    .catch((err) => {
      vectors = undefined;
      throw err;
    });
  const [data, { parts, basic }] = await Promise.all([vectors, imageFeatures(key, true)]);
  if (data.length !== catalogSize * stride) throw new Error('Incomplete comparison index.');
  const result = rankMatches(parts, data, !basic);
  if (basic) return { ...result, basic: true };
  // When two curators analyze a fresh upload, use the first saved result on both devices.
  const shared = await comparisonFile('scores', { key, ...result })
    .then((r) => r.json() as Promise<typeof result>)
    .catch(() => result);
  return { ...shared, basic: false };
}
const pending = new Map<string, ReturnType<typeof analyze>>();
export async function search(key: string) {
  const data = await comparisonIndex();
  const { catalog, matches } = data;
  const scores = (data.percentages ??= {});
  let ids = matches[key],
    percentages = scores[key],
    basic = false;
  if (!ids || !percentages) {
    let job = pending.get(key);
    if (!job) {
      job = analyze(key, catalog.length).finally(() => pending.delete(key));
      pending.set(key, job);
    }
    ({ ids, percentages, basic } = await job);
    if (!basic) {
      matches[key] = ids;
      scores[key] = percentages;
    }
  }
  return { references: ids.map((i) => catalog[i]), percentages, score: closeness(percentages), basic };
}

const previews = new Map<number, Promise<Blob>>();
export function preview({ offset, length }: Reference) {
  let job = previews.get(offset);
  if (!job) {
    job = comparisonFile('previews?offset=' + offset + '&length=' + length)
      .then((res) => res.blob())
      .catch((e) => {
        previews.delete(offset);
        throw e;
      });
    previews.set(offset, job);
  }
  return job;
}
