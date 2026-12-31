import type { Env } from './index';
import { closeness, splitFeatures, stride } from '../src/compare/visual';
import { spectrum } from '../src/compare/gallery';

type Result = { ids: number[]; percentages: number[] };
type CatalogIndex = {
  matches: Record<string, number[]>;
  percentages?: Record<string, number[]>;
};

// Cache only the first full-model result for each immutable image.
async function saveSort(env: Env, key: string, field: 'color' | 'closeness', value: number) {
  await env.DB.prepare(
    `INSERT INTO gallery_sort_v1(image,${field}) VALUES (?,?)
     ON CONFLICT(image) DO UPDATE SET ${field}=excluded.${field} WHERE ${field} IS NULL`,
  )
    .bind(key, value)
    .run();
}

// A peer ranking depends on every current image, unlike the per-image sorts.
// Fall back to vectors if any image has changed since the last full analysis.
export async function galleryFeatures(req: Request, env: Env) {
  if (req.method === 'GET') {
    if (new URL(req.url).searchParams.has('ranked')) {
      const ranked = await env.DB.prepare(
        `SELECT id,image,result FROM gallery_peers_v1
         WHERE (SELECT COUNT(*) FROM mons)=(SELECT COUNT(*) FROM gallery_peers_v1)
           AND NOT EXISTS (
             SELECT id,COALESCE(NULLIF(edit,''),source) FROM mons
             EXCEPT SELECT id,image FROM gallery_peers_v1
           )`,
      ).raw<[number, string, string]>();
      if (ranked.length) return Response.json({ ranked });
    }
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
  if (!result) return new Response(null, { status: 404 });
  const bytes = Int8Array.from(atob(result), (c) => c.charCodeAt(0));
  await saveSort(env, key, 'color', spectrum(splitFeatures(bytes)[4]));
  return Response.json(result);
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
  if (!cached) return new Response(null, { status: 404 });
  const data: Result = JSON.parse(cached.result);
  await saveSort(env, key, 'closeness', closeness(data.percentages));
  return Response.json(data);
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
