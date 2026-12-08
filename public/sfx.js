// Small synthesised sounds. No files to load.

let ctx = null;
let muted = false;
try {
  muted = localStorage.getItem('sab.muted') === '1';
} catch {}

export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  try {
    localStorage.setItem('sab.muted', m ? '1' : '0');
  } catch {}
}

function tone(freq, dur = 0.12, { type = 'square', gain = 0.06, at = 0, slide = 0 } = {}) {
  if (muted) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch {}
}

export const sfx = {
  pop: () => tone(660, 0.08, { type: 'triangle', gain: 0.08, slide: 1.5 }),
  // A clock: a soft tick from ten seconds, a sharper one from five.
  tick: () => tone(1500, 0.03, { type: 'triangle', gain: 0.05 }),
  tickHi: () => {
    tone(2100, 0.035, { type: 'square', gain: 0.035 });
    tone(140, 0.08, { type: 'sine', gain: 0.08 });
  },
  // Ink below 15%: two falling beeps.
  low: () => {
    tone(880, 0.09, { type: 'sine', gain: 0.09 });
    tone(587, 0.14, { type: 'sine', gain: 0.09, at: 0.12 });
  },
  timesUp: () => {
    tone(196, 0.5, { type: 'sawtooth', gain: 0.05 });
    tone(147, 0.55, { type: 'square', gain: 0.035, at: 0.02 });
  },
  // The role reveal: a low hit and a rising swell.
  intro: () => {
    tone(70, 0.7, { type: 'sine', gain: 0.18, slide: 0.6 });
    tone(220, 0.6, { type: 'triangle', gain: 0.04, at: 0.05, slide: 2 });
  },
  go: () => {
    tone(523, 0.1, { type: 'triangle', gain: 0.08 });
    tone(784, 0.16, { type: 'triangle', gain: 0.08, at: 0.1 });
  },
  hold: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, { type: 'triangle', gain: 0.07, at: i * 0.08 })),
  removed: () => {
    tone(220, 0.35, { type: 'sawtooth', gain: 0.05, slide: 0.5 });
    tone(110, 0.5, { type: 'sine', gain: 0.1, at: 0.05, slide: 0.6 });
  },
  empty: () => tone(180, 0.12, { type: 'square', gain: 0.04 }),
};
