// One room of Sabotage: four players, two pairs, the server's view of the game.
// The server is the referee: it owns the timers, the word, the ink meter and
// who is allowed to see what. Clients only draw what they are sent.

import { WORDS } from './words.js';
import { matches } from './match.js';
import { safeColour } from './public/colour.js';

export const TIMES = { pick: 12, draw: 45, sabotage: 41, guess: 25, reveal: 12 }; // seconds
// Ink, in board widths of line. The artist has enough for one clear drawing,
// not three; the saboteur's ink is about 40% of that.
export const ART_INK = 10;
export const SAB_INK = 6;
export const INK = { artist: ART_INK, saboteur: SAB_INK };
const SPENT = { artist: 'artInk', saboteur: 'sabInk' };
// Pens shared by both drawers (see public/board.js): any colour but a bright
// red (public/colour.js), 3 widths. Ink per unit of length by width; the
// artist's eraser is free.
export const COST = [1, 1.6, 2.6];
export const LOOKS = 512; // avatar faces: 8 colours × 8 eyes × 8 mouths
const strokeInk = (s) => (s.e ? 0 : inkLength(s.pts) * COST[s.w]);
export const WIN_POINTS = 3; // a correct guess wins the set for the defending pair
export const SETS = 4; // everyone plays every role once
export const MAX_SETS = 8; // tie-breaks come in pairs, up to this many sets
export const REACTIONS = ['😂', '😱', '🔥', '👏', '💀', '🤔'];
const MAX_POINTS = 12000; // per set, any one player: a cap against floods
const GRACE_MS = 400; // late ink from a slow phone is still accepted

// Per set: which pair defends, and which seat (0/1, in join order) plays each role.
// Over four sets every player is artist, guesser, setter and saboteur once.
const ROTATION = [
  { def: 'A', artist: 0, guesser: 1, setter: 0, saboteur: 1 },
  { def: 'B', artist: 0, guesser: 1, setter: 0, saboteur: 1 },
  { def: 'A', artist: 1, guesser: 0, setter: 1, saboteur: 0 },
  { def: 'B', artist: 1, guesser: 0, setter: 1, saboteur: 0 },
];

const other = (team) => (team === 'A' ? 'B' : 'A');

export function inkLength(pts, from = null) {
  let len = 0;
  let px = from?.[0];
  let py = from?.[1];
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const x = pts[i];
    const y = pts[i + 1];
    if (px !== undefined) len += Math.hypot(x - px, y - py) / 1000;
    px = x;
    py = y;
  }
  return len;
}

export class Room {
  constructor(code, { send, timeScale = 1, rng = Math.random, now = Date.now } = {}) {
    this.code = code;
    this.send = send; // (pid, message) => void
    this.scale = timeScale;
    this.rng = rng;
    this.now = now;
    this.players = []; // { pid, id, name, team, look, connected, seenAt }
    this.hostId = null;
    this.phase = 'lobby';
    this.sets = [];
    this.scores = { A: 0, B: 0 };
    this.removed = []; // every word removed in this room, across games
    this.used = new Set();
    this.timer = null;
    this.deadline = null;
    this.game = 0;
    this.lastReact = new Map();
  }

  // ---------- players ----------

  byPid(pid) {
    return this.players.find((p) => p.pid === pid);
  }

  byId(id) {
    return this.players.find((p) => p.id === id);
  }

  team(t) {
    return this.players.filter((p) => p.team === t);
  }

  get connectedCount() {
    return this.players.filter((p) => p.connected).length;
  }

  join(pid, name, look) {
    let p = this.byPid(pid);
    if (p) {
      p.connected = true;
      p.seenAt = this.now();
      if (name) p.name = cleanName(name);
    } else {
      if (this.players.length >= 4) return { error: 'full' };
      if (this.phase !== 'lobby') return { error: 'started' };
      const t = this.team('A').length <= this.team('B').length ? 'A' : 'B';
      p = {
        pid,
        id: Math.random().toString(36).slice(2, 8),
        name: cleanName(name) || `Player ${this.players.length + 1}`,
        team: t,
        look: Number.isInteger(look) ? ((look % LOOKS) + LOOKS) % LOOKS : Math.floor(this.rng() * LOOKS),
        connected: true,
        seenAt: this.now(),
      };
      this.players.push(p);
    }
    if (!this.hostId || !this.byId(this.hostId)?.connected) this.hostId = p.id;
    this.broadcast();
    return { player: p };
  }

  disconnect(pid) {
    const p = this.byPid(pid);
    if (!p) return;
    p.connected = false;
    p.seenAt = this.now();
    if (this.hostId === p.id) {
      const next = this.players.find((q) => q.connected);
      if (next) this.hostId = next.id;
    }
    this.broadcast();
  }

  /** Drop players who left the lobby a while ago. Returns true if the room is dead. */
  sweep(lobbyMs = 20000, deadMs = 10 * 60000) {
    const t = this.now();
    if (this.phase === 'lobby') {
      const before = this.players.length;
      this.players = this.players.filter((p) => p.connected || t - p.seenAt < lobbyMs);
      if (this.players.length !== before) {
        if (!this.byId(this.hostId)) this.hostId = this.players[0]?.id ?? null;
        this.broadcast();
      }
    }
    return this.players.every((p) => !p.connected && t - p.seenAt > deadMs);
  }

  // ---------- messages from clients ----------

  handle(pid, m) {
    const p = this.byPid(pid);
    if (!p || !m || typeof m.t !== 'string') return;
    const set = this.current;
    switch (m.t) {
      case 'profile':
        if (typeof m.name === 'string' && m.name.trim()) p.name = cleanName(m.name);
        if (Number.isInteger(m.look)) p.look = ((m.look % LOOKS) + LOOKS) % LOOKS;
        this.broadcast();
        break;
      case 'team':
        if ((this.phase === 'lobby' || this.phase === 'end') && (m.team === 'A' || m.team === 'B')) {
          if (p.team !== m.team && this.team(m.team).length < 2) {
            p.team = m.team;
            // keep seat order stable: the mover goes to the back of the list
            this.players = [...this.players.filter((q) => q !== p), p];
            this.broadcast();
          }
        }
        break;
      case 'start':
        if (p.id === this.hostId && (this.phase === 'lobby' || this.phase === 'end')) this.start();
        break;
      case 'lobby':
        if (p.id === this.hostId && this.phase === 'end') {
          this.phase = 'lobby';
          this.broadcast();
        }
        break;
      case 'pick':
        if (this.phase === 'pick' && set.roles.setter === p.id && [0, 1, 2].includes(m.i)) this.choose(m.i);
        break;
      case 'ink':
        this.ink(p, m);
        break;
      case 'undo':
        if (this.phase === 'draw' && set.roles.artist === p.id) this.undo(p);
        break;
      case 'clear':
        if (this.phase === 'draw' && set.roles.artist === p.id) this.clearArt(p);
        break;
      case 'done':
        if (this.phase === 'draw' && set.roles.artist === p.id) this.toSabotage();
        else if (this.phase === 'sabotage' && set.roles.saboteur === p.id) this.toGuess();
        break;
      case 'typing':
        if (this.phase === 'guess' && set.roles.guesser === p.id && typeof m.text === 'string') {
          set.typing = m.text.slice(0, 32);
          for (const q of this.players) if (q !== p) this.send(q.pid, { t: 'typing', text: set.typing });
        }
        break;
      case 'guess':
        if (this.phase === 'guess' && set.roles.guesser === p.id && typeof m.text === 'string' && m.text.trim()) {
          this.reveal(m.text.trim().slice(0, 40));
        }
        break;
      case 'next':
        if (this.phase === 'reveal' && p.id === this.hostId) this.advance();
        break;
      case 'react':
        if (REACTIONS.includes(m.e) && this.now() - (this.lastReact.get(p.id) || 0) > 350) {
          this.lastReact.set(p.id, this.now());
          for (const q of this.players) this.send(q.pid, { t: 'react', id: p.id, e: m.e });
        }
        break;
    }
  }

  // ---------- the game ----------

  get current() {
    return this.sets[this.sets.length - 1];
  }

  get ready() {
    return this.team('A').length === 2 && this.team('B').length === 2 && this.players.every((p) => p.connected);
  }

  start() {
    if (!this.ready) return;
    this.game += 1;
    this.sets = [];
    this.scores = { A: 0, B: 0 };
    this.startSet();
  }

  startSet() {
    const n = this.sets.length;
    const r = ROTATION[n % ROTATION.length];
    const def = this.team(r.def);
    const att = this.team(other(r.def));
    this.sets.push({
      n: n + 1,
      def: r.def,
      att: other(r.def),
      roles: {
        artist: def[r.artist].id,
        guesser: def[r.guesser].id,
        setter: att[r.setter].id,
        saboteur: att[r.saboteur].id,
      },
      options: this.deal(3),
      word: null,
      strokes: [],
      artInk: 0,
      sabInk: 0,
      guess: null,
      correct: null,
      typing: '',
    });
    this.setPhase('pick', TIMES.pick, () => this.choose(Math.floor(this.rng() * 3)));
  }

  deal(k) {
    let pool = WORDS.filter((w) => !this.used.has(w.w));
    if (pool.length < k) {
      this.used.clear();
      pool = WORDS.slice();
    }
    const out = [];
    while (out.length < k) {
      const w = pool.splice(Math.floor(this.rng() * pool.length), 1)[0];
      out.push(w);
    }
    return out;
  }

  choose(i) {
    const set = this.current;
    set.word = set.options[i];
    for (const o of set.options) this.used.add(o.w);
    this.setPhase('draw', TIMES.draw, () => this.toSabotage());
  }

  toSabotage() {
    this.setPhase('sabotage', TIMES.sabotage, () => this.toGuess());
  }

  toGuess() {
    this.setPhase('guess', TIMES.guess, () => this.reveal(null));
  }

  reveal(text) {
    const set = this.current;
    set.guess = text;
    set.correct = text ? matches(text, set.word) : false;
    if (set.correct) this.scores[set.def] += WIN_POINTS;
    else this.removed.push({ word: set.word.w, guess: text, game: this.game, n: set.n });
    this.setPhase('reveal', TIMES.reveal, () => this.advance());
  }

  advance() {
    const n = this.sets.length;
    const tied = this.scores.A === this.scores.B;
    // Regular sets first; then tie-breaks in pairs so both pairs defend equally.
    const more = n < SETS || (tied && n % 2 === 0 && n < MAX_SETS) || n % 2 === 1;
    if (more && n < MAX_SETS) this.startSet();
    else this.end();
  }

  end() {
    clearTimeout(this.timer);
    this.timer = null;
    this.deadline = null;
    this.phase = 'end';
    this.broadcast();
  }

  setPhase(phase, seconds, onTimeout) {
    clearTimeout(this.timer);
    this.phase = phase;
    const ms = seconds * 1000 * this.scale;
    this.deadline = this.now() + ms;
    this.span = ms;
    this.timer = setTimeout(onTimeout, ms + GRACE_MS * this.scale);
    this.broadcast();
  }

  // ---------- ink ----------

  drawerRole() {
    return this.phase === 'draw' ? 'artist' : this.phase === 'sabotage' ? 'saboteur' : null;
  }

  ink(p, m) {
    const set = this.current;
    const role = this.drawerRole();
    if (!role || set.roles[role] !== p.id) return;
    if (this.now() > this.deadline + GRACE_MS) return;
    if (typeof m.sid !== 'string' || m.sid.length > 12 || !Array.isArray(m.pts)) return;
    let pts = m.pts.slice(0, 600).map((v) => Math.max(0, Math.min(1000, Math.round(Number(v) || 0))));
    if (pts.length % 2) pts.pop();
    if (!pts.length) return;

    const key = `${p.id}.${m.sid}`;
    let stroke = set.strokes.find((s) => s.key === key);
    const total = set.strokes.filter((s) => s.by === role).reduce((a, s) => a + s.pts.length, 0);
    if (total + pts.length > MAX_POINTS * 2) return;

    // The pen is fixed when a stroke starts. Only the artist has an eraser.
    const pen = stroke ?? {
      c: safeColour(m.c),
      w: Number.isInteger(m.w) && m.w >= 0 && m.w < COST.length ? m.w : 0,
      e: role === 'artist' && m.e === true,
    };
    const cost = pen.e ? 0 : COST[pen.w];

    if (cost) {
      const last = stroke ? stroke.pts.slice(-2) : null;
      const left = INK[role] - set[SPENT[role]];
      if (left <= 0.0005) return;
      // Cut the new points where the meter runs dry.
      let used = 0;
      let px = last?.[0];
      let py = last?.[1];
      const kept = [];
      for (let i = 0; i < pts.length; i += 2) {
        const seg = px === undefined ? 0 : (Math.hypot(pts[i] - px, pts[i + 1] - py) / 1000) * cost;
        if (used + seg > left) {
          const f = (left - used) / seg;
          kept.push(Math.round(px + (pts[i] - px) * f), Math.round(py + (pts[i + 1] - py) * f));
          used = left;
          break;
        }
        used += seg;
        kept.push(pts[i], pts[i + 1]);
        px = pts[i];
        py = pts[i + 1];
      }
      pts = kept;
      set[SPENT[role]] = Math.min(INK[role], set[SPENT[role]] + used);
    }

    if (!stroke) {
      stroke = { key, by: role, c: pen.c, w: pen.w, e: pen.e, pts: [] };
      set.strokes.push(stroke);
    }
    stroke.pts.push(...pts);

    // Live view: the attackers watch the artist; the artist and the setter watch the saboteur.
    // The guesser never sees ink until the guess.
    const watchers = role === 'artist' ? [set.roles.setter, set.roles.saboteur] : [set.roles.artist, set.roles.setter];
    const msg = { t: 'ink', key, by: role, c: stroke.c, w: stroke.w, e: stroke.e, pts };
    for (const id of watchers) this.send(this.byId(id).pid, msg);
  }

  undo(p) {
    const set = this.current;
    for (let i = set.strokes.length - 1; i >= 0; i--) {
      if (set.strokes[i].by === 'artist') {
        const [s] = set.strokes.splice(i, 1);
        set.artInk = Math.max(0, set.artInk - strokeInk(s)); // undo gives the ink back
        for (const id of [set.roles.setter, set.roles.saboteur, p.id]) this.send(this.byId(id).pid, { t: 'unink', key: s.key });
        return;
      }
    }
  }

  /** Start over: every artist line goes, and all the ink comes back. */
  clearArt(p) {
    const set = this.current;
    const gone = set.strokes.filter((s) => s.by === 'artist');
    if (!gone.length) return;
    set.strokes = set.strokes.filter((s) => s.by !== 'artist');
    set.artInk = 0;
    for (const id of [set.roles.setter, set.roles.saboteur, p.id]) {
      for (const s of gone) this.send(this.byId(id).pid, { t: 'unink', key: s.key });
    }
  }

  // ---------- what each player is allowed to see ----------

  roleOf(set, id) {
    if (!set) return null;
    return Object.keys(set.roles).find((r) => set.roles[r] === id) ?? null;
  }

  viewSet(set, viewer, live) {
    const role = this.roleOf(set, viewer.id);
    const done = !live || this.phase === 'reveal' || this.phase === 'end';
    const knowsWord = done || role !== 'guesser';
    let strokes = [];
    if (done) strokes = set.strokes;
    else if (role === 'guesser') strokes = this.phase === 'guess' ? set.strokes.map(({ key, c, w, e, pts }) => ({ key, c, w, e, pts })) : [];
    else if (role === 'artist') strokes = set.strokes; // own lines, then the sabotage live
    else strokes = set.strokes; // setter and saboteur see everything
    return {
      n: set.n,
      def: set.def,
      att: set.att,
      roles: set.roles,
      role,
      options: live && this.phase === 'pick' && (role === 'setter' || role === 'saboteur') ? set.options.map((o) => o.w) : null,
      word: knowsWord && set.word ? set.word.w : null,
      art: knowsWord && set.word ? set.word.art : null, // "a", "the" or nothing, for the reveal's line
      letters: set.word ? set.word.w.length : null,
      strokes,
      sabInk: set.sabInk,
      guess: done ? set.guess : null,
      typing: this.phase === 'guess' ? set.typing : '',
      correct: done ? set.correct : null,
    };
  }

  snapshot(viewer) {
    const live = this.phase !== 'lobby' && this.phase !== 'end';
    return {
      t: 'state',
      now: this.now(),
      code: this.code,
      phase: this.phase,
      deadline: this.deadline,
      span: this.span,
      times: TIMES,
      inkMax: INK,
      winPoints: WIN_POINTS,
      you: viewer.id,
      host: this.hostId,
      ready: this.ready,
      game: this.game,
      players: this.players.map(({ id, name, team, look, connected }) => ({ id, name, team, look, connected })),
      scores: this.scores,
      setCount: Math.max(SETS, this.sets.length),
      set: live && this.current ? this.viewSet(this.current, viewer, true) : null,
      results: this.sets
        .filter((s) => s.correct !== null)
        .map((s) => ({ n: s.n, def: s.def, word: s.word.w, guess: s.guess, correct: s.correct })),
      history: this.phase === 'end' ? this.sets.map((s) => this.viewSet(s, viewer, false)) : null,
      removed: this.removed.map(({ word, guess }) => ({ word, guess })),
    };
  }

  broadcast() {
    for (const p of this.players) if (p.connected) this.send(p.pid, this.snapshot(p));
  }

  close() {
    clearTimeout(this.timer);
  }
}

function cleanName(s) {
  return String(s ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 14);
}
