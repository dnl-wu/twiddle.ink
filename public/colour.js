// Pen colours, shared by the server and the client. Any colour is allowed, red
// included: the reveal marks sabotage by fading the artist's lines and making
// the sabotage glow, not by colour alone (see board.js).

export const DEFAULT = '#f5f0f1';
const HEX = /^#[0-9a-f]{6}$/;

export function hsvToHex(h, s, v) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

export function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  let h = 0;
  if (d) h = v === r ? ((g - b) / d) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: v ? d / v : 0, v };
}

/** A pen colour: a lowercase hex, or the default for anything else. */
export function safeColour(c) {
  if (typeof c !== 'string' || !HEX.test(c.toLowerCase())) return DEFAULT;
  return c.toLowerCase();
}
