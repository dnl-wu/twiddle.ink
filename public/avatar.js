// The show's marks: player faces (vector), and in pixels as the signature,
// Plue's television and the "!" alert.

export const COLORS = ['#ffd1d8', '#ff453a', '#64d2ff', '#ff9f0a', '#bf5af2', '#30d158', '#ffd60a', '#5e9eff'];

function svg(grid, palette, size, cls = '') {
  const h = grid.length;
  const w = grid[0].length;
  let rects = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = palette[grid[y][x]];
      if (c) rects += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${c}"/>`;
    }
  }
  return `<svg class="${cls}" width="${size}" height="${Math.round((size * h) / w)}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

// Player faces: a simple vector face on a coloured tile. look = colour +
// 8 × eyes + 64 × mouth (0–511). A few options are a little wrong, on purpose.

export const EYES = ['Dots', 'Big', 'Happy', 'Sleepy', 'Wink', 'Angry', 'Flirty', 'Gone'];
export const MOUTHS = ['Smile', 'Grin', 'Flat', 'Oh', 'Smirk', 'Frown', 'Kiss', 'Stitched'];
export const LOOKS = COLORS.length * EYES.length * MOUTHS.length;

export function decodeLook(look = 0) {
  const n = ((Math.trunc(look) % LOOKS) + LOOKS) % LOOKS;
  return { color: n % 8, eyes: Math.floor(n / 8) % 8, mouth: Math.floor(n / 64) % 8 };
}

export function encodeLook({ color, eyes, mouth }) {
  return color + 8 * eyes + 64 * mouth;
}

const INKY = '#1d1d1f';
const line = (d) => `<path d="${d}" fill="none" stroke="${INKY}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INKY}"/>`;

const EYE_SVG = [
  () => dot(14, 17, 2.4) + dot(26, 17, 2.4),
  () => dot(14, 17, 3.7) + dot(26, 17, 3.7) + '<circle cx="15.2" cy="15.8" r="1.2" fill="#fff"/><circle cx="27.2" cy="15.8" r="1.2" fill="#fff"/>',
  () => line('M10.5 18.5q3.5-4.5 7 0') + line('M22.5 18.5q3.5-4.5 7 0'),
  () => line('M10.5 16.5q3.5 3.5 7 0') + line('M22.5 16.5q3.5 3.5 7 0'),
  () => dot(14, 17, 2.4) + line('M22.5 18q3.5-4 7 0'),
  // Angry: brows slammed down toward the nose.
  () => dot(14, 18.5, 2.3) + dot(26, 18.5, 2.3) + line('M10 12.5l7 3M30 12.5l-7 3'),
  // Flirty: heart eyes and a blush.
  () =>
    `<ellipse cx="9.5" cy="23.5" rx="2.8" ry="1.7" fill="#ff6b81" opacity=".5"/><ellipse cx="30.5" cy="23.5" rx="2.8" ry="1.7" fill="#ff6b81" opacity=".5"/>` +
    `<path d="M14 21.2s-4.4-2.7-4.4-5.6a2.3 2.3 0 0 1 4.4-1.1 2.3 2.3 0 0 1 4.4 1.1c0 2.9-4.4 5.6-4.4 5.6zM26 21.2s-4.4-2.7-4.4-5.6a2.3 2.3 0 0 1 4.4-1.1 2.3 2.3 0 0 1 4.4 1.1c0 2.9-4.4 5.6-4.4 5.6z" fill="#ff2d55" stroke="${INKY}" stroke-width="1.2" stroke-linejoin="round"/>`,
  () => line('M11.5 14.5l5 5M16.5 14.5l-5 5') + line('M23.5 14.5l5 5M28.5 14.5l-5 5'),
];

const MOUTH_SVG = [
  () => line('M14 25.5q6 5.5 12 0'),
  () => `<path d="M13 24.5h14q0 7.5-7 7.5t-7-7.5z" fill="${INKY}"/><path d="M16.5 29.6q3.5-2.2 7 0" fill="none" stroke="#ff6b81" stroke-width="2" stroke-linecap="round"/>`,
  () => line('M15 27.5h10'),
  () => `<ellipse cx="20" cy="27.5" rx="2.8" ry="3.4" fill="${INKY}"/>`,
  () => line('M15 27.5q6 3 10.5-2.5'),
  () => line('M14.5 29.5q5.5-5 11 0'),
  // Kiss: a puckered "3" and a small heart.
  () => line('M19 24.5q3.2 1.2 0 2.6q3.2 1.2 0 2.6') + `<path d="M27.6 23.8c.7-1.4 2.9-1 2.6.7-.2 1.2-2.6 2.6-2.6 2.6s-2.4-1.4-2.6-2.6c-.3-1.7 1.9-2.1 2.6-.7z" fill="#ff375f"/>`,
  () => line('M13 27.5h14') + line('M16 25.5v4M20 25.5v4M24 25.5v4'),
];

function faceSVG(look, px) {
  const f = decodeLook(look);
  return `<svg width="${px}" height="${px}" viewBox="0 0 40 40" aria-hidden="true">${EYE_SVG[f.eyes]()}${MOUTH_SVG[f.mouth]()}</svg>`;
}

/** A player's face on a rounded tile in their colour. */
export function avatar(look = 0, size = 44) {
  const color = COLORS[decodeLook(look).color];
  return `<span class="mask" style="--c:${color};--s:${size}px">${faceSVG(look, size)}</span>`;
}

// Plue's television, left on a dead channel, its red light on.
const TV = [
  '..w........w..',
  '...w......w...',
  '....w....w....',
  '.....w..w.....',
  'wwwwwwwwwwwwww',
  'wkkkkkkkkkkkkw',
  'wkssnssnsskgkw',
  'wksnssssnskkkw',
  'wkssssnssskgkw',
  'wksnsssssnkkkw',
  'wkssnssnsskrkw',
  'wkkkkkkkkkkkkw',
  'wwwwwwwwwwwwww',
  '..ww......ww..',
];

export function sigil(size = 48) {
  return svg(TV, { w: '#ececf0', k: '#08080a', s: '#2a1a1e', n: '#8a7a80', g: '#8a8a8e', r: '#ff453a' }, size, 'sigil');
}

/** The app icon: Plue's television on a dark rounded tile. */
export function appIcon(size = 64) {
  return `<span class="app-icon" style="--s:${size}px">${sigil(Math.round(size * 0.62))}</span>`;
}

const BANG = ['..ww..', '..ww..', '..ww..', '..ww..', '......', '..ww..'];

/** The "!" alert, in pixels. */
export function bang(size = 20) {
  return svg(BANG, { w: '#ffffff' }, size, 'bang');
}

// twiddle.ink's mark: a T with legs, staring with two hypnotic spiral eyes.
// Black on a paper tile, so it reads on the dark interface.
const T_BODY =
  'M118 76C200 68 320 66 392 72c8 1 12 8 11 18l-2 76c-1 10-7 14-17 14-24 1-48 2-64 3l-2 129-5 98' +
  'c17 5 49 10 49 22 0 13-32 14-62 13-12 0-17-7-17-20V318h-43v92c0 28-8 36-25 36-30 1-63 0-63-14 0-14 38-18 58-24V186' +
  'c-25-3-60-4-82-6-12-1-18-8-18-18l-2-70c0-10 3-15 10-16z';

/** An Archimedean spiral from the centre out to radius r, as a path. */
function spiral(cx, cy, r, turns = 2.6, flip = false) {
  const pts = [];
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    const a = (flip ? -1 : 1) * t * turns * Math.PI * 2;
    pts.push(`${(cx + Math.cos(a) * r * t).toFixed(1)} ${(cy + Math.sin(a) * r * t).toFixed(1)}`);
  }
  return `M${pts.join('L')}`;
}

const EYE = (cx) =>
  `<circle cx="${cx}" cy="125" r="46" fill="#fff"/><path d="${spiral(cx, 125, 38, 3)}" fill="none" stroke="#0b0b0d" stroke-width="6.5" stroke-linecap="round"/>`;

// The app icon (favicon): the figure on a paper tile, so it reads in dark tab bars too.
export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="115" fill="#efece6"/><g transform="translate(256 262) scale(0.84) translate(-256 -256)"><path d="${T_BODY}" fill="#0b0b0d"/>${EYE(207)}${EYE(305)}</g></svg>`;
// The mark itself: just the black figure, no background. It lives on the white menu bar.
const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path d="${T_BODY}" fill="#0b0b0d"/>${EYE(207)}${EYE(305)}</svg>`;

/** The twiddle.ink mark: the black figure, no background. */
export function logo(size = 32) {
  return `<span class="logo" style="--s:${size}px" aria-hidden="true">${MARK_SVG}</span>`;
}

/** The wordmark: twiddle in full weight, .ink quieter. */
export function wordmark() {
  return `<span class="wordmark">twiddle<span>.ink</span></span>`;
}
