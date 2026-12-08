// The colour wheel: hue around the ring, saturation out from the centre, and a
// brightness slider.

import { hexToHsv, hsvToHex, safeColour } from './colour.js';

const SIZE = 150; // CSS px

export class ColourWheel {
  constructor(onPick) {
    this.onPick = onPick;
    this.hsv = { h: 190, s: 0.7, v: 1 };
    this.el = document.createElement('div');
    this.el.className = 'wheel-pop';
    this.el.innerHTML = `
      <div class="wheel-disc"><canvas></canvas><i class="wheel-knob"></i></div>
      <input class="wheel-bright" type="range" min="0" max="100" aria-label="Brightness">`;
    this.canvas = this.el.querySelector('canvas');
    this.knob = this.el.querySelector('.wheel-knob');
    this.slider = this.el.querySelector('.wheel-bright');
    this.drawn = null;

    const disc = this.el.querySelector('.wheel-disc');
    const pick = (e) => {
      const r = disc.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2;
      const y = e.clientY - r.top - r.height / 2;
      this.hsv.h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
      this.hsv.s = Math.min(1, Math.hypot(x, y) / (r.width / 2));
      this.commit();
    };
    disc.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      disc.setPointerCapture(e.pointerId);
      pick(e);
      const move = (ev) => pick(ev);
      const up = () => {
        disc.removeEventListener('pointermove', move);
        disc.removeEventListener('pointerup', up);
        disc.removeEventListener('pointercancel', up);
      };
      disc.addEventListener('pointermove', move);
      disc.addEventListener('pointerup', up);
      disc.addEventListener('pointercancel', up);
    });
    this.slider.addEventListener('input', () => {
      this.hsv.v = Number(this.slider.value) / 100;
      this.commit();
    });
  }

  /** Show a colour without picking it. */
  set(hex) {
    const hsv = hexToHsv(hex);
    // Greys have no hue: keep the last one so the knob doesn't jump around the ring.
    this.hsv = { h: hsv.s > 0.02 ? hsv.h : this.hsv.h, s: hsv.s, v: hsv.v };
    this.sync();
  }

  get colour() {
    return safeColour(hsvToHex(this.hsv.h, this.hsv.s, this.hsv.v));
  }

  commit() {
    this.sync();
    this.onPick(this.colour);
  }

  sync() {
    const { h, s, v } = this.hsv;
    this.slider.value = String(Math.round(v * 100));
    this.slider.style.setProperty('--full', safeColour(hsvToHex(h, s, 1)));
    const a = (h * Math.PI) / 180;
    this.knob.style.left = `${50 + Math.cos(a) * s * 50}%`;
    this.knob.style.top = `${50 + Math.sin(a) * s * 50}%`;
    this.knob.style.background = this.colour;
    this.draw();
  }

  /** Paint the disc at the current brightness. */
  draw() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const n = Math.round(SIZE * dpr);
    const key = `${n}:${this.hsv.v.toFixed(2)}`;
    if (this.drawn === key) return;
    this.drawn = key;
    const c = this.canvas;
    c.width = c.height = n;
    const g = c.getContext('2d');
    const img = g.createImageData(n, n);
    const d = img.data;
    const R = n / 2;
    const v = this.hsv.v;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dx = x + 0.5 - R;
        const dy = y + 0.5 - R;
        const dist = Math.hypot(dx, dy);
        if (dist > R + 1) continue;
        const h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const s = Math.min(1, dist / R);
        const f = (k0) => {
          const k = (k0 + h / 60) % 6;
          return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
        };
        const i = (y * n + x) * 4;
        d[i] = f(5) * 255;
        d[i + 1] = f(3) * 255;
        d[i + 2] = f(1) * 255;
        d[i + 3] = 255 * Math.max(0, Math.min(1, R + 0.5 - dist)); // soft edge
      }
    }
    g.putImageData(img, 0, 0);
  }
}
