// Sabotage server: serves the page and runs rooms over one WebSocket.
//   npm start                 → http://localhost:3000
//   PORT=8080 npm start
//   SABOTAGE_TIME_SCALE=0.2   → every timer five times faster (testing)

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { Room } from './game.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT) || 3000;
const SCALE = Number(process.env.SABOTAGE_TIME_SCALE) || 1;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const rooms = new Map(); // code → Room
const sockets = new Map(); // `${code}:${pid}` → ws. Per room: one browser can be in two rooms at once.

function newCode() {
  const letters = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no accidental words
  for (;;) {
    const code = Array.from(randomBytes(4), (b) => letters[b % letters.length]).join('');
    if (!rooms.has(code)) return code;
  }
}

const sockKey = (code, pid) => `${code}:${pid}`;

function send(code, pid, msg) {
  const ws = sockets.get(sockKey(code, pid));
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

async function serveFile(res, rel) {
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) return notFound(res);
  try {
    const body = await readFile(file);
    const ext = path.extname(file);
    res.writeHead(200, {
      'content-type': TYPES[ext] || 'application/octet-stream',
      'cache-control': ext === '.ttf' ? 'public, max-age=604800' : 'no-cache',
    });
    res.end(body);
  } catch {
    notFound(res);
  }
}

function notFound(res) {
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Not found');
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
  }
  if (url.pathname === '/' || /^\/r\/[A-Za-z]{4}\/?$/.test(url.pathname)) return serveFile(res, 'index.html');
  return serveFile(res, decodeURIComponent(url.pathname));
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });

wss.on('connection', (ws) => {
  let room = null;
  let pid = null;
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));

  ws.on('message', (data) => {
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (!room) {
      if (m.t !== 'hello' || typeof m.pid !== 'string' || m.pid.length < 8 || m.pid.length > 64) return;
      let r;
      if (m.create) {
        const code = newCode();
        r = new Room(code, { send: (p, msg) => send(code, p, msg), timeScale: SCALE });
        rooms.set(r.code, r);
      } else {
        r = rooms.get(String(m.code || '').toUpperCase());
        if (!r) return ws.send(JSON.stringify({ t: 'error', code: 'no-room' }));
      }
      const key = sockKey(r.code, m.pid);
      const prev = sockets.get(key);
      sockets.set(key, ws);
      const res = r.join(m.pid, m.name, m.look);
      if (res.error) {
        if (prev) sockets.set(key, prev);
        else sockets.delete(key);
        return ws.send(JSON.stringify({ t: 'error', code: res.error }));
      }
      if (prev && prev !== ws) prev.close(4000, 'replaced');
      room = r;
      pid = m.pid;
      return;
    }
    room.handle(pid, m);
  });

  ws.on('close', () => {
    if (room && sockets.get(sockKey(room.code, pid)) === ws) {
      sockets.delete(sockKey(room.code, pid));
      room.disconnect(pid);
    }
  });
});

// Keep connections alive through proxies; clear dead rooms.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
  for (const [code, room] of rooms) {
    if (room.sweep()) {
      room.close();
      rooms.delete(code);
    }
  }
}, 15000).unref();

server.listen(PORT, () => console.log(`Sabotage on http://localhost:${PORT}`));
