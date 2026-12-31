import { comparisonFile } from '../sync';
import { encodeVector, rankGallery, spectrum } from './gallery';
import { imageFeatures } from './search';
import { closeness, splitFeatures, stride } from './visual';

type ImageFeatures = { parts: Int8Array[]; basic: boolean };
type Ranked = { ranked: [number, string, string][] };
const cache = new Map<string, ImageFeatures>();
let ranked: Map<number, { key: string; result: string }> | undefined;
let fetching: Promise<boolean> | undefined;

function decode(vector: string) {
  const bytes = Int8Array.from(atob(vector), (c) => c.charCodeAt(0));
  if (bytes.length !== stride) throw new Error('Invalid gallery features.');
  return { parts: splitFeatures(bytes), basic: false };
}

async function refresh(allowRanked: boolean) {
  const response = await comparisonFile(allowRanked ? 'gen3?ranked=1' : 'gen3');
  const rows = (await response.json()) as [string, string][] | Ranked;
  if ('ranked' in rows) {
    ranked = new Map(rows.ranked.map(([id, key, result]) => [id, { key, result }]));
    return true;
  }
  for (const [key, vector] of rows) cache.set(key, decode(vector));
  return false;
}

// New images only need their own thumbnail for Color. Never fetch the model
// or the entire collection's vectors for a color sort.
export async function galleryColors(keys: string[], signal: AbortSignal) {
  const values = new Map<string, number>();
  for (const key of keys) {
    signal.throwIfAborted();
    const result = cache.get(key) ?? (await imageFeatures(key, false));
    if (!cache.has(key)) cache.set(key, result);
    values.set(key, spectrum(result.parts[4]));
  }
  return values;
}

export async function peers(id: number, versions: [number, string][], signal: AbortSignal) {
  // A live edit may reach this tab before or after the server response.
  const saved = () => {
    if (ranked?.size !== versions.length || versions.some(([i, k]) => ranked!.get(i)?.key !== k)) return;
    const entry = ranked.get(id);
    if (entry) return JSON.parse(entry.result) as ReturnType<typeof rankGallery> & { score: number };
  };
  const missing = (key: string) => !cache.has(key) || cache.get(key)!.basic;
  const ready = saved();
  if (ready) return { ...ready, basic: false };
  if (versions.some(([, k]) => missing(k))) {
    const receivedRankings = await (fetching ??= refresh(!ranked).finally(() => {
      fetching = undefined;
    }));
    signal.throwIfAborted();
    const result = saved();
    if (result) return { ...result, basic: false };
    // The tab may have a partial gallery during initial sync.
    if (receivedRankings) await refresh(false);
  }
  for (const [, key] of versions) {
    signal.throwIfAborted();
    if (!missing(key)) continue;
    let result: ImageFeatures = await imageFeatures(key, true);
    if (!result.basic) {
      const vector = encodeVector(result.parts);
      result = await comparisonFile('gen3', { key, vector })
        .then(async (r) => decode((await r.json()) as string))
        .catch(() => result);
    }
    if (!result.basic || !cache.has(key)) cache.set(key, result);
  }
  signal.throwIfAborted();
  const basic = versions.some(([, key]) => cache.get(key)!.basic);
  const vectors = new Map(versions.map(([i, key]) => [i, cache.get(key)!.parts]));
  const result = rankGallery(id, vectors, basic);
  return { ...result, basic, score: closeness(result.percentages) };
}
