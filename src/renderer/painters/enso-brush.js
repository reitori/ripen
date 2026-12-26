/*
 * enso-brush.js: draws brush-painted enso circles from a seed.
 *
 * No dependencies. Runs in a browser, a Web Worker, an Electron renderer or Node.
 * The same seed always gives the same circle, at any size and any progress.
 *
 * How it works
 *   1. The seed picks a "hand": where the brush lands, how round the circle is,
 *      how wide the brush is, how much ink it carries and how fast it dries.
 *   2. A strip of ink is simulated in stroke space (distance along the stroke by
 *      position across the brush). Each lane is a tuft of bristles with its own
 *      contact height. As the brush dries, the low tufts lose the paper first,
 *      which leaves the long white streaks known as hakuhitsu, "flying white".
 *   3. Every pixel is mapped back into stroke space, and the paper's grain decides
 *      whether a nearly dry tuft leaves ink there.
 *
 * Finished and unfinished circles share one broad, black stroke. A finished circle runs
 * over its own start. An unfinished one always leaves about a quarter of the circle open.
 */

const TAU = Math.PI * 2;

// ---------------------------------------------------------------- helpers

/** Turns any string or number into a 32-bit integer. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

/** Small seeded random generator (mulberry32). */
function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lattice(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise, 0 to 1. */
function noise2(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = lattice(ix, iy, seed);
  const b = lattice(ix + 1, iy, seed);
  const c = lattice(ix, iy + 1, seed);
  const d = lattice(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const mix = (a, b, t) => a + (b - a) * t;
function smoothstep(lo, hi, x) {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

// ------------------------------------------------------------ paper grain

const GRAIN = 512;
let grainTile = null;

/** Tileable washi tooth: fine grain plus a few long fibres. Built once. */
function getGrain() {
  if (grainTile) return grainTile;
  const tile = new Float32Array(GRAIN * GRAIN);
  const octave = (cells, weight, seed) => {
    const k = cells / GRAIN;
    for (let y = 0; y < GRAIN; y++) {
      const gy = y * k;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < GRAIN; x++) {
        const gx = x * k;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const a = lattice(x0 % cells, y0 % cells, seed);
        const b = lattice((x0 + 1) % cells, y0 % cells, seed);
        const c = lattice(x0 % cells, (y0 + 1) % cells, seed);
        const d = lattice((x0 + 1) % cells, (y0 + 1) % cells, seed);
        tile[y * GRAIN + x] += weight * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
  };
  octave(256, 0.42, 11);
  octave(128, 0.34, 23);
  octave(48, 0.24, 37);
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of tile) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < tile.length; i++) tile[i] = (tile[i] - lo) / (hi - lo);
  grainTile = tile;
  return tile;
}

function sampleGrain(tile, x, y) {
  const ix = x | 0;
  const iy = y | 0;
  const fx = x - ix;
  const fy = y - iy;
  const last = GRAIN - 1;
  const top = (iy & last) * GRAIN;
  const low = ((iy + 1) & last) * GRAIN;
  const left = ix & last;
  const right = (ix + 1) & last;
  const a = tile[top + left];
  const c = tile[low + left];
  const upper = a + (tile[top + right] - a) * fx;
  return upper + (c + (tile[low + right] - c) * fx - upper) * fy;
}

// --------------------------------------------------------------- the hand

/**
 * Everything the seed decides about one circle. `radiusPx` only matters for small
 * drawings: like small print, they get a wider stroke and fewer, bolder streaks.
 */
export function describeEnso(seed, radiusPx = 300) {
  const s = hashSeed(seed);
  const rnd = makeRandom(s);
  const between = (a, b) => a + (b - a) * rnd();
  const small = 1 - smoothstep(14, 110, radiusPx);

  const bold = rnd();
  const thirsty = rnd();
  const early = rnd();
  return {
    seed: s,
    small,
    start: between(0.5, 0.82) * Math.PI, // canvas angle: lands at the lower left, then runs clockwise
    sweep: between(1.07, 1.15) * TAU, // a finished stroke runs a little past its start
    width: mix(0.36, 0.52, bold) * (1 + 0.1 * small),
    oval: between(0.006, 0.03),
    ovalAt: rnd() * Math.PI,
    lean: between(0.0, 0.028),
    leanAt: rnd() * TAU,
    drift: between(-0.15, -0.05), // the end lands inside the start, which peeks out behind it
    wobbleSeed: (s ^ 0x5bd1e995) | 0,
    bristleSeed: (s ^ 0x1b873593) | 0,
    pressurePhase: rnd() * TAU,
    pressure: between(0.04, 0.12),
    press: between(0.08, 0.2),
    wet: mix(0.16, 0.42, early) * TAU, // how far the brush runs before it starts to dry
    thirst: mix(0.02, 0.2, thirsty) * (1 - 0.5 * small),
    slant: between(-0.25, 0.75), // which side of the brush touches first
    head: between(0.8, 1.35),
    tail: between(0.35, 0.6),
    tone: 1,
    grainX: Math.floor(rnd() * GRAIN),
    grainY: Math.floor(rnd() * GRAIN),
    drops: Math.floor(between(0, 8) * (1 - small)),
    dropSeed: (s ^ 0x7f4a7c15) >>> 0,
    thin: 0.02, // how much the middle of a wet stroke pales
    rough: between(0.05, 0.085), // how much the hand shakes
    rim: between(0.5, 1.15) * (1 - 0.45 * small), // how far the edges of the brush run dry before its middle
    rimSide: between(-0.75, 0.9), // toward 1 the outer edge dries first, toward -1 the inner one
  };
}

/** Radius of the brush's path, 1 being the ideal circle. */
function pathRadius(h, along) {
  const angle = h.start + along;
  return (
    1 +
    h.oval * Math.cos(2 * (angle - h.ovalAt)) +
    h.lean * Math.cos(angle - h.leanAt) +
    h.drift * (along / TAU - 0.4) +
    (noise2(along * 0.9 + 40, 3.7, h.wobbleSeed) - 0.5) * h.rough
  );
}

/** Half the stroke's width, as a share of the radius. */
function halfWidth(h, along, end, tail) {
  const s = Math.max(along, 0);
  const press = 1 + h.press * Math.exp(-((s - 0.3) ** 2) / 0.36); // the brush lands and swells
  const sway = 1 + h.pressure * Math.sin(s * 1.15 + h.pressurePhase);
  const quiver = 1 + (noise2(s * 2.2, 9.1, h.wobbleSeed) - 0.5) * 3 * h.rough;
  const thin = 1 - 0.2 * smoothstep(0.35 * TAU, TAU, s);
  const lift = 1 - 0.34 * smoothstep(end - tail * 0.9, end, s);
  return 0.5 * h.width * press * sway * quiver * thin * lift;
}

// ------------------------------------------------------- ink in the brush

const FROM = -0.6; // stroke space starts a little before the brush lands
const STEP = 1 / 14; // rows per radian; the ink changes slowly along the stroke
const SPREAD = 1.25; // the strip is wider than the brush, to leave room for stray hairs

const dryingAt = (h, along) => smoothstep(h.wet * 0.35, h.wet + 0.72 * TAU, along) ** 0.8;

/** How firmly one tuft of bristles presses: broad clumps, then finer and finer hairs. */
function tuftAt(h, across, along) {
  const seed = h.bristleSeed;
  const u = across * 0.5 + 0.5;
  const fine = 1 - 0.8 * h.small;
  let tuft = 0.5 * noise2(u * 5, along * 0.32, seed) + 0.34 * noise2(u * 15 + 7, along * 0.42, seed + 1);
  if (fine > 0.25) {
    tuft += 0.24 * fine * noise2(u * 44 + 13, along * 0.6, seed + 2);
    tuft += 0.16 * fine * noise2(u * 118 + 29, along * 0.9, seed + 3);
  } else tuft += 0.2 * fine;
  return 1.75 * (tuft / (0.84 + 0.4 * fine) - 0.5) + 0.32;
}

/** Keeps most bristles on the paper all the way round, so a finished circle always closes. */
function thirstLimit(h) {
  let limit = Infinity;
  for (const [share, kept] of [[0.5, 0.74], [0.65, 0.7], [0.8, 0.7], [0.92, 0.72], [1, 0.76]]) {
    const along = share * TAU;
    const tufts = [];
    for (let v = -0.85; v <= 0.86; v += 0.05) tufts.push(tuftAt(h, v, along));
    tufts.sort((a, b) => b - a);
    const tuft = tufts[Math.floor(tufts.length * (kept + 0.12 * h.small))];
    const leaving = Math.max(0, (along - (h.sweep - h.tail)) / h.tail);
    limit = Math.min(limit, (tuft + 0.34 - 0.95 * leaving ** 2.1) / dryingAt(h, along) - 0.34);
  }
  return limit;
}

/**
 * Ink margin for every point of the stroke: above 0 the paper takes ink, below 0
 * it stays bare. Rows run along the stroke, columns across the brush. Rows sit at
 * fixed distances, so a growing stroke never changes what is already painted.
 */
function inkStrip(h, end, tail, cols) {
  const rows = Math.ceil((end + 0.4 - FROM) / STEP) + 2;
  const strip = new Float32Array(rows * cols);
  const thirst = Math.min(h.thirst, thirstLimit(h));

  for (let i = 0; i < rows; i++) {
    const along = FROM + i * STEP;
    // How dry the brush is: solid at first, then streaky, ragged as it leaves the paper.
    const drying = dryingAt(h, along);
    const rim = h.rim * drying * (0.35 + 1.3 * noise2(along * 0.8 + 11, 33.1, h.wobbleSeed));
    const breath = (noise2(along * 1.7, 21.3, h.wobbleSeed) - 0.5) * 0.12;
    const leaving = clamp((along - (end - tail)) / tail, 0, 1.6);
    const dry = -0.34 + (thirst + 0.34) * drying + breath * drying + 0.95 * leaving ** 2.1;

    for (let j = 0; j < cols; j++) {
      const across = ((j / (cols - 1)) * 2 - 1) * SPREAD;
      const reach = Math.abs(across);
      const edge = 2.6 * Math.max(0, reach - 0.8) ** 1.35 + 0.1 * reach ** 4 * drying;
      const fray = rim && rim * Math.max(0, reach - 0.42) ** 1.4 * (1 + h.rimSide * Math.sign(across));
      strip[i * cols + j] = tuftAt(h, across, along) - dry - edge - fray;
    }
  }
  return { strip, rows };
}

/**
 * Where the brush first touches down: a blunt, slightly slanted oval. Returns the
 * ink margin there. `ahead` is the distance along the stroke in half-widths.
 */
function landing(h, ahead, across) {
  const back = h.head * 0.55 - (ahead + h.slant * across * 0.55);
  if (back <= 0) return 1;
  const ragged = (noise2(across * 2.2 + 9, 5.2, h.bristleSeed + 4) - 0.5) * 0.22 + (noise2(across * 8 + 3, 8.8, h.bristleSeed + 5) - 0.5) * 0.05;
  const far = back / (h.head * (1 + ragged));
  // The oval opens out toward the body of the stroke, so the two meet without a corner.
  const breadth = 1.04 + 0.22 * Math.max(0, 1 - far) ** 2;
  return (1 - (far ** 2.3 + Math.abs(across / breadth) ** 2.6) ** 0.4) * 1.5;
}

// -------------------------------------------------------------- rendering

/**
 * Works out how much ink lands on each pixel of a square, 0 to 1.
 *
 *   seed      anything stable, such as the session's id
 *   progress  0 to 1, how much of the circle to draw; only 1 closes it
 *   size      width and height of the square in pixels
 *   radius    radius of the circle in pixels, measured to the outer edge of the stroke
 *   window    optional [from, to] in radians along the stroke, to paint only part of it
 *   widest    optional limit on the stroke's width, as a share of the radius (a finished circle's is 0.36 to 0.57)
 *   live      true while the circle is still growing, so it may close before it is finished
 */
export function inkMap({ seed, progress = 1, size, radius = size * 0.46, window = null, live = false, widest = Infinity }) {
  // Small drawings are painted larger and averaged down, so hairlines stay smooth.
  const over = radius >= 260 ? 1 : radius >= 30 ? 2 : radius >= 14 ? 3 : 4;
  const px = size * over;
  const h = describeEnso(seed, radius);
  h.width = Math.min(h.width, widest);
  const end = strokeEnd(h, progress, live);
  const tail = tailLength(h, end);
  const reach = reachOf(h);
  const scale = (radius * over) / (1 + reach);

  const cols = clamp(Math.ceil(scale * h.width * 1.6), 40, 420);
  const { strip, rows } = inkStrip(h, end, tail, cols);
  const grain = getGrain();
  const grainStep = clamp(360 / scale, 0.5, 2.2);
  const to = end + 0.35;

  // Per-row geometry, so the pixel loop only interpolates.
  const path = new Float32Array(rows);
  const half = new Float32Array(rows);
  const wetness = new Float32Array(rows);
  for (let i = 0; i < rows; i++) {
    const along = FROM + i * STEP;
    path[i] = pathRadius(h, along);
    half[i] = halfWidth(h, along, end, tail);
    wetness[i] = 1 - smoothstep(0, h.wet + 0.35 * TAU, along);
  }

  const mid = px / 2;
  const big = new Float32Array(px * px);
  const inner = Math.max(0, (1 - reach * 1.25) * scale) ** 2;
  const outer = ((1 + reach * 1.25) * scale) ** 2;
  const soft = clamp(1.4 / (scale * h.width * 0.5), 0.02, 0.09);

  const [x0, y0, x1, y1] = window ? sectorBox(h, window, mid, (1 - reach * 1.25) * scale, (1 + reach * 1.25) * scale, px) : [0, 0, px, px];
  for (let y = y0; y < y1; y++) {
    const dy = y + 0.5 - mid;
    for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - mid;
      const d2 = dx * dx + dy * dy;
      if (d2 < inner || d2 > outer) continue;
      const dist = Math.sqrt(d2) / scale;
      let along = Math.atan2(dy, dx) - h.start;
      along -= Math.floor((along - FROM) / TAU) * TAU;
      let bare = 1;
      for (; along < to; along += TAU) {
        if (window && (along < window[0] || along >= window[1])) continue;
        const r = (along - FROM) / STEP;
        const i = r | 0;
        const fr = r - i;
        const halfHere = half[i] + (half[i + 1] - half[i]) * fr;
        const across = (dist - (path[i] + (path[i + 1] - path[i]) * fr)) / halfHere;
        if (across < -1.24 || across > 1.24) continue;
        const c = ((across / SPREAD) * 0.5 + 0.5) * (cols - 1);
        const j = c | 0;
        const fc = c - j;
        const k = i * cols + j;
        const top = strip[k] + (strip[k + 1] - strip[k]) * fc;
        const low = strip[k + cols] + (strip[k + cols + 1] - strip[k + cols]) * fc;
        let margin = top + (low - top) * fr;
        if (along < 0.45) margin = Math.min(margin, landing(h, along / halfHere, across));
        if (margin < -0.4) continue;

        const tooth = sampleGrain(grain, x * grainStep + h.grainX, y * grainStep + h.grainY) - 0.5;
        const wet = wetness[i];
        let a = smoothstep(-soft, soft + 0.02, margin + tooth * (0.34 - 0.24 * wet));
        // Wet ink pools a little toward its edges and thins where the brush moves fast.
        const body = h.tone - 0.1 * (1 - wet) * smoothstep(0.35, 0.02, margin) - h.thin * wet * smoothstep(0.1, 0.7, margin);
        a = a * body + 0.08 * wet * smoothstep(-0.26, 0.02, margin) * (1 - a);
        bare *= 1 - a;
      }
      big[y * px + x] = 1 - bare;
    }
  }
  if (h.drops) splash(h, big, px, scale, mid, end, window);
  if (over === 1) return big;

  const out = new Float32Array(size * size);
  const share = 1 / (over * over);
  for (let y = 0; y < px; y++) {
    const oy = ((y / over) | 0) * size;
    for (let x = 0; x < px; x++) {
      const v = big[y * px + x];
      if (v) out[oy + ((x / over) | 0)] += v * share;
    }
  }
  return out;
}

/** The smallest box that holds one stretch of the ring, so a growing stroke redraws little. */
function sectorBox(h, [from, to], mid, inner, outer, px) {
  const box = [px, px, 0, 0];
  const first = Math.max(from, FROM);
  const last = Math.min(to, h.sweep + 0.4);
  for (let along = first; along < last + 0.05; along += 0.05) {
    const angle = h.start + Math.min(along, last);
    for (const reach of [Math.max(0, inner), outer]) {
      const x = mid + Math.cos(angle) * reach;
      const y = mid + Math.sin(angle) * reach;
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
  }
  return [Math.max(0, Math.floor(box[0]) - 2), Math.max(0, Math.floor(box[1]) - 2), Math.min(px, Math.ceil(box[2]) + 2), Math.min(px, Math.ceil(box[3]) + 2)];
}

/** How far the finished stroke reaches beyond the ideal circle. */
function reachOf(h) {
  let reach = 0;
  for (let along = 0; along <= h.sweep; along += 0.1) {
    reach = Math.max(reach, pathRadius(h, along) - 1 + halfWidth(h, along, h.sweep, h.tail));
  }
  return reach;
}

const TRUE_UP_TO = 0.55; // up to here, the share painted is exactly the share of time focused
const WIDEST_ARC = 0.74; // the most of a turn an unfinished circle covers, however late it stopped

/** Where the brush leaves the paper. A finished circle closes; an unfinished one keeps an opening you can't miss. */
function strokeEnd(h, progress, live) {
  if (live) return clamp(progress, 0.006, 1) * h.sweep;
  if (progress >= 1) return h.sweep;
  const late = Math.max(0, progress - TRUE_UP_TO) / (1 - TRUE_UP_TO);
  return (clamp(progress, 0.03, TRUE_UP_TO) + late * (WIDEST_ARC - TRUE_UP_TO)) * TAU;
}
function tailLength(h, end) {
  return Math.min(h.tail, end * 0.6);
}

/** Everything before this point stays the same however far the stroke still has to go. */
export function settledUpTo(seed, radius, progress) {
  const h = describeEnso(seed, radius);
  const end = strokeEnd(h, progress, true);
  // Whole rows only, because each pixel blends two of them.
  return FROM + Math.floor((end - tailLength(h, end) - FROM) / STEP) * STEP;
}

/** The same as `inkMap`, as RGBA pixels ready for `new ImageData(data, width, height)`. */
export function renderEnso({ ink = [24, 22, 20], strength = 1, ...options }) {
  const map = inkMap(options);
  const data = new Uint8ClampedArray(map.length * 4);
  for (let i = 0, k = 0; i < map.length; i++, k += 4) {
    data[k] = ink[0];
    data[k + 1] = ink[1];
    data[k + 2] = ink[2];
    data[k + 3] = map[i] * strength * 255 + 0.5;
  }
  return { width: options.size, height: options.size, data };
}

/** A few drops thrown off as the brush lands and turns. */
function splash(h, field, px, scale, mid, end, window) {
  const rnd = makeRandom(h.dropSeed);
  for (let n = 0; n < h.drops; n++) {
    const along = rnd() ** 1.6 * h.sweep * 0.9;
    const outside = rnd() < 0.72 ? 1 : -1;
    const away = h.width * (0.62 + rnd() ** 2 * 0.6) * outside;
    const size = (0.0035 + 0.014 * rnd() ** 4) * scale;
    const stretch = 1 + rnd() * 0.9;
    if (along > end || (window && (along < window[0] || along >= window[1]))) continue;
    const angle = h.start + along;
    const cx = mid + Math.cos(angle) * (1 + away) * scale;
    const cy = mid + Math.sin(angle) * (1 + away) * scale;
    const tx = -Math.sin(angle);
    const ty = Math.cos(angle);
    const box = Math.ceil(size * stretch + 2);
    for (let y = Math.max(0, Math.floor(cy - box)); y <= Math.min(px - 1, cy + box); y++) {
      for (let x = Math.max(0, Math.floor(cx - box)); x <= Math.min(px - 1, cx + box); x++) {
        const ox = x + 0.5 - cx;
        const oy = y + 0.5 - cy;
        const t = (ox * tx + oy * ty) / stretch;
        const u = ox * ty - oy * tx;
        const a = smoothstep(size + 0.7, size - 0.7, Math.hypot(t, u)) * 0.92;
        const k = y * px + x;
        field[k] = 1 - (1 - field[k]) * (1 - a);
      }
    }
  }
}
