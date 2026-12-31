import { comparisonFile } from '../sync';
import { encodeVector, rankGallery, spectrum } from './gallery';
import { imageFeatures } from './search';
import { closeness, splitFeatures, stride } from './visual';

type ImageFeatures = { parts: Int8Array[]; basic: boolean };
const cache = new Map<string, ImageFeatures>();
let fetching: Promise<void> | undefined;

function decode(vector: string) {
  const bytes = Int8Array.from(atob(vector), (c) => c.charCodeAt(0));
  if (bytes.length !== stride) throw new Error('Invalid gallery features.');
  return { parts: splitFeatures(bytes), basic: false };
}

async function refresh() {
  const response = await comparisonFile('gen3');
  const rows = (await response.json()) as [string, string][];
  for (const [key, vector] of rows) cache.set(key, decode(vector));
}

async function load(keys: string[], deep: boolean, signal: AbortSignal) {
  const missing = (key: string) => !cache.has(key) || (deep && cache.get(key)!.basic);
  if (!keys.some(missing)) return;
  await (fetching ??= refresh().finally(() => {
    fetching = undefined;
  }));
  // Just-uploaded and edited images may not have a shared vector yet.
  // Color needs only the local palette, so it never downloads the visual model.
  for (const key of keys) {
    signal.throwIfAborted();
    if (!missing(key)) continue;
    let result: ImageFeatures = await imageFeatures(key, deep);
    if (!result.basic) {
      const vector = encodeVector(result.parts);
      result = await comparisonFile('gen3', { key, vector })
        .then(async (r) => decode((await r.json()) as string))
        .catch(() => result);
    }
    if (!result.basic || !cache.has(key)) cache.set(key, result);
  }
}

export async function galleryColors(keys: string[], signal: AbortSignal) {
  await load(keys, false, signal);
  return new Map(keys.map((key) => [key, spectrum(cache.get(key)!.parts[4])]));
}

export async function peers(id: number, versions: [number, string][], signal: AbortSignal) {
  await load(
    versions.map(([, key]) => key),
    true,
    signal,
  );
  signal.throwIfAborted();
  const basic = versions.some(([, key]) => cache.get(key)!.basic);
  const vectors = new Map(versions.map(([i, key]) => [i, cache.get(key)!.parts]));
  const result = rankGallery(id, vectors, basic);
  return { ...result, basic, score: closeness(result.percentages) };
}
