import { DurableObject } from 'cloudflare:workers';
import { GET, POST } from './gallery';
import { image } from './image';
import { cacheComparison, compare, galleryFeatures } from './compare';

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  LIVE: DurableObjectNamespace<Live>;
  INVITE: string;
  LOCAL?: string;
}

// WebSockets carry invalidations only. The client always resyncs from D1
// when opening or resuming a socket, even if it missed notifications.
export class Live extends DurableObject<Env> {
  fetch() {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, {
      status: 101,
      webSocket: pair[0],
      headers: { 'Sec-WebSocket-Protocol': 'mons' },
    });
  }
  broadcast() {
    for (const client of this.ctx.getWebSockets())
      try {
        client.send('changed');
      } catch {
        client.close();
      }
  }
  webSocketClose(ws: WebSocket, code: number) {
    ws.close(code);
  }
  webSocketError(ws: WebSocket) {
    ws.close(1011);
  }
}
export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const origin = req.headers.get('Origin') || '';
    if (
      origin &&
      origin !== 'https://coldnightwarmth.github.io' &&
      !(env.LOCAL === 'true' && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin))
    )
      return new Response(null, { status: 403 });
    const headers = {
      'Access-Control-Allow-Origin': origin || 'https://coldnightwarmth.github.io',
      Vary: 'Origin',
      'Access-Control-Allow-Headers': 'authorization,content-type,x-mon-gallery',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '7200',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private,no-store',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const path = new URL(req.url).pathname;
    const socket = path === '/live' && req.headers.get('Upgrade')?.toLowerCase() === 'websocket';
    const auth = socket
      ? req.headers
          .get('sec-websocket-protocol')
          ?.split(',')
          .map((x) => x.trim())[1]
      : req.headers.get('authorization')?.replace(/^Bearer /, '');
    if (!env.INVITE || auth !== env.INVITE)
      return new Response('Invite required', { status: 401, headers });
    const room = env.LIVE.get(env.LIVE.idFromName('gen3'));
    try {
      if (socket)
        return room.fetch('https://room/', {
          headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': 'mons' },
        });
      let res: Response;
      if (req.method === 'GET' && path === '/image') res = await image(req);
      else if (path === '/compare/v1/gen3' && (req.method === 'GET' || req.method === 'POST'))
        res = await galleryFeatures(req, env);
      else if (path === '/compare/v1/scores' && req.method === 'POST') res = await cacheComparison(req, env);
      else if (path.startsWith('/compare/v1/') && req.method === 'GET') res = await compare(req, env);
      else if (path === '/gallery' && req.method === 'GET') res = await GET(req);
      else if (path === '/gallery' && req.method === 'POST') {
        res = await POST(req);
        if (res.ok) ctx.waitUntil(room.broadcast());
      } else return new Response(null, { status: 404, headers });
      for (const [k, v] of Object.entries(headers)) if (!res.headers.has(k)) res.headers.set(k, v);
      return res;
    } catch (err) {
      console.error(err instanceof Error ? err.message : 'Request failed');
      return Response.json(
        { error: 'Could not process that change. Please try again.' },
        { status: 500, headers },
      );
    }
  },
};
