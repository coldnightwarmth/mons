import type { Env } from './index';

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
