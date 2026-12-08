// The drawing board. Coordinates are integers 0–1000 on a square board.
// Both drawers share one set of pens: the same colours and sizes, so the
// saboteur's lines can pass for the artist's. Only the artist has an eraser.
// Sabotage lines are only marked when the viewer may know whose is whose: the
// artist's lines fade back and the sabotage glows red, so a red pen can't pass for it.

export const INK = '#f7f3ec';
export const RED = '#ff453a';
export const BOARD = '#2a2a2e'; // charcoal paper
// The pens: fourteen colours chosen to read on the charcoal board, two rows of seven.
// Light to dark, then the rainbow, then skin and earth.
export const PALETTE = [
  '#f7f3ec', // chalk
  '#9a9aa2', // grey
  '#111114', // black
  '#ff453a', // red
  '#ff8c2e', // orange
  '#ffd23f', // yellow
  '#8bd346', // lime
  '#2fb56a', // green
  '#2ec4c4', // teal
  '#5ab8ff', // sky
  '#4361ee', // blue
  '#a66cff', // violet
  '#ff7eb6', // pink
  '#e8b48a', // peach
];
export const WIDTHS = [0.0085, 0.02, 0.042]; // fine, medium, bold: fractions of the board width
export const COST = [1, 1.6, 2.6]; // ink per unit of length, by width; the eraser is free
const ERASER_SCALE = 2.2;
const MIN_STEP = 3; // skip points closer than this (in 1/1000 board)
// A light steadying hand: each new point moves this far toward the pointer, which
// irons out jitter without lag you can feel. The stroke still ends where you lift.
const STEADY = 0.45;

/** Ink a stroke costs: its length times the pen's cost. */
export function strokeInk(s) {
  return s.e ? 0 : strokeLength(s.pts) * (COST[s.w] ?? 1);
}

let layer = null;

export function drawStrokes(ctx, size, strokes, opts = {}) {
  // The eraser cuts through to the board, so draw onto a clear layer first.
  if (!strokes.some((s) => s.e)) return paint(ctx, size, strokes, opts);
  const n = Math.max(1, Math.round(size));
  layer ??= document.createElement('canvas');
  if (layer.width !== n) layer.width = layer.height = n;
  const g = layer.getContext('2d');
  g.clearRect(0, 0, n, n);
  paint(g, n, strokes, opts);
  ctx.drawImage(layer, 0, 0, size, size);
}

function paint(ctx, size, strokes, { tint = false, upTo = Infinity } = {}) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  let budget = upTo;
  for (const s of strokes) {
    if (budget <= 0) break;
    const n = Math.min(s.pts.length / 2, budget);
    budget -= n;
    const w = WIDTHS[s.w] ?? WIDTHS[0];
    ctx.lineWidth = Math.max(1.5, w * size * (s.e ? ERASER_SCALE : 1));
    ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
    const marked = tint && !s.e && s.by === 'saboteur';
    ctx.strokeStyle = ctx.fillStyle = s.e ? '#000' : marked ? RED : s.c || INK;
    ctx.globalAlpha = tint && !s.e && !marked ? 0.42 : 1;
    ctx.shadowColor = RED;
    ctx.shadowBlur = marked ? Math.max(6, ctx.lineWidth * 1.6) : 0;
    const p = s.pts;
    const X = (i) => (p[2 * i] / 1000) * size;
    const Y = (i) => (p[2 * i + 1] / 1000) * size;
    ctx.beginPath();
    if (n === 1) {
      ctx.arc(X(0), Y(0), ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.moveTo(X(0), Y(0));
    for (let i = 1; i < n - 1; i++) {
      ctx.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
    }
    ctx.lineTo(X(n - 1), Y(n - 1));
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
}

export function strokeLength(pts) {
  let len = 0;
  for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]) / 1000;
  return len;
}

export class Board {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'board';
    this.canvas = document.createElement('canvas');
    this.el.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.strokes = []; // { key, by, pts }
    this.tint = false;
    this.pen = null; // { by, myId, tool(), inkLeft(), onInk(sid, pts, tool), onUse(), onStrokeEnd(), onEmpty() }
    this.active = null;
    this.sid = 0;
    this.anim = null;
    new ResizeObserver(() => this.resize()).observe(this.el);
    this.bindPointer();
  }

  resize() {
    const w = this.el.clientWidth;
    if (!w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(w * dpr);
    this.render();
  }

  /** Replace everything with the server's list, keeping a stroke still under the finger. */
  setStrokes(list) {
    if (this.anim) return;
    const mine = this.active ? this.strokes.find((s) => s.key === this.active.key) : null;
    this.strokes = list.map((s) => ({ ...s, pts: s.pts.slice() }));
    if (mine) {
      const there = this.strokes.find((s) => s.key === mine.key);
      if (there) there.pts = mine.pts;
      else this.strokes.push(mine);
    }
    this.render();
  }

  append(key, by, pts, { c = 0, w = 0, e = false } = {}) {
    let s = this.strokes.find((x) => x.key === key);
    if (!s) this.strokes.push((s = { key, by, c, w, e, pts: [] }));
    s.pts.push(...pts);
    this.render();
  }

  remove(key) {
    this.strokes = this.strokes.filter((s) => s.key !== key);
    this.render();
  }

  clear() {
    this.stopAnim();
    this.strokes = [];
    this.active = null;
    this.render();
  }

  setTint(on) {
    if (this.tint !== on) {
      this.tint = on;
      this.render();
    }
  }

  setPen(pen) {
    this.pen = pen;
    this.el.classList.toggle('drawing', !!pen);
    if (!pen && this.active) this.finish();
  }

  render(upTo = Infinity) {
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokes(ctx, canvas.width, this.strokes, { tint: this.tint, upTo });
  }

  /** The reveal: the artist's lines draw in, then the sabotage in red. */
  replay(ms = 3200) {
    this.stopAnim();
    const order = [...this.strokes.filter((s) => s.by !== 'saboteur'), ...this.strokes.filter((s) => s.by === 'saboteur')];
    this.strokes = order;
    const artistPts = order.filter((s) => s.by !== 'saboteur').reduce((a, s) => a + s.pts.length / 2, 0);
    const sabPts = order.filter((s) => s.by === 'saboteur').reduce((a, s) => a + s.pts.length / 2, 0);
    const t0 = performance.now();
    const a = ms * 0.45;
    const pause = ms * 0.15;
    const step = (t) => {
      const e = t - t0;
      let upTo;
      if (e < a) upTo = artistPts * ease(e / a);
      else if (e < a + pause) upTo = artistPts;
      else upTo = artistPts + sabPts * ease(Math.min(1, (e - a - pause) / (ms - a - pause)));
      this.render(Math.ceil(upTo));
      if (e < ms) this.anim = requestAnimationFrame(step);
      else this.anim = null;
    };
    this.anim = requestAnimationFrame(step);
  }

  stopAnim() {
    if (this.anim) cancelAnimationFrame(this.anim);
    this.anim = null;
  }

  // ---------- drawing ----------

  point(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * 1000);
    const y = Math.round(((e.clientY - r.top) / r.height) * 1000);
    return [Math.max(0, Math.min(1000, x)), Math.max(0, Math.min(1000, y))];
  }

  bindPointer() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (!this.pen || this.active || e.button > 0) return;
      const tool = this.pen.tool();
      if (!tool.e && this.pen.inkLeft() <= 0) return this.pen.onEmpty?.();
      e.preventDefault();
      c.setPointerCapture(e.pointerId);
      const sid = `s${++this.sid}`;
      const key = `${this.pen.myId}.${sid}`;
      const stroke = { key, by: this.pen.by, c: tool.c, w: tool.w, e: tool.e, pts: [] };
      this.strokes.push(stroke);
      const cost = tool.e ? 0 : COST[tool.w];
      this.active = { key, sid, stroke, tool, cost, pending: [], pointerId: e.pointerId, used: 0, sm: null, raw: null };
      this.move(this.point(e));
      this.flushTimer = setInterval(() => this.flush(false), 45);
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.active || e.pointerId !== this.active.pointerId) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of evs.length ? evs : [e]) this.move(this.point(ev));
    });
    const up = (e) => {
      if (this.active && e.pointerId === this.active.pointerId) this.finish();
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  /** A pointer position: steadied for the pen, exact for the eraser. */
  move(raw) {
    const a = this.active;
    a.raw = raw;
    if (a.tool.e || !a.sm) a.sm = raw;
    else a.sm = [a.sm[0] + (raw[0] - a.sm[0]) * STEADY, a.sm[1] + (raw[1] - a.sm[1]) * STEADY];
    this.add([Math.round(a.sm[0]), Math.round(a.sm[1])]);
  }

  add([x, y]) {
    const a = this.active;
    const p = a.stroke.pts;
    if (p.length) {
      const d = Math.hypot(x - p[p.length - 2], y - p[p.length - 1]);
      if (d < MIN_STEP) return;
      if (a.cost) {
        const left = this.pen.inkLeft() - a.used;
        if (left <= 0) return this.finish();
        if ((d / 1000) * a.cost > left) {
          const f = (left * 1000) / (d * a.cost);
          x = Math.round(p[p.length - 2] + (x - p[p.length - 2]) * f);
          y = Math.round(p[p.length - 1] + (y - p[p.length - 1]) * f);
        }
        a.used += (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) / 1000) * a.cost;
      }
    }
    p.push(x, y);
    a.pending.push(x, y);
    this.pen?.onUse?.(a.used);
    this.render();
    this.splash(x, y, a.tool);
  }

  /** Little drops of ink flick off the pen (dust off the eraser). Only on this screen. */
  splash(x, y, tool) {
    const now = performance.now();
    if (now - (this.lastSplash || 0) < 40) return;
    this.lastSplash = now;
    for (let i = 0; i < (tool.e ? 1 : 2); i++) {
      const d = document.createElement('i');
      d.className = 'ink-fx';
      const ang = Math.random() * Math.PI * 2;
      const dist = 6 + Math.random() * 16;
      const size = (tool.e ? 3 : 1.5 + tool.w * 1.2) + Math.random() * 2.5;
      d.style.cssText = `left:${x / 10}%;top:${y / 10}%;--dx:${(Math.cos(ang) * dist).toFixed(1)}px;--dy:${(Math.sin(ang) * dist + 5).toFixed(1)}px;--s:${size.toFixed(1)}px;background:${tool.e ? 'rgba(255,255,255,0.35)' : tool.c}`;
      d.addEventListener('animationend', () => d.remove());
      this.el.append(d);
    }
  }

  flush(end) {
    const a = this.active;
    if (!a || !this.pen) return;
    if (a.pending.length || end) {
      if (a.pending.length) this.pen.onInk(a.sid, a.pending, a.tool);
      a.pending = [];
    }
  }

  finish() {
    // Catch up to where the pen lifted, so smoothing never shortens a line.
    const a0 = this.active;
    if (a0?.raw && a0.sm && !a0.tool.e) {
      const [x, y] = a0.raw;
      const p = a0.stroke.pts;
      if (p.length && (p[p.length - 2] !== x || p[p.length - 1] !== y)) {
        a0.raw = null;
        this.add([x, y]);
        if (this.active !== a0) return;
      }
    }
    this.flush(true);
    clearInterval(this.flushTimer);
    const a = this.active;
    this.active = null;
    if (a && this.pen) this.pen.onStrokeEnd?.(a.used);
  }
}

const ease = (t) => 1 - Math.pow(1 - t, 2);
