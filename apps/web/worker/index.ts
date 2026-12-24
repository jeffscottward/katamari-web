import { normalizeRoomCode } from '@jeffscottward/katamari-net';
import { WORKER_CATALOG } from './catalog.js';
import { LeaderboardDurableObject } from './leaderboard-do.js';
import { RoomDurableObject } from './room-do.js';

export { RoomDurableObject, LeaderboardDurableObject };

function isAllowedOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true; // non-browser curl/tests or same-origin non-CORS
  try {
    const parsed = new URL(origin);
    if (parsed.origin === url.origin) return true;
    if (parsed.protocol === 'https:' && parsed.hostname === 'katamari.jeffscott.world') return true;
    const isLocalReq = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
    if (isLocalReq && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) return true;
    return false;
  } catch {
    return false;
  }
}

function safeDecode(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: KatamariWorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    // Files of the site are served without this worker; what comes here is not one of them.
    if (url.pathname.startsWith('/assets/')) {
      // While a new version spreads, a file of it can be missing for a moment. `_headers` would let browsers keep that
      // answer for a year, and with it a game without its styles.
      return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store', 'content-type': 'text/plain' } });
    }
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(new URL('/', url));
    }

    if (!isAllowedOrigin(request, url)) {
      return new Response(JSON.stringify({ ok: false, error: 'Origin not allowed.' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      });
    }

    // GET /api/health
    if (request.method === 'GET' && url.pathname === '/api/health') {
      return new Response(
        JSON.stringify({
          ok: true,
          version: '0.8.0',
          catalogHash: WORKER_CATALOG.catalogHash,
          levels: Array.from(WORKER_CATALOG.levels.keys()),
          features: ['edge-do', 'webrtc-p2p', 'leaderboard', 'ghosts'],
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        },
      );
    }

    // WS /api/rooms/:code/ws
    const roomMatch = /^\/api\/rooms\/([^/]+)\/ws$/.exec(url.pathname);
    if (roomMatch) {
      const decoded = safeDecode(roomMatch[1]!);
      const code = decoded ? normalizeRoomCode(decoded) : null;
      if (!code) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid room code (4-10 alphanumeric chars).' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      const id = env.ROOMS.idFromName(code);
      const stub = env.ROOMS.get(id);
      const forwardUrl = new URL(request.url);
      forwardUrl.searchParams.set('roomCode', code);
      forwardUrl.searchParams.set('mode', 'room');
      return stub.fetch(new Request(forwardUrl.toString(), request));
    }

    // WS /api/signal/:code (lightweight WebRTC P2P rendezvous relay)
    const sigMatch = /^\/api\/signal\/([^/]+)$/.exec(url.pathname);
    if (sigMatch) {
      const decoded = safeDecode(sigMatch[1]!);
      const code = decoded ? normalizeRoomCode(decoded) : null;
      if (!code) {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid room code.' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      const id = env.ROOMS.idFromName(code);
      const stub = env.ROOMS.get(id);
      const forwardUrl = new URL(request.url);
      forwardUrl.searchParams.set('roomCode', code);
      forwardUrl.searchParams.set('mode', 'signal');
      return stub.fetch(new Request(forwardUrl.toString(), request));
    }

    // Global Leaderboard & Ghosts (singleton DO so per-IP rate limiting works across all levels)
    if (url.pathname === '/api/scores' || url.pathname.startsWith('/api/ghosts/')) {
      const id = env.LEADERBOARD.idFromName('global');
      const stub = env.LEADERBOARD.get(id);
      return stub.fetch(request);
    }

    return new Response(JSON.stringify({ ok: false, error: 'Unknown API endpoint.' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  },
};
