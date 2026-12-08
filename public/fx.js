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
