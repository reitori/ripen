// The engraver's hand: hills, trees, towers and rivers, cut in the manner of the
// copperplate maps of the 1500s. Light falls from the upper left, so the right
// side of everything is shaded. All sizes are in pixels.
import { clamp, mix, random } from './stone-math.js';

const curve = (c, pts) => { c.moveTo(...pts[0]); for (let i = 1; i < pts.length - 1; i++) { const [x, y] = pts[i]; const [nx, ny] = pts[i + 1]; c.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2); } c.lineTo(...pts.at(-1)); };
const along = (pts, t) => { const f = clamp(t) * (pts.length - 1); const i = Math.min(pts.length - 2, f | 0); return [mix(pts[i][0], pts[i + 1][0], f - i), mix(pts[i][1], pts[i + 1][1], f - i)]; };

/** A rounded hill with a lit left side and a hatched right one. */
export function hill(c, x, y, w, tall, { ink, paper, line, seed }) {
  const r = random(seed);
  const px = x + (r() - 0.55) * w * 0.16; const top = y - tall;
  const left = [[x - w * 0.52, y + tall * 0.02], [x - w * 0.4, y - tall * (0.2 + r() * 0.08)], [x - w * 0.27, y - tall * (0.52 + r() * 0.12)], [px - w * 0.12, y - tall * (0.9 + r() * 0.06)], [px, top]];
  const right = [[px, top], [px + w * 0.1, top + tall * (0.04 + r() * 0.06)], [px + w * (0.2 + r() * 0.04), y - tall * (0.62 + r() * 0.1)], [px + w * 0.34, y - tall * (0.3 + r() * 0.08)], [x + w * 0.56, y + tall * 0.06]];
  const spine = [[px - w * 0.02, top + tall * 0.05], [px + w * 0.02, y - tall * 0.66], [px - w * 0.03, y - tall * 0.36], [px + w * 0.05, y - tall * 0.12], [px + w * 0.12, y + tall * 0.05]];
  c.beginPath(); curve(c, left); curve2(c, right); c.closePath();
  if (paper) { c.fillStyle = paper; c.fill(); }
  c.strokeStyle = ink; c.lineCap = c.lineJoin = 'round';
  c.lineWidth = line; c.beginPath(); curve(c, left); c.stroke();
  c.lineWidth = line * 1.45; c.beginPath(); curve(c, right); c.stroke();
  const n = Math.round(clamp(w / (line * 3.1), 2, 13));
  c.lineWidth = line * 0.72; c.beginPath();
  for (let i = 1; i <= n; i++) {
    const u = (i / (n + 0.6)) ** 0.9;
    const a = clamp(0.08 + 0.42 * u + (r() - 0.5) * 0.16); const b = clamp(1 - 0.22 * u - r() * 0.12, a + 0.1);
    for (let s = 0; s <= 5; s++) { const v = mix(a, b, s / 5); const p = along(right, v); const q = along(spine, v); const at = [mix(p[0], q[0], u), mix(p[1], q[1], u)]; if (s) c.lineTo(...at); else c.moveTo(...at); }
  }
  // A few cuts at the foot of the lit side.
  if (w > line * 14) for (let i = 1; i <= 3; i++) { const a = 0.05 + r() * 0.05; const b = a + 0.16 + r() * 0.12; const o = i * w * 0.045; const p = along(left, a); const q = along(left, b); c.moveTo(p[0] + o, p[1]); c.lineTo(q[0] + o * 0.9, q[1] + tall * 0.02); }
  c.stroke();
}
const curve2 = (c, pts) => { for (let i = 1; i < pts.length - 1; i++) { const [x, y] = pts[i]; const [nx, ny] = pts[i + 1]; c.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2); } c.lineTo(...pts.at(-1)); };

/** Sharp ice peaks, mostly left white. */
export function peak(c, x, y, w, tall, { ink, paper, line, seed }) {
  const r = random(seed);
  const px = x + (r() - 0.5) * w * 0.14;
  const l = [[x - w * 0.46, y], [x - w * (0.28 + r() * 0.05), y - tall * 0.42], [x - w * 0.2, y - tall * 0.38], [px, y - tall]];
  const q = [[px, y - tall], [px + w * (0.12 + r() * 0.04), y - tall * 0.6], [px + w * 0.2, y - tall * 0.62], [x + w * 0.5, y + tall * 0.03]];
  c.beginPath(); [...l, ...q].forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath();
  if (paper) { c.fillStyle = paper; c.fill(); }
  c.strokeStyle = ink; c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = line * 1.1; c.beginPath(); [...l, ...q].forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke();
  c.lineWidth = line * 0.7; c.beginPath();
  const n = Math.round(clamp(w / (line * 4), 2, 8));
  for (let i = 0; i < n; i++) { const t = (i + 0.6) / n; const [ax, ay] = along(q, 0.1 + t * 0.8); const len = tall * (0.34 - 0.1 * t) * (0.7 + r() * 0.5); c.moveTo(ax, ay); c.lineTo(ax - w * 0.05, Math.min(y, ay + len)); }
  c.stroke();
}

export function volcano(c, x, y, w, tall, o) {
  const { ink, line, seed } = o; const r = random(seed ^ 5);
  hill(c, x, y, w, tall, o);
  const top = y - tall;
  // The smoke rises and rolls away downwind.
  c.strokeStyle = ink; c.lineWidth = line * 0.9; c.lineCap = 'round'; c.fillStyle = o.paper;
  let sx = x - w * 0.02; let sy = top - tall * 0.02;
  for (let i = 0; i < 5; i++) { const q = w * (0.055 + i * 0.022); sx += w * (0.02 + i * 0.03) + r() * w * 0.02; sy -= q * 1.05; c.beginPath(); c.arc(sx, sy, q, 0.5, 5.9); c.fill(); c.stroke(); }
}

export function tree(c, x, y, w, tall, { ink, paper, line, seed }) {
  const r = random(seed); const cy = y - tall * 0.62; const a = w * 0.44; const b = tall * 0.42;
  c.strokeStyle = ink; c.lineCap = 'round'; c.lineWidth = line * 0.9;
  c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - tall * 0.3); c.stroke();
  c.beginPath(); const n = 7; const t0 = r() * 6;
  for (let i = 0; i <= n * 3; i++) { const t = t0 + (i / (n * 3)) * Math.PI * 2; const k = 1 + 0.13 * Math.sin(i * 2.1 + t0); const p = [x + Math.cos(t) * a * k, cy + Math.sin(t) * b * k]; if (i) c.lineTo(...p); else c.moveTo(...p); }
  c.closePath(); if (paper) { c.fillStyle = paper; c.fill(); } c.stroke();
  c.lineWidth = line * 0.7; c.beginPath();
  const m = w > line * 7 ? 4 : 2;
  for (let i = 0; i < m; i++) { const t = (i + 0.5) / m; const yy = cy - b * 0.6 + b * 1.3 * t; c.moveTo(x + a * 0.05, yy); c.lineTo(x + a * (0.82 - 0.25 * Math.abs(t - 0.5)), yy + b * 0.06); }
  // Its shadow on the ground.
  c.moveTo(x, y); c.lineTo(x + w * 0.75, y + tall * 0.03);
  c.stroke();
}

/** A walled town: a few towers with roofs, the right side in shade. */
export function town(c, x, y, w, tall, { ink, paper, line, seed, roof }) {
  const r = random(seed); const n = w > line * 13 ? 4 : 3; const each = w / n;
  c.lineJoin = 'miter'; c.lineCap = 'butt'; c.strokeStyle = ink; c.lineWidth = line * 0.9;
  const parts = Array.from({ length: n }, (_, i) => ({ i, h: tall * (i === Math.floor(n / 2) ? 0.72 : 0.36 + r() * 0.26) })).sort((a, b) => b.h - a.h);
  for (const { i, h } of parts) {
    const l = x - w / 2 + i * each + each * 0.08; const q = each * 0.84; const cap = tall * (0.16 + r() * 0.12);
    c.beginPath(); c.rect(l, y - h, q, h); if (paper) { c.fillStyle = paper; c.fill(); } c.stroke();
    c.fillStyle = ink; c.globalAlpha *= 0.62; c.fillRect(l + q * 0.6, y - h, q * 0.4, h); c.globalAlpha /= 0.62;
    c.beginPath(); c.moveTo(l - q * 0.08, y - h); c.lineTo(l + q / 2, y - h - cap); c.lineTo(l + q * 1.08, y - h); c.closePath(); c.fillStyle = roof || paper || ink; c.fill(); c.stroke();
  }
  c.beginPath(); c.moveTo(x - w * 0.6, y); c.lineTo(x + w * 0.66, y); c.stroke();
}

export function dune(c, x, y, w, tall, { ink, line, seed }) {
  const r = random(seed); c.fillStyle = ink; c.beginPath();
  for (let i = 0; i < 7; i++) { const a = r() * 6.3; const d = r() ** 0.6; const px = x + Math.cos(a) * d * w * 0.6; const py = y + Math.sin(a) * d * tall; c.moveTo(px + line * 0.55, py); c.arc(px, py, line * 0.55, 0, 7); }
  c.fill();
}

/** Two banks that open toward the sea. */
export function river(c, line, { ink, water, width }, s) {
  const n = line.length;
  const side = (k, i) => { const [x, y] = line[i]; const [ax, ay] = line[Math.max(0, i - 1)]; const [bx, by] = line[Math.min(n - 1, i + 1)]; const l = Math.hypot(bx - ax, by - ay) || 1; const w = (width * (0.25 + 1.15 * (i / n))) * k; return [x * s - ((by - ay) / l) * w, y * s + ((bx - ax) / l) * w]; };
  const a = line.map((_, i) => side(1, i)); const b = line.map((_, i) => side(-1, i));
  c.beginPath(); a.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); [...b].reverse().forEach((p) => c.lineTo(...p)); c.closePath();
  c.fillStyle = water; c.fill();
  c.strokeStyle = ink; c.lineWidth = Math.max(0.6, width * 0.42); c.lineJoin = 'round';
  for (const e of [a, b]) { c.beginPath(); e.slice(0, -2).forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); }
}
export const DRAW = { hill, peak, volcano, tree, town, dune };
