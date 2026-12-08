// twiddle.ink on Cloudflare: Workers serve the page, and each room is its own
// Durable Object running the same referee (game.js) as the Node server.
//   npx wrangler dev      → http://localhost:8787
//   npx wrangler deploy   → https://twiddle-ink.<you>.workers.dev
//
// The socket URL names the room: /ws?code=ABCD joins, /ws alone creates one.
// Rooms live in memory. A room closes itself when everyone has gone, or after
// 30 minutes with no messages, so an idle tab can't keep it billed for hours.

import { Room } from './game.js';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no accidental words
const IDLE_MS = 30 * 60000;
const SWEEP_MS = 15000;
const MAX_MESSAGE = 32 * 1024;

function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(b, (x) => LETTERS[x % LETTERS.length]).join('');
}

const room = (env, code) => env.ROOMS.get(env.ROOMS.idFromName(code));

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      const code = (url.searchParams.get('code') || '').toUpperCase();
      if (/^[A-Z]{4}$/.test(code)) return room(env, code).fetch(`https://room/?code=${code}`, req);
      // A new room: pick a code nobody is using.
      for (let i = 0; i < 8; i++) {
        const c = newCode();
        const res = await room(env, c).fetch(`https://room/?code=${c}&create=1`, req);
        if (res.status !== 409) return res;
      }
      return new Response('No free room codes. Try again.', { status: 503 });
    }
    if (url.pathname === '/healthz') return Response.json({ ok: true });
    // Room links are the page itself.
    if (/^\/r\/[A-Za-z]{4}\/?$/.test(url.pathname)) return env.ASSETS.fetch(new Request(new URL('/', url), req));
    return env.ASSETS.fetch(req);
  },
};

/** One room: its players' sockets and the referee. */
export class RoomObject {
  constructor(state, env) {
    this.env = env;
    this.room = null;
    this.sockets = new Map(); // pid → WebSocket
    this.lastMessage = Date.now();
    this.sweeper = null;
  }

  async fetch(req) {
    const url = new URL(req.url);
    const code = url.searchParams.get('code');
    if (url.searchParams.get('create') === '1') {
      if (this.room) return new Response('Taken', { status: 409 });
      const scale = Number(this.env.SABOTAGE_TIME_SCALE) || 1;
      this.room = new Room(code, { send: (pid, m) => this.send(pid, m), timeScale: scale });
      this.lastMessage = Date.now();
      this.sweeper = setInterval(() => this.sweep(), SWEEP_MS);
    }
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    this.attach(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  send(pid, msg) {
    const ws = this.sockets.get(pid);
    if (!ws || ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(msg));
    } catch {}
  }

  attach(ws) {
    let pid = null;
    let joined = false;
    ws.addEventListener('message', (e) => {
      if (typeof e.data !== 'string' || e.data.length > MAX_MESSAGE) return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.t === 'ping') return; // the client's heartbeat keeps the socket open; it isn't activity
      this.lastMessage = Date.now();
      if (!joined) {
        if (m.t !== 'hello' || typeof m.pid !== 'string' || m.pid.length < 8 || m.pid.length > 64) return;
        if (!this.room) {
          ws.send(JSON.stringify({ t: 'error', code: 'no-room' }));
          return ws.close(1000, 'no room');
        }
        const prev = this.sockets.get(m.pid);
        this.sockets.set(m.pid, ws);
        const res = this.room.join(m.pid, m.name, m.look);
        if (res.error) {
          if (prev) this.sockets.set(m.pid, prev);
          else this.sockets.delete(m.pid);
          return ws.send(JSON.stringify({ t: 'error', code: res.error }));
        }
        if (prev && prev !== ws) {
          try {
            prev.close(4000, 'replaced');
          } catch {}
        }
        joined = true;
        pid = m.pid;
        return;
      }
      this.room?.handle(pid, m);
    });
    const gone = () => {
      if (joined && this.sockets.get(pid) === ws) {
        this.sockets.delete(pid);
        this.room?.disconnect(pid);
      }
    };
    ws.addEventListener('close', gone);
    ws.addEventListener('error', gone);
  }

  sweep() {
    if (!this.room) return;
    const idle = Date.now() - this.lastMessage > IDLE_MS;
    if (!this.room.sweep() && !idle) return;
    this.room.close();
    this.room = null;
    clearInterval(this.sweeper);
    this.sweeper = null;
    for (const ws of this.sockets.values()) {
      try {
        ws.close(1000, 'room closed');
      } catch {}
    }
    this.sockets.clear();
  }
}
