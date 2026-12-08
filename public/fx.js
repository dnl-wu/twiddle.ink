// The show's edge, borrowed from horror manhwa: blood splatter, speed lines and
// white rules. Kept for the moments that matter (introductions, time's up, a
// word lost), never on the board while someone is drawing.

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f1 = (n) => n.toFixed(1);

/** A blood splatter as an SVG string: a ragged body, thrown drops and a few streaks. Same seed, same splat. */
export function splatter(seed = 1, cls = '') {
  const R = rng(seed * 7919 + 13);
  const C = 100;
  // The body: a ragged ring of points, some flung out into spikes.
  const N = 34;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + (R() - 0.5) * 0.12;
    let r = 22 + R() * 9;
    if (R() < 0.32) r += 10 + R() * 30;
    pts.push([C + Math.cos(a) * r, C + Math.sin(a) * r]);
  }
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  let d = `M${mid(pts[N - 1], pts[0]).map(f1).join(' ')}`;
  for (let i = 0; i < N; i++) {
    const m = mid(pts[i], pts[(i + 1) % N]);
    d += `Q${f1(pts[i][0])} ${f1(pts[i][1])} ${f1(m[0])} ${f1(m[1])}`;
  }
  let drops = '';
  for (let k = 0; k < 22; k++) {
    const a = R() * Math.PI * 2;
    const dist = 42 + R() * 54;
    const r = Math.max(0.8, (1 - (dist - 42) / 60) * (1.2 + R() * 5));
    drops += `<circle cx="${f1(C + Math.cos(a) * dist)}" cy="${f1(C + Math.sin(a) * dist)}" r="${f1(r)}"/>`;
  }
  for (let k = 0; k < 4; k++) {
    const a = R() * 360;
    const dist = 40 + R() * 22;
    const len = 10 + R() * 18;
    drops += `<ellipse cx="${f1(dist + len / 2)}" cy="0" rx="${f1(len / 2)}" ry="${f1(1 + R() * 1.6)}" transform="translate(${C} ${C}) rotate(${f1(a)})"/>`;
  }
  const id = `sp${seed}`;
  return `<svg class="splat ${cls}" viewBox="0 0 200 200" aria-hidden="true">
    <defs>
      <radialGradient id="${id}g"><stop offset="0" stop-color="#c8161f"/><stop offset="0.55" stop-color="#a5111a"/><stop offset="1" stop-color="#6e070d"/></radialGradient>
      <filter id="${id}f" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="2" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="7"/></filter>
    </defs>
    <g filter="url(#${id}f)" fill="url(#${id}g)"><path d="${d}"/>${drops}</g>
  </svg>`;
}

/** Manga focus lines rushing in to the centre. */
export function speedLines(cls = '') {
  return `<div class="speed ${cls}" aria-hidden="true"></div>`;
}

/** A line of the show's voice: plain words, with the threat in red. Pass `*words*` to mark it. */
export function edgeLine(text) {
  return text.replace(/\*([^*]+)\*/g, '<em>$1</em>');
}


/** Blood running off a ledge: a thin wet band with drips of different lengths. viewBox 400 × 60. Same seed, same drips. */
export function drips(seed = 1, cls = '') {
  const R = rng(seed * 6151 + 3);
  let d = 'M0 0H400V3';
  let x = 400;
  // Walk right to left along the bottom edge, dropping a drip every so often.
  while (x > 14) {
    const gap = 18 + R() * 46;
    x -= gap;
    if (x < 12) break;
    const w = 2.5 + R() * 4.5;
    const L = 8 + R() ** 2 * 46;
    d += `L${f1(x + w + 3)} 3C${f1(x + w)} 4 ${f1(x + w)} ${f1(L * 0.55)} ${f1(x + w * 0.85)} ${f1(L - w)}`;
    d += `A${f1(w)} ${f1(w)} 0 1 1 ${f1(x - w * 0.85)} ${f1(L - w)}C${f1(x - w)} ${f1(L * 0.55)} ${f1(x - w)} 4 ${f1(x - w - 3)} 3`;
  }
  d += 'L0 3Z';
  return `<svg class="drips ${cls}" viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="dr${seed}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6e070d"/><stop offset="0.5" stop-color="#a5111a"/><stop offset="1" stop-color="#c8161f"/></linearGradient></defs>
    <path d="${d}" fill="url(#dr${seed})"/>
  </svg>`;
}

// A dot-matrix sign: a 5×7 pixel font where every pixel is a 2×2 block of round
// lights, with a black outline around the letters, like a game-show LED board.
const GLYPHS = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  N: ['#...#', '##..#', '#.#.#', '#.#.#', '#..##', '#...#', '#...#'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  '@': ['.###.', '#...#', '#.###', '#.#.#', '#.###', '#....', '.###.'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '!': ['#', '#', '#', '#', '#', '.', '#'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
  ' ': ['..', '..', '..', '..', '..', '..', '..'],
};
/**
 * Text as an LED sign. `|` switches to red and back ("TWIDDLE|.INK"). One
 * letter, `flick`, stutters now and then. Plain shapes, no SVG filters, so a
 * flickering letter is cheap to redraw: a black backing of fat dots makes the
 * outline, dim dots are the dead bulbs, and the lights sit on top.
 */
export function ledText(text, { cls = '', flick = -1, label = '' } = {}) {
  const P = 10; // one light every 10 units; a font pixel is 2×2 lights
  let x = 0;
  let red = false;
  let i = 0;
  let back = '';
  let dead = '';
  let lit = '';
  for (const ch of text.toUpperCase()) {
    if (ch === '|') {
      red = !red;
      continue;
    }
    const g = GLYPHS[ch] || GLYPHS[' '];
    let dots = '';
    g.forEach((row, r) =>
      [...row].forEach((c, k) => {
        if (c !== '#') return;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const cx = x + (k * 2 + dx) * P + P / 2;
          const cy = (r * 2 + dy) * P + P / 2;
          back += `<circle cx="${cx}" cy="${cy}" r="10"/>`;
          dead += `<circle cx="${cx}" cy="${cy}" r="3.9"/>`;
          dots += `<circle cx="${cx}" cy="${cy}" r="3.9"/>`;
        }
      }),
    );
    lit += `<g class="led-ch${red ? ' red' : ''}${i === flick ? ' flick' : ''}" style="--i:${i}">${dots}</g>`;
    x += (g[0].length + 1) * 2 * P;
    i++;
  }
  const w = x - 2 * P;
  return `<svg class="led ${cls}" viewBox="-12 -12 ${w + 24} ${140 + 24}" role="img" aria-label="${label || text.replace(/\|/g, '')}">
    <g class="led-back">${back}</g><g class="led-dead">${dead}</g>${lit}
  </svg>`;
}
