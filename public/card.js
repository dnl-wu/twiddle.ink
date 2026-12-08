// A shareable image of one board, as a dark macOS window: the drawing with
// the sabotage in red, the word, what the guesser said, and whether it held.

import { drawStrokes, RED, INK, BOARD } from './board.js';

const W = 1080;
const H = 1350;
const SANS = '"Inter", -apple-system, "SF Pro Display", system-ui, sans-serif';
const PIXEL = '"Silkscreen", monospace';

export async function boardCard(set, names) {
  await document.fonts?.ready;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  // Wallpaper: near-black with a red glow from above.
  g.fillStyle = '#0b0b0d';
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, -120, 40, W / 2, -120, 900);
  glow.addColorStop(0, 'rgba(255,55,80,0.28)');
  glow.addColorStop(1, 'rgba(255,55,80,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  // The window.
  const x0 = 70;
  const y0 = 70;
  const ww = W - 140;
  const wh = H - 140;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 80;
  g.shadowOffsetY = 30;
  const body = g.createLinearGradient(0, y0, 0, y0 + wh);
  body.addColorStop(0, '#242428');
  body.addColorStop(0.62, '#181618');
  body.addColorStop(1, '#4a0a16');
  g.fillStyle = body;
  round(g, x0, y0, ww, wh, 28);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  g.lineWidth = 2;
  round(g, x0, y0, ww, wh, 28);
  g.stroke();

  // Traffic lights: only the red one is lit.
  ['#ff5f57', 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0.16)'].forEach((col, i) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x0 + 34 + i * 30, y0 + 38, 10, 0, Math.PI * 2);
    g.fill();
  });
  g.fillStyle = '#a1a1a6';
  g.font = `600 26px ${SANS}`;
  g.textAlign = 'center';
  g.fillText(`twiddle.ink · Set ${set.n}`, W / 2, y0 + 47);

  g.fillStyle = '#a1a1a6';
  g.font = `500 28px ${SANS}`;
  g.fillText(`Drawn by ${names.artist} · sabotaged by ${names.saboteur}`, W / 2, y0 + 120);

  // The board.
  const B = 740;
  const bx = (W - B) / 2;
  const by = y0 + 152;
  g.fillStyle = BOARD;
  round(g, bx, by, B, B, 26);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 2;
  g.stroke();
  g.save();
  g.translate(bx, by);
  round(g, 0, 0, B, B, 26);
  g.clip();
  g.shadowColor = 'rgba(255,80,100,0.5)';
  g.shadowBlur = 7;
  drawStrokes(g, B, set.strokes, { tint: true });
  g.restore();

  // The word as rounded tiles.
  const word = set.word.toUpperCase();
  const size = Math.min(76, Math.floor(820 / Math.max(word.length, 1)) - 8);
  const gap = 8;
  const total = word.length * size + (word.length - 1) * gap;
  let x = (W - total) / 2;
  const y = by + B + 44;
  g.font = `700 ${Math.round(size * 0.5)}px ${SANS}`;
  g.textBaseline = 'middle';
  for (const ch of word) {
    if (ch !== ' ') {
      g.fillStyle = set.correct ? INK : RED;
      round(g, x, y, size, size, size * 0.2);
      g.fill();
      g.fillStyle = set.correct ? '#111' : '#fff';
      g.fillText(ch, x + size / 2, y + size / 2 + 2);
    }
    x += size + gap;
  }
  g.textBaseline = 'alphabetic';

  g.fillStyle = INK;
  g.font = `600 34px ${SANS}`;
  g.fillText(set.guess ? `${names.guesser} said “${set.guess}”.` : `${names.guesser} said nothing.`, W / 2, y + size + 62);

  // The sticker, slapped on the corner.
  g.save();
  g.translate(x0 + 40, y0 + wh - 60);
  g.rotate(-0.12);
  g.font = `700 64px ${PIXEL}`;
  g.textAlign = 'left';
  g.lineJoin = 'round';
  g.lineWidth = 12;
  g.strokeStyle = '#121216';
  const label = set.correct ? 'HELD!' : 'GONE!';
  g.strokeText(label, 0, 0);
  g.fillStyle = '#eef1f8';
  g.fillText(label, 0, 0);
  g.restore();

  g.textAlign = 'center';
  g.font = `500 24px ${SANS}`;
  g.fillStyle = '#6e6e73';
  g.fillText('twiddle.ink · hosted by Plue', W / 2, H - 30);

  return new Promise((resolve) => c.toBlob(resolve, 'image/png'));
}

export async function shareCard(set, names) {
  const blob = await boardCard(set, names);
  const file = new File([blob], `twiddle-${set.word.replace(/\s+/g, '-')}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'twiddle.ink' });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function round(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
