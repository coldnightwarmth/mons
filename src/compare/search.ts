import { artwork, comparisonFile } from '../sync';
import { closest, features, frame, side, stride } from './visual';

export type Reference = {
  gen: 1 | 2;
  name: string;
  url: string;
  offset: number;
  length: number;
  traits: Record<string, string>;
};
type Index = { catalog: Reference[]; matches: Record<string, number[]> };
let index: Promise<Index> | undefined;
let vectors: Promise<Int8Array> | undefined;

async function analyze(key: string, catalogSize: number) {
  vectors ??= comparisonFile('vectors')
    .then((r) => r.arrayBuffer())
    .then((b) => new Int8Array(b))
    .catch((err) => {
      vectors = undefined;
      throw err;
    });
  const [data, blob] = await Promise.all([vectors, artwork(key + '.thumb')]);
  if (data.length !== catalogSize * stride) throw new Error('Incomplete comparison index.');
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
  const embedding = await import('./inference').then((m) => m.embed(f.input)).catch(() => undefined);
  return { ids: closest(features(f, embedding), data, !!embedding), basic: !embedding };
}
const pending = new Map<string, ReturnType<typeof analyze>>();
export async function search(key: string) {
  index ??= comparisonFile('index')
    .then((r) => r.json() as Promise<Index>)
    .catch((err) => {
      index = undefined;
      throw err;
    });
  const { catalog, matches } = await index;
  let ids = matches[key],
    basic = false;
  if (!ids) {
    let job = pending.get(key);
    if (!job) {
      job = analyze(key, catalog.length).finally(() => pending.delete(key));
      pending.set(key, job);
    }
    ({ ids, basic } = await job);
    if (!basic) matches[key] = ids;
  }
  return { references: ids.map((i) => catalog[i]), basic };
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
