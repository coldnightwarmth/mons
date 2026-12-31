import type { Env } from './index';
import { stride } from '../src/compare/visual';

type Result = { ids: number[]; percentages: number[] };
type CatalogIndex = {
  matches: Record<string, number[]>;
  percentages?: Record<string, number[]>;
};

// The full gallery is private. Only request this index when sorting by color
// or comparing within Gen 3. Old edits must never appear as extra candidates.
export async function galleryFeatures(req: Request, env: Env) {
  if (req.method === 'GET') {
    const rows = await env.DB.prepare(
      "SELECT f.image, f.vector FROM mons m JOIN gallery_features_v1 f ON f.image=COALESCE(NULLIF(m.edit, ''), m.source)",
    ).raw<[string, string]>();
    return Response.json(rows);
  }
  if (
    req.headers.get('x-mon-gallery') !== '1' ||
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > 2300
  )
    return new Response(null, { status: 400 });
  const { key, vector } = await req.json<{ key: string; vector: string }>();
  if (
    typeof key !== 'string' ||
    !/^(original-\d+|[0-9a-f-]{36})$/.test(key) ||
    typeof vector !== 'string' ||
    vector.length !== 4 * Math.ceil(stride / 3) ||
    !/^[A-Za-z0-9+/]+==$/.test(vector)
  )
    return new Response(null, { status: 400 });
  const saved = await env.DB.prepare(
    `INSERT INTO gallery_features_v1(image,vector)
     SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM mons WHERE source=?1 OR edit=?1)
     ON CONFLICT(image) DO NOTHING RETURNING vector`,
  )
    .bind(key, vector)
    .first<string>('vector');
  const result =
    saved ??
    (await env.DB.prepare('SELECT vector FROM gallery_features_v1 WHERE image=?')
      .bind(key)
      .first<string>('vector'));
  return result ? Response.json(result) : new Response(null, { status: 404 });
}

// Share full-model results for uploads and edits made since the catalog build.
// Each image version is immutable. A late result must never replace a newer edit.
export async function cacheComparison(req: Request, env: Env) {
  if (
    req.headers.get('x-mon-gallery') !== '1' ||
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > 1024
  )
    return new Response(null, { status: 400 });
  const { key, ids, percentages } = await req.json<Result & { key: string }>();
  if (
    typeof key !== 'string' ||
    !/^(original-\d+|[0-9a-f-]{36})$/.test(key) ||
    !Array.isArray(ids) ||
    ids.length !== 6 ||
    new Set(ids).size !== 6 ||
    !ids.every((n) => Number.isInteger(n) && n >= 0 && n < 921) ||
    !Array.isArray(percentages) ||
    percentages.length !== 6 ||
    !percentages.every((p, i) => Number.isFinite(p) && p >= 0 && p <= (i ? percentages[i - 1] : 100))
  )
    return new Response(null, { status: 400 });
  const row = await env.DB.prepare(
    `INSERT INTO comparison_v1(image,result)
     SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM mons WHERE source=?1 OR edit=?1)
     ON CONFLICT(image) DO NOTHING RETURNING result`,
  )
    .bind(key, JSON.stringify({ ids, percentages }))
    .first<{ result: string }>();
  const cached =
    row ??
    (await env.DB.prepare('SELECT result FROM comparison_v1 WHERE image=?')
      .bind(key)
      .first<{ result: string }>());
  return cached ? Response.json(JSON.parse(cached.result)) : new Response(null, { status: 404 });
}

// One private object per catalog artifact. Read only the requested thumbnail's
// bytes from the image pack, keeping all artwork off the public Pages site.
export async function compare(req: Request, env: Env) {
  const { pathname, searchParams } = new URL(req.url);
  const part = pathname.slice('/compare/v1/'.length);
  if (!['index', 'vectors', 'model', 'previews'].includes(part)) return new Response(null, { status: 404 });
  let range: { offset: number; length: number } | undefined;
  if (part === 'previews') {
    const offset = Number(searchParams.get('offset')),
      length = Number(searchParams.get('length'));
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isInteger(length) ||
      length < 1 ||
      length > 256000
    )
      return new Response(null, { status: 400 });
    range = { offset, length };
  }
  const obj = await env.BUCKET.get('compare/v1/' + part, { range });
  if (!obj) return new Response(null, { status: 404 });
  if (part === 'index') {
    const rows = await env.DB.prepare(
      'SELECT image, result FROM comparison_v1 WHERE image IN (SELECT source FROM mons UNION SELECT edit FROM mons)',
    ).all<{ image: string; result: string }>();
    if (rows.results.length) {
      const index = await obj.json<CatalogIndex>();
      index.percentages ??= {};
      for (const { image, result } of rows.results) {
        if (index.percentages[image]) continue;
        const { ids, percentages } = JSON.parse(result) as Result;
        index.matches[image] = ids;
        index.percentages[image] = percentages;
      }
      return Response.json(index);
    }
  }
  return new Response(obj.body as unknown as ReadableStream, {
    headers: {
      'Content-Type':
        part === 'previews'
          ? 'image/webp'
          : part === 'index'
            ? 'application/json'
            : 'application/octet-stream',
    },
  });
}
