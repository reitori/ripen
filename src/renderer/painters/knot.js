// The Web theme's artwork: a small knot of dots and lines. A session has one dot for
// every five minutes, joined to the ones around it, and the dot with the most lines
// has the color. One that was given up is joined as far as it got. The rest of it
// stays hollow. Two rare finds have a shape of their own: `"shape": "rose"`, where
// every dot is joined to every other, and `"shape": "orb"`, a spider's web with dew.
import { random } from './stone-math.js';

const TAU = Math.PI * 2;
const shapes = new Map();

/** Dots spread over a round area of size 1, and the lines between those with nothing in between (a Gabriel graph). */
export function knotOf(seed, n) {
  const key = `${seed}|${n}`;
  if (shapes.has(key)) return shapes.get(key);
  const next = random(seed); const dots = [];
  for (let i = 0; i < n; i++) {
    let best = null; let top = -1;
    for (let k = 0; k < 26; k++) {
      const a = next() * TAU; const d = Math.sqrt(next()) * (i ? 0.84 : 0.3); const q = { x: Math.cos(a) * d, y: Math.sin(a) * d };
      const room = dots.length ? Math.min(...dots.map((p) => Math.hypot(p.x - q.x, p.y - q.y))) : 1;
      if (room > top) { top = room; best = q; }
    }
    dots.push({ ...best, lines: 0 });
  }
  // In the middle of the picture, and as wide as it.
  const mid = (k) => (Math.min(...dots.map((d) => d[k])) + Math.max(...dots.map((d) => d[k]))) / 2; const x0 = mid('x'); const y0 = mid('y');
  const wide = 0.84 / Math.max(...dots.map((d) => Math.hypot(d.x - x0, d.y - y0)));
  for (const d of dots) { d.x = (d.x - x0) * wide; d.y = (d.y - y0) * wide; }
  const lines = [];
  dots.forEach((a, i) => { for (let j = 0; j < i; j++) { const b = dots[j]; const x = (a.x + b.x) / 2; const y = (a.y + b.y) / 2; const r = Math.hypot(a.x - b.x, a.y - b.y) / 2; if (dots.every((q) => q === a || q === b || Math.hypot(q.x - x, q.y - y) >= r)) { lines.push([j, i]); a.lines += 1; b.lines += 1; } } });
  const hub = dots.reduce((m, d, i) => (d.lines > dots[m].lines ? i : m), 0);
  if (shapes.size > 800) shapes.clear();
  shapes.set(key, { dots, lines, hub });
  return shapes.get(key);
}

/** How much of the picture shows, on top of what the context was set to. */
const fade = (c) => { const whole = c.globalAlpha; return (a) => { c.globalAlpha = whole * a; }; };
const disc = (c, x, y, r) => { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); };

function rose(c, r, { ink, accent }) {
  const show = fade(c);
  const n = r < 20 ? 7 : 11; const at = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU - TAU / 4; return [Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9]; });
  c.lineWidth = Math.max(0.6, r * 0.017); c.strokeStyle = accent; show(0.75);
  c.beginPath(); at.forEach(([x, y], i) => { for (let j = 0; j < i; j++) { c.moveTo(x, y); c.lineTo(...at[j]); } }); c.stroke();
  show(1); c.fillStyle = ink; c.beginPath(); for (const [x, y] of at) disc(c, x, y, r * (n > 7 ? 0.065 : 0.1)); c.fill();
}

function orb(c, r, { ink, accent }, seed) {
  const show = fade(c);
  const next = random(seed); const n = r < 20 ? 8 : 13; const rings = r < 20 ? 3 : 7;
  const spokes = Array.from({ length: n }, (_, i) => ((i + (next() - 0.5) * 0.35) / n) * TAU); const reach = spokes.map(() => 0.86 + next() * 0.12);
  const at = (i, d) => { const k = i % n; return [Math.cos(spokes[k]) * d * reach[k] * r, Math.sin(spokes[k]) * d * reach[k] * r]; };
  c.strokeStyle = ink; c.lineWidth = Math.max(0.6, r * 0.014); show(0.6); c.beginPath();
  for (let i = 0; i < n; i++) { c.moveTo(0, 0); c.lineTo(...at(i, 1)); }
  const drops = [];
  for (let k = 1; k <= rings; k++) {
    const d = 0.12 + (k / rings) * 0.8; c.moveTo(...at(0, d));
    for (let i = 1; i <= n; i++) { // the threads sag toward the middle
      const [x1, y1] = at(i - 1, d); const [x2, y2] = at(i, d); const mx = ((x1 + x2) / 2) * 0.86; const my = ((y1 + y2) / 2) * 0.86;
      c.quadraticCurveTo(mx, my, x2, y2);
      for (const t of [0.25, 0.5, 0.75]) if (k > 1 && next() < 0.62) drops.push([(1 - t) ** 2 * x1 + 2 * t * (1 - t) * mx + t * t * x2, (1 - t) ** 2 * y1 + 2 * t * (1 - t) * my + t * t * y2, r * (0.012 + next() * 0.026)]);
    }
  }
  c.stroke(); show(1);
  if (r < 20) return;
  c.fillStyle = accent; c.beginPath(); for (const [x, y, s] of drops) disc(c, x, y, s); c.fill();
  c.fillStyle = '#ffffff'; c.beginPath(); for (const [x, y, s] of drops) if (s > r * 0.02) disc(c, x - s * 0.3, y - s * 0.3, s * 0.34); c.fill();
}

export const knot = {
  unique: true,
  everyKind: true,
  faces: () => 1,
  /** `look.color` takes the place of the theme's accent, for a session in the color of its tag. `live` is one that still runs. */
  draw(c, r, style, kind, { seed, progress, minutes, color, live }) {
    const lit = kind === 'done' || live;
    const ink = style.ink || '#e8eaed'; const accent = color || style.accent || ink;
    const show = fade(c); c.save(); c.lineCap = 'round';
    if (style.shape === 'rose') { rose(c, r, { ink, accent }); c.restore(); return; }
    if (style.shape === 'orb') { orb(c, r, { ink, accent }, seed); c.restore(); return; }
    const whole = kind === 'done' ? minutes : minutes / Math.max(0.05, progress);
    const n = Math.min(r < 15 ? 4 : 16, Math.max(3, Math.round(whole / 5)));
    const { dots, lines, hub } = knotOf(seed, n); const made = kind === 'done' ? n : Math.max(1, Math.round(progress * n));
    const size = (d) => r * Math.min(0.24, 0.5 / Math.sqrt(n)) * (0.62 + Math.min(5, d.lines) * 0.13);
    c.strokeStyle = ink; c.lineWidth = Math.max(0.7, r * (n > 8 ? 0.032 : 0.05));
    const join = (list, alpha) => { show(alpha); c.beginPath(); for (const [i, j] of list) { c.moveTo(dots[i].x * r, dots[i].y * r); c.lineTo(dots[j].x * r, dots[j].y * r); } c.stroke(); };
    join(lines.filter(([, j]) => j < made), 0.55);
    if (made < n) { c.setLineDash([r * 0.02, Math.max(2, r * 0.1)]); join(lines.filter(([, j]) => j >= made), 0.4); c.setLineDash([]); }
    // A hollow dot is empty, so the lines end at its rim.
    if (made < n) {
      show(1); c.globalCompositeOperation = 'destination-out'; c.beginPath(); dots.slice(made).forEach((d) => disc(c, d.x * r, d.y * r, size(d))); c.fill();
      c.globalCompositeOperation = 'source-over'; show(0.6); c.beginPath(); dots.slice(made).forEach((d) => disc(c, d.x * r, d.y * r, size(d) * 0.86)); c.stroke();
    }
    show(lit ? 1 : 0.7); c.fillStyle = ink; c.beginPath(); dots.slice(0, made).forEach((d, i) => { if (i !== hub || !lit) disc(c, d.x * r, d.y * r, size(d)); }); c.fill();
    if (lit && hub < made) { c.fillStyle = accent; c.beginPath(); disc(c, dots[hub].x * r, dots[hub].y * r, size(dots[hub]) * 1.12); c.fill(); }
    c.restore();
  },
};
