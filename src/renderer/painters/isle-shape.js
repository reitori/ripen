// Where the land lies. Every session gets its own island from its seed: a
// height for each point (above 0 is land), the coast as closed lines, how far
// each point is from the coast, and what stands on the land. Everything is in
// units of the island's radius, so a large drawing shows the same island as a
// small one, with more on it.
import { clamp, mix, noise, random, smooth } from './stone-math.js';

const TAU = Math.PI * 2;
export const SPAN = 1.3; // the drawing reaches this far from the middle

// Outlines the old charts gave these islands. Each returns the distance to the
// coast from a point, above 0 on land, and `rough` says how ragged it is.
const disc = (x, y, cx, cy, r) => r - Math.hypot(x - cx, y - cy);
const box = (x, y, w, h, round) => { const dx = Math.abs(x) - w + round; const dy = Math.abs(y) - h + round; return round - Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - Math.min(Math.max(dx, dy), 0); };
const OUTLINES = {
  round: (r) => { const a = 0.74 + r() * 0.1; const b = a * (0.68 + r() * 0.24); return { rough: 1, at: (x, y) => (1 - Math.hypot(x / a, y / b)) * Math.min(a, b) }; },
  long: (r) => { const w = 0.3 + r() * 0.09; return { rough: 0.95, at: (x, y) => (1 - Math.hypot(x / 0.88, (y + 0.09 * Math.sin(x * 3)) / (w + 0.08))) * (w + 0.08) }; },
  // California as an island: broad in the north, narrow in the south, leaning east.
  tall: () => ({ rough: 0.8, still: true, at: (x, y) => { const t = clamp((y + 0.84) / 1.68); const w = 0.36 - 0.24 * t; return Math.min(w - Math.abs(x + 0.2 - 0.42 * t), 0.86 - Math.abs(y)); } }),
  speck: () => ({ rough: 0.35, still: true, at: (x, y) => 0.24 - Math.hypot(x, y * 1.15) }),
  bays: (r) => { const n = 4 + Math.floor(r() * 3); const t = r() * TAU; return { rough: 1.25, at: (x, y) => 0.68 - Math.hypot(x, y * 1.18) + 0.13 * Math.cos(Math.atan2(y, x) * n + t) * smooth(0.1, 0.6, Math.hypot(x, y)) }; },
  crescent: (r) => { const o = 0.44 + r() * 0.1; return { rough: 0.7, at: (x, y) => Math.min(disc(x, y, -0.06, 0, 0.8), -disc(x, y, o, -0.04, 0.6)) }; },
  // A perfect circle with a river straight through it, as Hy-Brasil was drawn for five centuries.
  halved: () => ({ rough: 0.22, still: true, at: (x, y) => Math.min(disc(x, y, 0, 0, 0.74), Math.abs(y + 0.05 * Math.sin(x * 5)) - 0.045) }),
  // An upright block with a bay for each of its cities, as on the chart of 1424.
  block: () => ({ rough: 0.24, still: true, at: (x, y) => { let d = box(x, y, 0.4, 0.8, 0.08); for (const by of [-0.52, -0.1, 0.34]) { d = Math.min(d, -disc(x, y, -0.42, by, 0.13), -disc(x, y, 0.42, by + 0.06, 0.13)); } return Math.min(d, -disc(x, y, 0, 0.84, 0.13)); } }),
  twin: (r) => { const t = 0.36 + r() * 0.06; return { rough: 0.9, at: (x, y) => Math.max(disc(x, y, -t, -0.12, 0.42), disc(x, y, t + 0.05, 0.2, 0.34)) }; },
  cluster: (r) => { const list = Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * TAU + r() * 0.7; const d = i ? 0.6 + r() * 0.12 : 0.05; return [Math.cos(a) * d, Math.sin(a) * d * 0.92, (i ? 0.17 : 0.24) + r() * 0.08]; }); return { rough: 0.6, at: (x, y) => Math.max(...list.map(([cx, cy, s]) => disc(x, y, cx, cy, s))) }; },
  chain: (r) => { const bow = 0.2 + r() * 0.2; const list = [-0.74, -0.38, 0.02, 0.42, 0.76].map((x, i) => [x, bow * Math.cos(x * 2) - 0.12 + (i % 2 ? 0.1 : -0.08), (i % 2 ? 0.12 : 0.165) + r() * 0.035]); return { rough: 0.5, at: (x, y) => Math.max(...list.map(([cx, cy, s]) => disc(x, y, cx, cy, s))) }; },
  atoll: (r) => { const g = r() * TAU; return { rough: 0.55, at: (x, y) => { const d = Math.hypot(x, y * 1.12); const a = Math.atan2(y, x) - g; return Math.min(0.15 - Math.abs(d - 0.6), 0.6 * Math.abs(Math.sin(a / 2)) * d - 0.05); } }; },
  // Rings of land and water around a hill, as Plato described Atlantis.
  rings: () => ({ rough: 0.18, still: true, at: (x, y) => { const d = Math.hypot(x, y); return Math.min(Math.max(0.23 - d, 0.075 - Math.abs(d - 0.44), 0.09 - Math.abs(d - 0.75)), Math.max(0.028 - 0 + Math.abs(x) - 0.06, y < 0 ? 1 : -1)); } }),
  ring: (r) => { const a = r() * TAU; const b = r() * TAU; return { rough: 0.95, still: true, at: (x, y) => { const t = Math.atan2(y, x); return 0.875 - Math.hypot(x, y) + 0.03 * Math.cos(3 * t + a) + 0.026 * Math.cos(7 * t + b); } }; },
};

/** The land as a function: above 0 inside the coast. */
export function landOf(seed, shape) {
  const r = random(seed ^ 0x3c11);
  const o = (OUTLINES[shape] || OUTLINES.round)(r);
  const turn = o.still ? 0 : (r() - 0.5) * (shape === 'round' || shape === 'bays' ? TAU : 0.9);
  const cos = Math.cos(turn); const sin = Math.sin(turn);
  const k = o.rough;
  const s = seed & 0xffff;
  const ring = shape === 'ring';
  // A few skerries off the coast.
  const skerries = [];
  if (!o.still || ring) for (let i = 0, n = ring ? 5 : Math.floor(r() * 3); i < n; i++) { const a = r() * TAU; const d = ring ? 0.985 + r() * 0.03 : 0.84 + r() * 0.12; skerries.push([Math.cos(a) * d, Math.sin(a) * d, (ring ? 0.012 : 0.03) + r() * (ring ? 0.022 : 0.04)]); }
  return (x, y) => {
    const wx = x + k * 0.1 * noise(x * 2.3 + 5, y * 2.3, s); const wy = y + k * 0.1 * noise(x * 2.3, y * 2.3 + 9, s ^ 91);
    let h = o.at(wx * cos + wy * sin, wy * cos - wx * sin);
    h += k * (0.075 * noise(x * 4.1, y * 4.1, s ^ 7) + 0.055 * noise(x * 9, y * 9, s ^ 17) + 0.036 * noise(x * 19, y * 19, s ^ 27) + 0.018 * noise(x * 41, y * 41, s ^ 37));
    for (const [cx, cy, q] of skerries) h = Math.max(h, q - Math.hypot(x - cx, y - cy) + 0.035 * noise(x * 16, y * 16, s ^ 47) + 0.02 * noise(x * 34, y * 34, s ^ 57));
    return h;
  };
}

/** Heights and distances on a grid of N by N points. */
export function chartOf(land, N) {
  const step = (SPAN * 2) / (N - 1);
  const h = new Float32Array(N * N);
  for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) h[i] = land(k * step - SPAN, j * step - SPAN);
  // Distance to the coast: start on the line itself and spread outward twice.
  const d = new Float32Array(N * N).fill(9);
  for (let j = 1; j < N - 1; j++) {
    for (let k = 1; k < N - 1; k++) {
      const i = j * N + k; const v = h[i];
      for (const o of [1, -1, N, -N]) if (v > 0 !== h[i + o] > 0) d[i] = Math.min(d[i], (step * Math.abs(v)) / (Math.abs(v) + Math.abs(h[i + o])));
    }
  }
  const dg = step * Math.SQRT2;
  for (let j = 1; j < N; j++) for (let k = 1; k < N - 1; k++) { const i = j * N + k; d[i] = Math.min(d[i], d[i - 1] + step, d[i - N] + step, d[i - N - 1] + dg, d[i - N + 1] + dg); }
  for (let j = N - 2; j >= 0; j--) for (let k = N - 2; k > 0; k--) { const i = j * N + k; d[i] = Math.min(d[i], d[i + 1] + step, d[i + N] + step, d[i + N + 1] + dg, d[i + N - 1] + dg); }
  for (let i = 0; i < d.length; i++) if (h[i] <= 0) d[i] = -d[i]; // below 0 at sea
  const at = (x, y) => {
    const gx = clamp((x + SPAN) / step, 0, N - 1.001); const gy = clamp((y + SPAN) / step, 0, N - 1.001);
    const k = gx | 0; const j = gy | 0; const fx = gx - k; const fy = gy - j; const i = j * N + k;
    return mix(mix(d[i], d[i + 1], fx), mix(d[i + N], d[i + N + 1], fx), fy);
  };
  return { N, step, h, d, at };
}

/** The coast as closed lines, found by walking the edge between land and sea. */
export function coastOf({ N, step, h }) {
  const at = new Map(); // where each line crosses a grid edge, and the crossing that follows it
  const key = (i, down) => i * 2 + (down ? 1 : 0);
  const spot = (id) => { const i = id >> 1; const o = id & 1 ? N : 1; const t = h[i] / (h[i] - h[i + o]); return [((i % N) + (id & 1 ? 0 : t)) * step - SPAN, (((i / N) | 0) + (id & 1 ? t : 0)) * step - SPAN]; };
  for (let j = 0; j < N - 1; j++) {
    for (let k = 0; k < N - 1; k++) {
      const i = j * N + k;
      const a = h[i] > 0; const b = h[i + 1] > 0; const c = h[i + N + 1] > 0; const d = h[i + N] > 0;
      const code = a * 8 + b * 4 + c * 2 + d;
      if (!code || code === 15) continue;
      const T = key(i, false); const R = key(i + 1, true); const B = key(i + N, false); const L = key(i, true);
      // Land stays on the right of the line.
      const go = { 1: [[B, L]], 2: [[R, B]], 3: [[R, L]], 4: [[T, R]], 5: [[T, L], [B, R]], 6: [[T, B]], 7: [[T, L]], 8: [[L, T]], 9: [[B, T]], 10: [[L, B], [R, T]], 11: [[R, T]], 12: [[L, R]], 13: [[B, R]], 14: [[L, B]] }[code];
      for (const [from, to] of go) at.set(from, to);
    }
  }
  const lines = [];
  while (at.size) {
    const first = at.keys().next().value;
    const line = [];
    for (let id = first; at.has(id);) { line.push(spot(id)); const next = at.get(id); at.delete(id); id = next; }
    if (line.length > 5) lines.push(line);
  }
  return lines.sort((a, b) => b.length - a.length);
}

// ---- What stands on the land ----------------------------------------------
/** Turn from the top, clockwise, from 0 to 1: the way the ship sails. */
export const turnOf = (x, y) => { const t = Math.atan2(x, -y) / TAU; return t < 0 ? t + 1 : t; };

/** Things in the order they matter, so a small drawing can stop early. */
export function placesOf(seed, land, chart, kind, ring) {
  const r = random(seed ^ 0x77d3);
  const list = [];
  const inner = ring ? 0.7 : 0; // room for the clock
  const free = (x, y, w, tall) => {
    const d = Math.hypot(x, y);
    if (ring && (Math.hypot(x, y - tall) < inner + 0.02 || d < inner || Math.hypot(Math.abs(x) + w / 2, y) > 0.97)) return false;
    if (chart.at(x, y) < w * 0.16 || chart.at(x - w * 0.42, y) < 0.02 || chart.at(x + w * 0.46, y) < 0.02 || chart.at(x, y - tall * 0.6) < 0) return false;
    return list.every((p) => Math.abs(p.x - x) > (p.w + w) * 0.4 || Math.abs(p.y - y) > Math.max(p.tall, tall) * (p.what === 'hill' && w > 0.1 ? 0.42 : 0.8));
  };
  const reach = ring ? 0.95 : 0.8;
  const put = (what, n, size, shape, near) => {
    for (let i = 0, tries = 0; i < n && tries < n * 60; tries++) {
      const w = size * (0.75 + r() * 0.5); const tall = w * shape;
      let x; let y;
      const by = near && list.length && r() < 0.82 ? list.filter((p) => p.what === near) : [];
      if (by.length) { const p = by[Math.floor(r() * by.length)]; x = p.x + (r() - 0.5) * (p.w + w) * 1.7; y = p.y + (r() - 0.4) * p.tall * 1.3; } else if (ring) { const a = r() * TAU; const d = inner + r() * (reach - inner); x = Math.cos(a) * d; y = Math.sin(a) * d; } else { x = (r() * 2 - 1) * reach; y = (r() * 2 - 1) * reach; }
      if (!free(x, y, w, tall)) continue;
      list.push({ what, x, y, w, tall, seed: (r() * 1e9) | 0, turn: turnOf(x, y) });
      i += 1;
    }
  };
  const land_ = kind.land || {};
  const f = ring ? 1 : 0;
  if (land_.peak) put('peak', 1, f ? 0.17 : 0.62, 0.86);
  if (land_.volcano) put('volcano', 1, f ? 0.2 : 0.5, 0.78);
  put(land_.ice ? 'peak' : 'hill', Math.round((land_.hills ?? 3) * (f ? 2.6 : 0.7)), f ? 0.135 : 0.36, land_.ice ? 0.95 : 0.72, null);
  put(land_.ice ? 'peak' : 'hill', Math.round((land_.hills ?? 3) * (f ? 9 : 2)), f ? 0.095 : 0.21, land_.ice ? 0.95 : 0.7, land_.ice ? 'peak' : 'hill');
  put('town', Math.round((land_.towns ?? 1) * (f ? 3.4 : 1)), f ? 0.08 : 0.17, 0.72);
  put('tree', Math.round((land_.woods ?? 5) * (f ? 13 : 4)), f ? 0.04 : 0.085, 1.25, 'tree');
  if (land_.dunes) put('dune', land_.dunes * (f ? 9 : 5), f ? 0.06 : 0.12, 0.3, 'dune');
  return list.sort((a, b) => a.y - b.y);
}

/** A river from the hills to the nearest sea. */
export function riversOf(seed, chart, places, count, ring) {
  const r = random(seed ^ 0x1e55);
  const rivers = [];
  const hills = places.filter((p) => ['hill', 'peak', 'volcano'].includes(p.what) && chart.at(p.x, p.y) > (ring ? 0.07 : 0.14));
  for (let n = 0; n < count && hills.length; n++) {
    const from = hills.splice(Math.floor(r() * hills.length), 1)[0];
    let { x, y } = from; y += 0.012;
    const line = [[x, y]]; const bend = r() * TAU; const s = seed ^ (n * 991);
    let a = null;
    for (let i = 0; i < 90; i++) {
      const e = 0.03;
      let want = Math.atan2(chart.at(x, y - e) - chart.at(x, y + e), chart.at(x - e, y) - chart.at(x + e, y));
      want += 1.15 * Math.sin(i * 0.42 + bend) + 0.5 * noise(i * 0.31, n, s);
      a = a === null ? want : a + Math.atan2(Math.sin(want - a), Math.cos(want - a)) * 0.4;
      x += Math.cos(a) * 0.014; y += Math.sin(a) * 0.014;
      if (ring && Math.hypot(x, y) < 0.7) break;
      line.push([x, y]);
      if (chart.at(x, y) < -0.004) { if (line.length > 9) rivers.push({ line, turn: turnOf(x, y) }); break; }
    }
  }
  return rivers;
}
