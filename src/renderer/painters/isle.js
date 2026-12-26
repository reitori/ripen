// Islands on an old sea chart, each one surveyed during a session. Finished:
// the coast is closed and the land is hand-colored. Given up: the coast stops
// where the session stopped, and the rest was never charted. While you focus,
// the island lies around the clock and a ship sails along the coast it draws.
import { chartOf, coastOf, landOf, placesOf, riversOf, turnOf, SPAN } from './isle-shape.js';
import { DRAW, river } from './isle-ink.js';
import { ISLES } from './isles.js';
import { sceneArt } from '../theme.js';
import { clamp, mix, noise, random, smooth } from './stone-math.js';

const TAU = Math.PI * 2;
// Pale washes as a colorist of the time would mix them: the land, then the stronger line along the coast.
const WASHES = [['#ecd79c', '#c39138'], ['#dcdcae', '#7f9355'], ['#eed0b6', '#bd6a50'], ['#e9dcaa', '#94974c'], ['#e6cfc4', '#a6616a'], ['#d9dcc4', '#5f8c82'], ['#eed3a4', '#b9713c']];
const ICE = ['#e6e8dc', '#7d9ea6'];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

const kept = new Map(); // the last few surveys, since the same island is drawn at several sizes
function survey(seed, kind, ring, N) {
  const key = `${seed}|${kind.name}|${ring}|${N}`;
  if (kept.has(key)) return kept.get(key);
  const land = landOf(seed, ring ? 'ring' : kind.shape);
  const chart = chartOf(land, N);
  const places = placesOf(seed, land, chart, kind, ring);
  const s = { land, chart, black: kind.land?.black, coast: coastOf(chart), places, rivers: riversOf(seed, chart, places, ring ? 5 : kind.land?.rivers ?? 1, ring) };
  if (kept.size > 12) kept.delete(kept.keys().next().value);
  kept.set(key, s);
  return s;
}

const sheet = (n) => { const cv = document.createElement('canvas'); cv.width = cv.height = n; return cv; };

/** The color wash: strongest along the coast, thin and uneven inland. */
function wash(chart, seed, colors, strong = 1) {
  const { N, d, step } = chart;
  const cv = sheet(N); const c = cv.getContext('2d'); const im = c.createImageData(N, N);
  const [pale, deep] = colors.map(rgb);
  for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) {
    if (d[i] < -step) continue;
    const x = k * step; const y = j * step;
    const w = 0.5 + 0.5 * noise(x * 3.1, y * 3.1, seed ^ 3); const fine = noise(x * 14, y * 14, seed ^ 4);
    const edge = smooth(0.1 + 0.05 * w, 0.008, d[i]);
    const a = clamp((d[i] + step) / step) * clamp(0.4 + 0.2 * w + 0.07 * fine + 0.42 * edge);
    for (let q = 0; q < 3; q++) im.data[i * 4 + q] = mix(pale[q], deep[q], clamp(edge * (0.62 + 0.2 * fine)));
    im.data[i * 4 + 3] = Math.min(1, a * strong) * 255;
  }
  c.putImageData(im, 0, 0);
  return cv;
}

const trace = (c, line, r) => { line.forEach(([x, y], i) => (i ? c.lineTo(x * r, y * r) : c.moveTo(x * r, y * r))); c.closePath(); };

/** The sea along the coast: short level strokes that thin out, denser on the shaded side. */
function shade(c, chart, r, seed, ink, line, ring) {
  const gap = clamp(r * (ring ? 0.0085 : 0.016), 1.6, 3) / r;
  const deep = Math.max(ring ? 0.04 : 0.066, 2.4 / r);
  const go = 1.1 / r; const e = 0.02;
  c.strokeStyle = ink; c.lineCap = 'butt';
  for (const [far, width, alpha] of [[1, 0.55, 0.6], [0.5, 0.75, 0.9]]) {
    c.beginPath();
    for (let y = -SPAN + gap, row = 0; y < SPAN; y += gap, row++) {
      let from = null; const yy = y + (cellOf(row, seed) - 0.5) * gap * 0.35;
      for (let x = -SPAN; x <= SPAN; x += go) {
        const off = -chart.at(x, yy);
        let on = false;
        if (off > 0 && off < deep * 1.9) {
          const gx = chart.at(x - e, yy) - chart.at(x + e, yy); const gy = chart.at(x, yy - e) - chart.at(x, yy + e);
          const dark = 0.8 + 14 * (gx * 0.62 + gy * 0.5);
          on = off < deep * far * clamp(dark, 0.45, 1.35) * (0.62 + 0.75 * cellOf(row, seed ^ 5)) * (0.85 + 0.45 * noise(x * 5, y * 5, seed ^ 6));
        }
        if (on && from === null) from = x;
        if (!on && from !== null) { c.moveTo(from * r, yy * r); c.lineTo(x * r, yy * r); from = null; }
      }
    }
    c.globalAlpha = alpha; c.lineWidth = line * width; c.stroke();
  }
  c.globalAlpha = 1;
}
const cellOf = (n, s) => { let v = Math.imul(n, 374761393) ^ s; v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };

const slice = (c, r, from, to) => { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r * 2, from * TAU - TAU / 4, to * TAU - TAU / 4); c.closePath(); c.clip(); };

/** Ink one island into a square canvas. `to` is how far around the coast has been charted. */
function engrave(cv, r, s, { seed, ink, paper, to = 1, colors, ring, line }) {
  const c = cv.getContext('2d');
  c.setTransform(1, 0, 0, 1, cv.width / 2, cv.height / 2);
  c.save();
  if (to < 1) slice(c, r, 0, to);
  if (colors) { c.imageSmoothingQuality = 'high'; const f = SPAN * r; c.drawImage(wash(s.chart, seed, colors, r < 80 ? 1.45 : 1), -f, -f, f * 2, f * 2); }
  shade(c, s.chart, r, seed, ink, line, ring);
  c.strokeStyle = ink; c.lineJoin = 'round'; c.lineWidth = line * 1.35;
  c.beginPath(); for (const l of s.coast) trace(c, l, r); c.stroke();
  c.restore();
  things(c, r, s, { ink, paper, colors, line, from: 0, to });
}

function things(c, r, s, { ink, paper, colors, line, to }) {
  const least = (r < 80 ? 10.5 : 4.6) / r; // small islands get fewer things, so their color still shows
  const inside = (p) => to >= 1 || p.turn < to - 0.012;
  if (r > 26) for (const v of s.rivers) if (inside(v)) river(c, v.line, { ink, water: paper, width: clamp(r * 0.0075, 0.8, 3) }, r);
  for (const p of s.places) {
    if (p.w < least * (p.what === 'tree' ? 0.8 : 1) || !inside(p)) continue;
    const body = s.black && p.what === 'peak' ? '#6f5d4a' : colors && ['hill', 'volcano'].includes(p.what) ? '#efe0ba' : colors && p.what === 'tree' ? '#b9bd88' : paper;
    c.save(); DRAW[p.what](c, p.x * r, p.y * r, p.w * r, p.tall * r, { ink, paper: body, line: line * 0.92, seed: p.seed, roof: colors ? '#b9614a' : paper }); c.restore();
  }
}

/** How much of the coast a given-up session shows. Exact at first, and always clearly open. */
const charted = (p) => (p < 0.5 ? p : 0.5 + (p - 0.5) * 0.44);

export const isle = {
  unique: true,
  faces: () => ISLES.length,
  faceOf: (seed) => Math.floor(random(seed ^ 0x4e6)() * ISLES.length), // names and facts in the theme are in the same order
  draw(c, r, style, kind, look) {
    const isleKind = ISLES[isle.faceOf(look.seed)];
    const ink = style.ink || '#3a2a1c'; const paper = style.paper || '#f0e2c0';
    if (look.live) { live(c, r, style, look, isleKind, ink, paper); return; }
    const up = r < 34 ? 2 : 1; const R = r * up;
    const done = kind === 'done';
    const s = survey(look.seed, isleKind, false, clamp(Math.round(R * 1.5), 90, 300));
    const cv = sheet(Math.ceil(R * SPAN * 2));
    const colors = done ? (isleKind.land?.ice ? ICE : WASHES[(look.seed >>> 7) % WASHES.length]) : null;
    const line = clamp(R * 0.0105, 0.85 * up, 2.4);
    engrave(cv, R, s, { seed: look.seed & 0xffff, ink, paper, to: done ? 1 : charted(look.progress), colors, line });
    if (!done && r > 12) {
      // The coast it might have had, for a short way.
      const g = cv.getContext('2d'); g.save(); slice(g, R, charted(look.progress), Math.min(1, charted(look.progress) + 0.12));
      g.setLineDash([line * 0.2, line * 3.4]); g.lineCap = 'round'; g.lineWidth = line * 1.3; g.strokeStyle = ink; g.globalAlpha = 0.65; g.beginPath(); for (const l of s.coast) trace(g, l, R); g.stroke(); g.restore();
    }
    c.save(); c.scale(1 / up, 1 / up); c.imageSmoothingQuality = 'high'; c.drawImage(cv, -cv.width / 2, -cv.height / 2); c.restore();
  },
};

// ---- Around the clock ------------------------------------------------------
let now = { key: '' };
function live(c, r, style, look, isleKind, ink, paper) {
  const key = `${look.seed}|${Math.round(r)}|${ink}|${isleKind.name}`;
  if (now.key !== key) {
    const s = survey(look.seed, isleKind, true, clamp(Math.round(r * 1.1), 220, 460));
    const line = clamp(r * 0.0045, 1, 2.2); const n = Math.ceil(r * SPAN * 2);
    const base = sheet(n); const bare = { ...s, places: [], rivers: [] };
    const colors = isleKind.land?.ice ? ICE : WASHES[(look.seed >>> 7) % WASHES.length];
    engrave(base, r, bare, { seed: look.seed & 0xffff, ink, paper, line, ring: true });
    const tint = sheet(n); const t = tint.getContext('2d'); t.imageSmoothingQuality = 'high'; t.drawImage(wash(s.chart, look.seed & 0xffff, colors), 0, 0, n, n);
    // The color thins out toward the clock, so the digits stay on clean paper.
    const g = t.createRadialGradient(n / 2, n / 2, r * 0.6, n / 2, n / 2, r * 0.84); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000'); t.globalCompositeOperation = 'destination-in'; t.fillStyle = g; t.fillRect(0, 0, n, n);
    now = { key, s, base, tint, line, colors, n };
  }
  const { s, base, tint, line, colors, n } = now; const p = clamp(look.progress);
  const part = (im, to) => { if (to <= 0) return; c.save(); if (to < 1) slice(c, r, 0, to); c.drawImage(im, -n / 2, -n / 2); c.restore(); };
  c.save(); c.globalAlpha = 0.4; if (p > 0) slice(c, r, p, 1); c.setLineDash([line * 0.2, line * 4]); c.lineCap = 'round'; c.lineWidth = line * 1.2; c.strokeStyle = ink; c.beginPath(); for (const l of s.coast) trace(c, l, r); c.stroke(); c.restore();
  part(tint, p < 1 ? p - 0.03 : 1); part(base, p);
  things(c, r, s, { ink, paper, colors: p < 1 ? null : colors, line, to: p });
  if (p < 1) sail(c, r, p);
}

/** The ship, always upright and heading the way it sails. In the picture it faces left. */
function sail(c, r, p) {
  const { im } = sceneArt().find((a) => a.use === 'ship') || {};
  if (!im) return;
  const a = p * TAU; const tall = clamp(r * 0.27, 40, 92); const wide = (tall * im.naturalWidth) / im.naturalHeight;
  c.save(); c.translate(Math.sin(a) * r * 1.07, -Math.cos(a) * r * 1.07); if (Math.cos(a) > 0) c.scale(-1, 1);
  c.imageSmoothingQuality = 'high'; c.drawImage(im, -wide / 2, -tall * 0.58, wide, tall); c.restore();
}
