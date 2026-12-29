import { env } from 'cloudflare:workers';
export const dynamic = 'force-dynamic';

export async function image(req: Request) {
  const key = new URL(req.url).searchParams.get('key') || '';
  if (!/^(original-[0-9]+|[0-9a-f-]{36})(\.thumb)?$/.test(key))
    return new Response(null, { status: 400 });
  const obj = await env.BUCKET.get(key);
  if (!obj) return new Response(null, { status: 404 });
  return new Response(obj.body as unknown as ReadableStream, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'image/png',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private,no-store',
      ETag: obj.httpEtag,
    },
  });
}
