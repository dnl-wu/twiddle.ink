// Is a typed guess the same as the word? Forgiving about case, spaces,
// articles, plurals and a single typo; strict about everything else.

const FILLER = new Set(['a', 'an', 'the', 'my', 'guess', 'is', 'its', 'it', 'i', 'think', 'some']);

export function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
    .join('');
}

function singular(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}

// Edit distance where swapping two neighbouring letters ("shrak") counts as one typo.
function distance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function same(guess, target) {
  if (!guess || !target) return false;
  if (guess === target) return true;
  const g = singular(guess);
  const t = singular(target);
  if (g === t || g === target || guess === t) return true;
  // One typo is forgiven on longer words only: "shrak" is shark, "bat" is not "boat".
  return target.length >= 5 && (distance(guess, target) <= 1 || distance(g, t) <= 1);
}

/** entry: { w, alt[] } from words.js */
export function matches(text, entry) {
  const guess = normalize(text);
  return [entry.w, ...(entry.alt || [])].some((c) => same(guess, normalize(c)));
}
