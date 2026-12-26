// Agate slices, drawn from nothing but a seed. A real agate fills a hollow in
// the rock from the wall inward, one band after another, and clear quartz
// closes the middle last. Here a session lays down one band for each minute.
// Finished: the quartz heart closes. Given up: the middle stays hollow.
import { FINDS, NAMES, STONES } from './stones.js';
import { cell, clamp, hex, mix, noise, out, random, smooth } from './stone-math.js';

/** Sessions that started before this moment keep the kind they always had. */
export const NEW_KINDS_FROM = Date.parse('2026-12-25T21:15:00Z');

const TAU = Math.PI * 2;
const FIRST = 7; // how many kinds there were before then
/** Which kind a session gets, as a place in the list of names. */
export const kindOf = (seed, at) => Math.floor(random(seed ^ 0x51ed)() * (at >= NEW_KINDS_FROM ? NAMES.length : FIRST));

const SKIN = [0.115, 0.075, 0.055];
const STEPS = 2048;
/** The colour at every depth, kept as running sums so any width can be averaged. */
function bands(seed, stone, count, start, end) {
  const r = random(seed ^ 0x2f1b);
  const keys = stone.keys.map(hex); const light = hex(stone.light); const dark = hex(stone.dark);
  const list = [];
  let calm = 0; let last = -1;
  for (let i = 0; i < count; i++) {
    if (calm <= 0 && r() < 0.16) calm = 2 + Math.floor(r() * 3);
    calm -= 1;
    const wide = (calm > 0 ? 1.9 : r() < 0.35 ? 0.42 : 0.95) * (stone.wide && i % 2 ? stone.wide : 1);
    const at = stone.mixed ? r() * (keys.length - 1) : (i / count) * (keys.length - 1);
    const k = Math.min(keys.length - 2, Math.floor(at));
    let kind = r() < (stone.white ?? 0.3) ? 1 : r() < (stone.black ?? 0.24) ? 2 : 0;
    if (kind === last && kind) kind = 0;
    last = kind;
    const some = kind === 1 ? 0.45 + r() * 0.5 : kind === 2 ? 0.35 + r() * 0.45 : 0;
    const amount = some && stone.strong ? 0.97 : some;
    const to = kind === 1 ? light : dark;
    const lift = 0.8 + r() * 0.42;
    const col = [0, 1, 2].map((c) => mix(mix(keys[k][c], keys[k + 1][c], at - k) * lift, to[c], amount));
    list.push({ w: wide * (0.55 + r() * 0.9), col });
  }
  const total = list.reduce((n, b) => n + b.w, 0);
  const sum = [0, 1, 2].map(() => new Float64Array(STEPS + 1));
  let i = 0; let edge = start + (list[0].w / total) * (end - start);
  for (let s = 0; s < STEPS; s++) {
    const t = s / STEPS;
    while (t > edge && i < list.length - 1) { i += 1; edge += (list[i].w / total) * (end - start); }
    // Each band is a little lighter where the next one begins.
    const near = 1 + 0.16 * smooth(0.02, 0, edge - t);
    for (let c = 0; c < 3; c++) sum[c][s + 1] = sum[c][s] + Math.min(1, list[i].col[c] * near);
  }
  return (t, w, c) => {
    const a = clamp(t - w) * STEPS; const b = Math.max(a + 1, clamp(t + w) * STEPS);
    const lo = Math.min(STEPS - 1, a | 0); const hi = Math.min(STEPS, Math.ceil(b));
    return (sum[c][hi] - sum[c][lo]) / (hi - lo);
  };
}

/** Everything that does not depend on progress: shape, depth and band colour. */
function slice(stone, seed, r, minutes, ring, stop) {
  const N = Math.ceil(r * 2.6);
  const rnd = random(seed);
  const ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
  const am = [0.018 + rnd() * 0.022, 0.012 + rnd() * 0.02, 0.008 + rnd() * 0.01].map((v) => (ring ? v * 0.55 : v));
  const px = 1 / r;
  const made = stone.make?.({ seed, ring, px, random: random(seed ^ 0x77a1), ink: (draw) => ink(N, r, draw) }) || {};
  const own = 0.17 + (ring ? 0 : rnd() * 0.1);
  const heart = ring || (made.heart ?? own);
  const off = ring ? 0 : 0.17; const cx = (rnd() * 2 - 1) * off; const cy = (rnd() * 2 - 1) * off;
  const sharp = ring ? 0.16 : 0.2 + rnd() * 0.62;
  const facet = made.facet ?? sharp; // how angular the inner bands are
  const sides = 6 + Math.floor(rnd() * 3); const turn = rnd() * TAU;
  const walls = Array.from({ length: sides }, (_, i) => { const a = turn + ((i + (rnd() - 0.5) * 0.55) / sides) * TAU; const d = 0.86 + rnd() * 0.24; return [Math.cos(a) / d, Math.sin(a) / d]; });
  const soft = ring ? 0.03 : 0.06 + rnd() * 0.06; const wob = made.wob ?? soft; const wobble = 1.3 + rnd() * 1.1;
  const count = Math.round(clamp(minutes, 1, 180)); // one band for each minute
  const tone = bands(seed, stone, count, ring ? 0.03 : made.from ?? 0.05, made.along ? 1 : stop ?? 1 - heart);
  const skinDepth = made.skin?.[1]; const skinColor = made.skin && hex(made.skin[0]);
  const col = [0, 0, 0]; const p = { i: 0, x: 0, y: 0, a: 0, d: 0, rim: 0, t: 0 };
  const depth = new Float32Array(N * N).fill(-1); const rgb = new Float32Array(N * N * 3); const alpha = new Float32Array(N * N);
  const quartz = hex(stone.quartz); const deep = hex(stone.dark);
  for (let j = 0, i = 0; j < N; j++) {
    for (let k = 0; k < N; k++, i++) {
      const x = (k + 0.5 - N / 2) * px; const y = (j + 0.5 - N / 2) * px;
      const d = Math.hypot(x, y);
      if (d > 1.06) continue;
      const a = Math.atan2(y, x);
      const R = (0.955 + am[0] * Math.cos(2 * a + ph[0]) + am[1] * Math.cos(3 * a + ph[1]) + am[2] * Math.cos(5 * a + ph[2]))
        * (made.edge?.(a) ?? 1);
      const cover = made.cover ? made.cover(x, y, r) : clamp((R - d) * r + 0.5);
      if (cover <= 0) continue;
      const rim = d / R;
      const inside = 1 - smooth(0.55, 1, rim);
      if (ring && rim < ring - 0.08) continue;
      const wx = x + wob * noise(x * wobble + 7, y * wobble, seed) + wob * 0.35 * noise(x * 3.7, y * 3.7 + 3, seed);
      const wy = y + wob * noise(x * wobble, y * wobble + 19, seed ^ 77) + wob * 0.35 * noise(x * 3.7 + 11, y * 3.7, seed ^ 77);
      const ux = (wx - cx * inside) / R; const uy = (wy - cy * inside) / R;
      const round = Math.hypot(ux, uy);
      let sum = 0;
      for (const w of walls) { const q = ux * w[0] + uy * w[1]; if (q > 0) { const q2 = q * q; const q4 = q2 * q2; sum += q4 * q4 * q4; } }
      const poly = sum ** (1 / 12);
      const inner = mix(round, poly, facet);
      let rho = mix(inner, rim, smooth(0.62, 0.97, rim));
      if (made.bend) rho *= 1 + made.bend * (made.zig(Math.atan2(uy, ux)) - 0.5) * smooth(1, 0.86, rim) * smooth(0.02, 0.3, rho);
      let t = clamp(1 - rho + 0.006 * noise(x * 15, y * 15, seed ^ 5), 0.0001, 1);
      p.i = i; p.x = x; p.y = y; p.a = a; p.d = d; p.rim = rim; p.t = t;
      if (made.depth) { t = clamp(made.depth(p), 0.0001, 1); p.t = t; }
      const read = made.along ? made.along(p) : t;
      depth[i] = t; alpha[i] = cover;
      const w = px * (ring ? 0.62 : 0.95) * (made.along ? made.spread || 1 : 1);
      // The skin of the stone, rough and brown, then the first clear line.
      const skin = made.skin === null ? 0 : skinDepth ? smooth(skinDepth * 1.3, skinDepth * 0.8, t) : ring ? smooth(0.032, 0.026, t) : smooth(0.062, 0.035, t);
      const rough = 0.5 + 0.28 * noise(x * 26, y * 26, seed ^ 9) + (ring ? 0.3 * noise(x * 90, y * 90, seed ^ 21) : 0.22 * noise(x * 26, y * 26, seed ^ 9));
      const glow = 1.1 - 0.3 * rim ** 5;
      for (let c = 0; c < 3; c++) col[c] = tone(read, w, c) * glow * (1 + 0.05 * noise(x * 8, y * 8, seed ^ 3));
      if (made.over) made.over(col, p);
      for (let c = 0; c < 3; c++) rgb[i * 3 + c] = mix(col[c], (skinColor || SKIN)[c] * (0.6 + 0.9 * rough), skin);
    }
  }
  return { N, depth, rgb, alpha, heart, core: made.core, quartz, deep, px, seed, cx, cy };
}

/** Lines and shapes for patterns that are easier to draw than to work out. Gives
    back a way to read them: how much of pen 0 or pen 1 is on a point. */
const paper = document.createElement('canvas');
function ink(N, r, draw) {
  paper.width = paper.height = N;
  const g = paper.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.translate(N / 2, N / 2); g.scale(r, r);
  g.lineCap = g.lineJoin = 'round'; g.globalCompositeOperation = 'lighter';
  const pens = ['#f00', '#0f0'];
  draw(
    (x1, y1, x2, y2, width, pen = 0) => { g.strokeStyle = pens[pen]; g.lineWidth = Math.max(width, 0.8 / r); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); },
    (points, pen = 0) => { g.fillStyle = pens[pen]; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); },
  );
  const { data } = g.getImageData(0, 0, N, N);
  return (p, pen) => data[p.i * 4 + pen] / 255;
}

/** Quartz points growing from the wall toward the middle, in rows. Each has a
    lit and a shaded face. Returns the light on the nearest one, or -1 between them. */
let gap = 0; // how far inside the nearest crystal the last point was
function points(turn, past, s, rows) {
  gap = 0;
  for (let k = 0; k < rows.length; k++) {
    const [n, len, from] = rows[k];
    const a = turn * n + cell(k, 3, s); const i = Math.floor(a); const id = cell(((i % n) + n) % n, k, s);
    const tip = 0.5 + (id - 0.5) * 0.5; // points lean a little
    const f = a - i;
    const up = f < tip ? f / tip : (1 - f) / (1 - tip);
    const reach = from + len * (0.45 + 0.55 * id) * up;
    gap = Math.max(gap, reach - past);
    if (past < reach) {
      const face = f < tip ? 0.98 : 0.56 + 0.12 * id;
      const ridge = Math.abs(f - tip) < 0.045 ? 0.16 : 0;
      return (face + ridge) * (0.74 + 0.36 * cell(i, k + 9, s)) * 0.8 ** k * (0.8 + 0.25 * clamp(past / Math.max(0.02, reach)));
    }
  }
  return -1;
}

const WHITE = [1, 1, 1];
const hollow = (progress) => mix(0.24, 0.62, clamp(progress));
const HEART = [[17, 0.09, 0.0], [13, 0.16, 0.02], [9, 0.2, 0.08]];
const DRUSE = [[53, 0.045, 0.0], [43, 0.07, 0.015], [37, 0.085, 0.04], [31, 0.09, 0.075], [23, 0.1, 0.115], [17, 0.11, 0.16]];
const RIM = [[150, 0.018, 0.0], [104, 0.03, 0.004]];
function paint(f, image, { progress, done, ring, mute, list }) {
  const { N, depth, rgb, alpha, quartz, deep, px, seed, cx, cy, heart, core } = f;
  const data = image.data;
  // Where the bands stop. A given-up stone always keeps a hollow you can see.
  const stop = ring ? mix(0.03, 1 - ring, progress) : done ? (heart ? 1 - heart : 2) : hollow(progress); // some kinds are solid to the middle
  const rows = ring ? RIM : done ? HEART : DRUSE;
  const inner = quartz.map((v, c) => mix(v, WHITE[c], 0.55));
  for (let n = 0, end = list ? list.length : N * N; n < end; n++) {
    const i = list ? list[n] : n;
    const t = depth[i];
    const o = i * 4;
    if (t < 0) { data[o + 3] = 0; continue; }
    let R = rgb[i * 3]; let G = rgb[i * 3 + 1]; let B = rgb[i * 3 + 2]; let A = alpha[i];
    if (mute) { const g = (R * 0.25 + G * 0.6 + B * 0.15) * 0.8; R = mix(R * 0.86, g * 1.06, mute); G = mix(G * 0.86, g * 0.98, mute); B = mix(B * 0.86, g, mute); }
    const past = t - stop;
    const k = clamp(past / (px * 1.4) + 0.5);
    if (k > 0) {
      const x = ((i % N) + 0.5 - N / 2) * px - cx; const y = (((i / N) | 0) + 0.5 - N / 2) * px - cy;
      const lit = points(Math.atan2(y, x) / TAU + 0.5, past, seed, rows);
      let q; let see = 1;
      if (ring) { q = quartz.map((v) => v * Math.max(0, lit)); see = clamp(gap / (px * 1.5)); }
      else if (done && core) q = core(x, y, past, lit);
      else if (done) q = lit < 0 ? inner : quartz.map((v, c) => mix(v * lit, inner[c], 0.18 + 0.5 * clamp(past / heart)));
      else {
        // The dark inside, a little lighter toward the lower right where light lands.
        const pit = 0.16 + 0.22 * smooth(-0.35, 0.5, x + y);
        q = lit < 0 ? deep.map((v) => v * pit) : quartz.map((v, c) => mix(v, deep[c], 0.1 + 0.78 * clamp(past / 0.2)) * lit * 0.8 + deep[c] * pit * 0.6);
      }
      // A thin shadow where the crystals leave the last band.
      const seam = ring ? 1 : 1 - (done ? 0.22 : 0.4) * smooth(0.03, 0, past);
      R = mix(R, q[0] * seam, k); G = mix(G, q[1] * seam, k); B = mix(B, q[2] * seam, k); A *= mix(1, see, k);
    }
    data[o] = out(R); data[o + 1] = out(G); data[o + 2] = out(B); data[o + 3] = A * 255;
  }
  return image;
}

const scratch = document.createElement('canvas');
function put(c, N, image, on = scratch) {
  if (on.width !== N) on.width = on.height = N;
  on.getContext('2d').putImageData(image, 0, 0);
  c.drawImage(on, -N / 2, -N / 2);
}

// The stone around the clock grows about once a second for as long as you
// focus, so only the newest band and the crystals on it are painted again.
const SHELVES = 1024;
let live = { key: '' };
function shelve({ depth }) {
  const from = new Uint32Array(SHELVES + 2); // where each shelf starts
  const shelf = (t) => Math.min(SHELVES - 1, (t * SHELVES) | 0);
  for (const t of depth) if (t >= 0) from[shelf(t) + 2] += 1;
  for (let i = 2; i < from.length; i++) from[i] += from[i - 1];
  const all = new Uint32Array(from[SHELVES + 1]);
  depth.forEach((t, i) => { if (t >= 0) all[from[shelf(t) + 1]++] = i; });
  return (a, b) => all.subarray(from[Math.max(0, shelf(a))], from[Math.min(SHELVES, shelf(b) + 1)]);
}
function grow(c, r, look, minutes, ring) {
  const name = NAMES[kindOf(look.seed, look.at)];
  const key = `${name}|${look.seed}|${Math.round(r)}|${Math.round(minutes)}|${ring}`;
  const stop = mix(0.03, 1 - ring, look.progress);
  if (live.key !== key || stop < live.stop) {
    const f = live.key === key ? live.f : slice(STONES[name], look.seed, r, minutes, ring);
    live = { key, f, between: shelve(f), image: new ImageData(f.N, f.N), canvas: document.createElement('canvas'), stop: 0 };
  }
  const { f, between, image, canvas } = live;
  paint(f, image, { progress: look.progress, ring, list: between(Math.max(0, live.stop - 0.01), Math.min(1, stop + 0.06)) });
  live.stop = stop;
  put(c, f.N, image, canvas);
}
export const agate = {
  unique: true,
  faces: () => NAMES.length,
  faceOf: kindOf, // the names and facts in the theme are in the same order
  draw(c, r, style, kind, look) {
    const minutes = (look.live && look.progress > 0 ? look.minutes / look.progress : look.minutes) || 25;
    if (look.live) {
      // In a low window the ring is a little smaller and thinner, so it stays
      // clear of the button below it and the ones inside it.
      const low = clamp((290 - r / (devicePixelRatio || 1)) / 90);
      grow(c, r * (1 - 0.07 * low), look, minutes, mix(style.ring || 0.66, 0.86, low));
      return;
    }
    // Small ones are drawn larger and scaled down, so hearts stay round and patterns stay clear.
    const stone = FINDS[style.stone] || STONES[NAMES[kindOf(look.seed, look.at)]];
    const up = r < (stone.make ? 40 : 16) ? 2 : 1;
    const f = slice(stone, look.seed, r * up, minutes, 0, kind === 'done' ? undefined : hollow(look.progress));
    const image = paint(f, new ImageData(f.N, f.N), { progress: look.progress, done: kind === 'done', mute: kind === 'done' ? 0 : style.mute ?? 0.5 });
    if (up === 1) { put(c, f.N, image); return; }
    c.save(); c.scale(1 / up, 1 / up); c.imageSmoothingQuality = 'high'; put(c, f.N, image); c.restore();
  },
};
