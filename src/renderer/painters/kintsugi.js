// Broken tea bowls, mended with gold. The theme supplies a picture of each
// whole bowl; the breaks, the loose pieces and the gold are worked out here
// from the session's seed, so a session always breaks the same way.
// While it runs, the pieces drift together one after another, from the foot
// up, and gold follows along each crack. One that was given up keeps its gaps,
// and a piece of its rim is lost.
import { picturesFor } from '../theme.js';
import { cell, clamp, mix, random, smooth } from './stone-math.js';

const FILL = 1.14; // half the picture's size, in radii
const BOX = 1.15; // how far outside the picture the pieces reach
const CELLS = 26; // the outline of a bowl, coarsely, to weigh its pieces

// ---- How a bowl breaks ----------------------------------------------------
// Everything here is in shares of the picture, from 0 to 1.

/** The near edge of the rim. `lip` is [left x, right x, left y, right y, depth]. */
function lipLine([x0, x1, y0, y1, depth]) {
  return Array.from({ length: 25 }, (_, i) => {
    const u = (1 - Math.cos((i / 24) * Math.PI)) / 2;
    return [mix(x0, x1, u), mix(y0, y1, u) + depth * Math.sin((i / 24) * Math.PI)];
  });
}
const within = (poly, x, y) => {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i]; const [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on;
};
/** Where the step from a to b leaves the piece, as [point, edge], or null. */
function leaves(poly, a, b) {
  let best = null; let first = 2;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]; const q = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0]; const dy = b[1] - a[1]; const ex = q[0] - p[0]; const ey = q[1] - p[1];
    const n = dx * ey - dy * ex;
    if (Math.abs(n) < 1e-12) continue;
    const t = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / n; const u = ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / n;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < first) { first = t; best = [[a[0] + dx * t, a[1] + dy * t], i]; }
  }
  return best;
}
/** A crack that wanders from a point until it meets an edge. */
function crack(poly, from, angle, r) {
  const path = [from]; let a = angle; let bend = 0; let at = from;
  for (let i = 0; i < 160; i++) {
    bend = bend * 0.7 + (r() - 0.5) * 0.09; a += bend + (r() < 0.12 ? (r() - 0.5) * 0.7 : 0);
    const next = [at[0] + Math.cos(a) * 0.017 + (r() - 0.5) * 0.007, at[1] + Math.sin(a) * 0.017 + (r() - 0.5) * 0.007];
    const out = i > 0 && leaves(poly, at, next);
    if (out) { path.push(out[0]); return { path, edge: out[1] }; }
    if (i === 0 && !within(poly, next[0], next[1])) return null;
    path.push(next); at = next;
  }
  return null;
}
/** Which edge a point lies on. */
function edgeOf(poly, [x, y]) {
  let best = 0; let near = Infinity;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]; const ex = q[0] - p[0]; const ey = q[1] - p[1];
    const t = clamp(((x - p[0]) * ex + (y - p[1]) * ey) / (ex * ex + ey * ey || 1));
    const d = Math.hypot(p[0] + ex * t - x, p[1] + ey * t - y);
    if (d < near) { near = d; best = i; }
  });
  return best;
}
/** Cut a piece in two along a path between two of its edges. */
function cut(poly, path) {
  const a = edgeOf(poly, path[0]); const b = edgeOf(poly, path.at(-1));
  const walk = (from, to) => { const list = []; for (let i = (from + 1) % poly.length; ; i = (i + 1) % poly.length) { list.push(poly[i]); if (i === to) return list; } };
  if (a === b) return null;
  return [[...path, ...walk(b, a)], [...[...path].reverse(), ...walk(a, b)]];
}

/** The outline of each picture as a coarse grid of the points that are on the bowl. */
const outlines = new WeakMap();
function outlineOf(im) {
  if (!outlines.has(im)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = CELLS;
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.drawImage(im, 0, 0, CELLS, CELLS);
    const { data } = c.getImageData(0, 0, CELLS, CELLS); const on = [];
    for (let i = 0; i < CELLS * CELLS; i++) if (data[i * 4 + 3] > 120) on.push([((i % CELLS) + 0.5) / CELLS, (((i / CELLS) | 0) + 0.5) / CELLS]);
    outlines.set(im, on);
  }
  return outlines.get(im);
}

const heightOf = (im) => { const ys = outlineOf(im).map((q) => q[1]); return Math.max(...ys) - Math.min(...ys); };

const breaks = new Map();
/** The pieces of one bowl in the order they are joined, and the cracks between them. */
function breakUp(im, lip, seed) {
  const key = `${seed}|${lip}`;
  if (breaks.has(key)) return breaks.get(key);
  const r = random(seed ^ 0x6b17);
  const on = outlineOf(im); const all = on.length || 1;
  const line = lipLine(lip); const low = Math.max(...on.map((p) => p[1]));
  const wall = [...line, [BOX, lip[3]], [BOX, BOX], [1 - BOX, BOX], [1 - BOX, lip[2]]];
  const inside = [...line, [BOX, lip[3]], [BOX, 1 - BOX], [1 - BOX, 1 - BOX], [1 - BOX, lip[2]]];
  const known = new Map();
  const weigh = (poly) => { if (!known.has(poly)) known.set(poly, measure(poly)); return known.get(poly); };
  const measure = (poly) => {
    let n = 0; let x = 0; let y = 0; let xx = 0; let yy = 0; let xy = 0;
    for (const [a, b] of on) if (within(poly, a, b)) { n += 1; x += a; y += b; xx += a * a; yy += b * b; xy += a * b; }
    if (!n) return { area: 0, x: 0.5, y: 0.5, long: 9 };
    x /= n; y /= n; xx = xx / n - x * x; yy = yy / n - y * y; xy = xy / n - x * y;
    const m = (xx + yy) / 2; const d = Math.hypot((xx - yy) / 2, xy);
    return { area: n / all, x, y, long: Math.sqrt((m + d) / Math.max(1e-6, m - d)) }; // how drawn out it is
  };
  const paths = []; // the wall's cracks first, then those of the inside
  const split = (list, poly, path, least, slim = 2.7) => {
    const two = path && cut(poly, path);
    if (!two || two.map(weigh).some((p) => p.area < least || p.long > slim)) return false;
    list.splice(list.indexOf(poly), 1, ...two); paths.push(path); return true;
  };
  // The wall breaks from one blow: cracks run out from it, and later ones stop at those.
  const walls = [wall];
  const mid = (lip[2] + lip[3]) / 2 + lip[4];
  for (let go = 0; go < 14 && walls.length < 3; go++) {
    walls.splice(0, walls.length, wall); paths.length = 0;
    const hit = [0.5 + (r() - 0.5) * 0.34, mix(mid, low, 0.24 + r() * 0.34)];
    const rays = 3 + Math.floor(r() * 2.4); const turn = r() * 7;
    const angles = Array.from({ length: rays }, (_, i) => turn + ((i + (r() - 0.5) * 0.5) / rays) * Math.PI * 2);
    const one = crack(wall, hit, angles[0], r); const two = crack(wall, hit, angles[1], r);
    if (!one || !two || !split(walls, wall, [...one.path.reverse(), ...two.path.slice(1)], 0.07)) continue;
    for (const a of angles.slice(2)) {
      const home = walls.find((p) => within(p, hit[0] + Math.cos(a) * 0.012, hit[1] + Math.sin(a) * 0.012));
      if (home) split(walls, home, crack(home, hit, a, r)?.path, 0.05);
    }
  }
  const want = 5 + Math.floor(r() * 3);
  for (let go = 0; go < 30 && walls.length < want; go++) {
    const big = walls.map((p) => [weigh(p).area, p]).sort((a, b) => b[0] - a[0])[go % 3 === 2 && walls.length > 2 ? 1 : 0][1];
    const seen = big.filter((p) => p[0] > 0.04 && p[0] < 0.96 && p[1] < low && p[1] > 0);
    if (!seen.length) continue;
    const from = seen[Math.floor(r() * seen.length)]; const c = weigh(big);
    split(walls, big, crack(big, from, Math.atan2(c.y - from[1], c.x - from[0]) + (r() - 0.5) * 0.9, r)?.path, 0.045);
  }
  const count = paths.length;
  // What shows of the inside is the far wall. It has cracks of its own.
  const insides = [inside]; const room = weigh(inside).area;
  for (let go = 0; go < 8 && room > 0.05 && insides.length < (room > 0.14 ? 3 : 2); go++) {
    const big = insides.map((p) => [weigh(p).area, p]).sort((a, b) => b[0] - a[0])[0][1];
    const from = line[6 + Math.floor(r() * 13)];
    split(insides, big, crack(big, from, -Math.PI / 2 + (r() - 0.5) * 1.3, r)?.path, room * 0.22, 99);
  }

  const pieces = [...walls.map((poly) => ({ poly, wall: true, ...weigh(poly) })), ...insides.map((poly) => ({ poly, wall: false, ...weigh(poly) }))];
  const rim = (p) => p.wall && p.poly.some(([x, y]) => line.some((l) => Math.abs(l[0] - x) < 1e-9 && Math.abs(l[1] - y) < 1e-9));
  const outer = pieces.filter((p) => p.wall).sort((a, b) => b.y - a.y);
  // The foot stays where it is, and a good-sized piece of the rim comes last.
  const last = outer.slice(1).filter(rim).sort((a, b) => Math.abs(a.x - 0.5) - b.area * 2 - (Math.abs(b.x - 0.5) - a.area * 2))[0] || outer.at(-1);
  const order = outer.filter((p) => p !== last);
  order.splice(Math.min(2, order.length), 0, ...pieces.filter((p) => !p.wall));
  order.push(last);
  order.forEach((p) => {
    const dx = p.x - 0.5; const dy = p.y - (mid + low) / 2; const d = Math.hypot(dx, dy * 1.4) || 1;
    p.away = [(dx / d) * (0.8 + r() * 0.5), p.wall ? (dy * 1.4) / d : -0.8 - r() * 0.4]; p.tilt = (r() - 0.5) * 0.5;
  });

  // Each crack belongs to the two pieces beside it, and is sealed once both are in place.
  const seams = [];
  paths.forEach((path, at) => {
    let open = null;
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1]; const [x1, y1] = path[i]; const d = Math.hypot(x1 - x0, y1 - y0) || 1;
      const nx = (-(y1 - y0) / d) * 0.004; const ny = ((x1 - x0) / d) * 0.004; const mx = (x0 + x1) / 2; const my = (y0 + y1) / 2;
      const [a, b] = [1, -1].map((s) => order.findIndex((p) => within(p.poly, mx + nx * s, my + ny * s)));
      const key = `${Math.min(a, b)}|${Math.max(a, b)}`;
      if (open?.key !== key) { open = { key, wall: at < count, after: Math.max(a, b), points: [path[i - 1]], length: 0 }; seams.push(open); }
      open.points.push(path[i]);
      if (on.some((p) => Math.abs(p[0] - mx) < 0.03 && Math.abs(p[1] - my) < 0.03)) open.length += d;
    }
  });
  const total = seams.reduce((n, s) => n + s.length, 0) || 1;
  let done = 0;
  order.forEach((p, i) => { p.lands = done / total; for (const s of seams) if (s.after === i) { s.from = done / total; done += s.length; s.to = done / total; } });
  // Often a chip beside a crack was lost and is filled with gold.
  const ends = seams.flatMap((s) => [s.points, [...s.points].reverse()].map((points) => ({ s, points }))).filter(({ points }) => {
    const [x, y] = points[0]; return points.length > 5 && points[3][1] > y && x > 0.1 && x < 0.9 && line.some((l, i) => i && x >= line[i - 1][0] && x <= l[0] && Math.abs(mix(line[i - 1][1], l[1], (x - line[i - 1][0]) / (l[0] - line[i - 1][0] || 1)) - y) < 0.004);
  });
  const chips = ends.filter(() => r() < 0.5).slice(0, 2).map((e) => ({ ...e, size: 0.028 + r() * 0.035, lean: (r() - 0.5) * 0.8 }));
  // Now and then one piece comes from another bowl. Menders call that yobitsugi.
  const loan = r() < 0.11 ? order.findIndex((p, i) => i > 0 && p.wall && p !== last && p.area > 0.08) : -1;
  const found = { pieces: order, seams, chips, wall, inside, loan };
  if (breaks.size > 600) breaks.clear();
  breaks.set(key, found);
  return found;
}

// ---- Gold ------------------------------------------------------------------
// All the gold on a bowl is one flat shape first, so cracks run into each other
// without a joint. Its surface and its raised edge are added to the whole shape.

/** One crack as a ribbon of uneven width. `share` is how much of it has been filled. */
function seam(c, points, share, wide, seed) {
  const r = random(seed); const n = points.length - 1; const end = n * Math.min(1, share);
  const list = []; let swell = r();
  for (let i = 0; i <= n && i < end + 1; i++) {
    const t = Math.min(end, i); const k = Math.min(n - 1, t | 0);
    swell = mix(swell, r() ** 1.5, 0.42);
    const pool = Math.max(0, 1 - Math.min(t, n - t) / 2.4) ** 2;
    list.push([mix(points[k][0], points[k + 1][0], t - k), mix(points[k][1], points[k + 1][1], t - k), (wide / 2) * (0.5 + swell * 1.15 + pool * 0.5)]);
  }
  if (list.length < 2) return;
  const sides = [[], []];
  list.forEach(([x, y, w], i) => {
    const p = list[Math.max(0, i - 1)]; const q = list[Math.min(list.length - 1, i + 1)]; const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const nx = -(q[1] - p[1]) / d; const ny = (q[0] - p[0]) / d; const off = (r() - 0.5) * 0.3;
    sides[0].push([x + nx * w * (1 + off), y + ny * w * (1 + off)]); sides[1].unshift([x - nx * w * (1 - off), y - ny * w * (1 - off)]);
  });
  const all = [...sides[0], ...sides[1]]; const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  c.beginPath(); c.moveTo(...mid(all.at(-1), all[0]));
  all.forEach((p, i) => c.quadraticCurveTo(...p, ...mid(p, all[(i + 1) % all.length])));
  c.fill();
  for (const [x, y, w] of [list[0], list.at(-1)]) { c.beginPath(); c.arc(x, y, w * 0.95, 0, 7); c.fill(); }
}
/** A chip that was lost from the rim, beside a crack. */
function chip(c, points, s, { size, lean }) {
  const to = (p) => [(p[0] - 0.5) * 2 * s, (p[1] - 0.5) * 2 * s];
  const [x, y] = to(points[0]); const [tx, ty] = to(points[Math.min(points.length - 1, Math.ceil((size * 1.6) / 0.017))]); const w = size * 2 * s;
  c.beginPath(); c.moveTo(x - w * (0.9 + lean * 0.6), y - w * 0.5); c.lineTo(x - w * (0.8 + lean * 0.6), y + w * 0.1);
  c.bezierCurveTo(x - w * (0.6 + lean * 0.3), y + w * 0.55, tx - w * 0.35, ty - w * 0.1, tx, ty);
  c.bezierCurveTo(tx + w * 0.3, ty - w * 0.2, x + w * (0.75 - lean * 0.4), y + w * 0.75, x + w * (0.85 - lean * 0.6), y + w * 0.08);
  c.lineTo(x + w * (0.9 - lean * 0.6), y - w * 0.5); c.closePath(); c.fill();
}
// What fills the cracks. `ramp` goes from dark to bright, `light` falls across the whole bowl, `edge` is two darks and two highlights.
const METALS = {
  gold: { ramp: [[150, 96, 26], [196, 141, 48], [224, 176, 80], [243, 208, 122], [255, 236, 180]], lacquer: '#2a1108',
    light: ['rgba(255,244,206,.34)', 'rgba(255,232,170,.06)', 'rgba(110,58,8,.26)'], edge: ['#7a4408', '#5e3206', '#fff0c0', '#fffbe6'] },
  silver: { ramp: [[78, 82, 90], [128, 133, 142], [176, 181, 190], [214, 218, 225], [252, 253, 255]], lacquer: '#0d0f14',
    light: ['rgba(255,255,255,.4)', 'rgba(236,240,248,.06)', 'rgba(38,48,70,.34)'], edge: ['#3b4456', '#262d3b', '#f0f5ff', '#ffffff'] },
};
/** Burnished metal powder: slow changes of tone, and fine grain on top. */
const LEAF = 384;
const polished = new Map();
function metalLeaf(metal) {
  if (polished.has(metal)) return polished.get(metal);
  const leaf = document.createElement('canvas'); polished.set(metal, leaf); leaf.width = leaf.height = LEAF;
  const c = leaf.getContext('2d'); const px = c.createImageData(LEAF, LEAF);
  const { ramp } = METALS[metal];
  const f = Math.PI * 2 / LEAF;
  for (let i = 0; i < LEAF * LEAF; i++) {
    const x = i % LEAF; const y = (i / LEAF) | 0;
    const slow = Math.sin((x * 3 + y * 2) * f + Math.sin(y * 4 * f) * 1.3) * 0.5 + Math.sin((x * 5 - y * 6) * f + 1 + Math.sin(x * 3 * f) * 1.6) * 0.5;
    const grain = cell(x, y, 7) - 0.5; const spark = cell(x >> 1, y >> 1, 21);
    const v = clamp(0.55 + slow * 0.2 + grain * 0.13 + (spark > 0.975 ? 0.24 : spark < 0.03 ? -0.2 : 0)) * 3.999;
    const k = v | 0; for (let j = 0; j < 3; j++) px.data[i * 4 + j] = mix(ramp[k][j], ramp[k + 1][j], v - k);
    px.data[i * 4 + 3] = 255;
  }
  c.putImageData(px, 0, 0);
  return leaf;
}
/** A canvas for one part of the bowl. `f` is that part, measured from the middle of the bowl. */
const patch = (f) => { const cv = document.createElement('canvas'); cv.width = f.w; cv.height = f.h; const c = cv.getContext('2d'); c.translate(-f.x, -f.y); return [cv, c]; };
/** Turns the flat shape into raised metal on a thin dark line of lacquer. `n` is the size of the whole picture. */
function gild(c, shape, f, n, wide, seed, metal) {
  const { lacquer: under, light: [near, mid, far], edge } = METALS[metal];
  const tint = (style, dx, dy) => { // the shape in one color, less the same shape moved by dx, dy
    const [cv, g] = patch(f); g.drawImage(shape, f.x, f.y);
    if (dx || dy) { g.globalCompositeOperation = 'destination-out'; g.drawImage(shape, f.x + dx, f.y + dy); }
    g.globalCompositeOperation = 'source-in'; g.fillStyle = style; g.fillRect(f.x, f.y, f.w, f.h);
    return cv;
  };
  const put = (cv, a = 1, dx = 0, dy = 0) => { c.globalAlpha = a; c.drawImage(cv, f.x + dx, f.y + dy); c.globalAlpha = 1; };
  const lacquer = tint(under); const e = Math.max(0.7, wide * 0.13);
  for (const [x, y] of [[-1, 0], [0, -1], [1, 0.2], [0.3, 1.3]]) put(lacquer, 0.4, x * e, y * e);
  const [cv, g] = patch(f); const pattern = g.createPattern(metalLeaf(metal), 'repeat');
  pattern.setTransform(new DOMMatrix().translate(seed % LEAF, (seed >>> 9) % LEAF).scale(clamp(n / 620, 0.4, 1)));
  g.drawImage(shape, f.x, f.y); g.globalCompositeOperation = 'source-in'; g.fillStyle = pattern; g.fillRect(f.x, f.y, f.w, f.h);
  const light = g.createLinearGradient(-n * 0.35, -n * 0.35, n * 0.3, n * 0.35);
  light.addColorStop(0, near); light.addColorStop(0.5, mid); light.addColorStop(1, far);
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = light; g.fillRect(f.x, f.y, f.w, f.h);
  put(cv);
  if (wide < 3) return;
  const h = Math.max(0.6, wide * 0.1);
  put(tint(edge[0], -h * 2, -h * 2), 0.3); put(tint(edge[1], -h, -h), 0.42);
  put(tint(edge[2], h * 2, h * 2), 0.34); put(tint(edge[3], h, h), 0.62);
}
/** The gold of some cracks and chips, kept within the outline of the bowl and on its own side of the lip. */
function goldOf(im, plan, s, n, seed, metal, f, seams, chips, laid) {
  const wide = Math.max(Math.min(1.9, 0.08 * s), 0.03 * s); const [shape, g] = patch(f);
  for (const wall of [true, false]) {
    g.save(); g.beginPath(); trace(g, wall ? plan.wall : plan.inside, s); g.clip(); g.fillStyle = '#fff';
    for (const k of seams) if (k.wall === wall) seam(g, k.points.map(([x, y]) => [(x - 0.5) * 2 * s, (y - 0.5) * 2 * s]), (laid - k.from) / (k.to - k.from), wide, seed + plan.seams.indexOf(k) * 977);
    if (wall) for (const k of chips) chip(g, k.points, s, k);
    g.restore();
  }
  const [top, t] = patch(f); t.imageSmoothingQuality = 'high'; gild(t, shape, f, n, wide, seed, metal);
  t.globalCompositeOperation = 'destination-in'; t.drawImage(sized(im, s * 2), -s, -s, s * 2, s * 2);
  return top;
}

// ---- Drawing ----------------------------------------------------------------
const canvas = (n) => { const cv = document.createElement('canvas'); cv.width = cv.height = n; return cv; };
const trace = (c, poly, s) => { poly.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo']((x - 0.5) * 2 * s, (y - 0.5) * 2 * s)); c.closePath(); };
const sheet = (n) => { const cv = canvas(n); const c = cv.getContext('2d'); c.translate(n / 2, n / 2); c.imageSmoothingQuality = 'high'; return [cv, c]; };

/** A picture no larger than needed. Small ones are made from a small copy, which is much quicker. */
const copies = new WeakMap();
function sized(im, wide) {
  if (wide > 170) return im;
  if (!copies.has(im)) { const cv = canvas(256); const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, 256, 256); copies.set(im, cv); }
  return copies.get(im);
}
/** The whole bowl at one size, with a borrowed piece if it has one. */
function whole(im, others, plan, s, n, seed) {
  const [cv, c] = sheet(n); const small = sized(im, s * 2);
  c.drawImage(small, -s, -s, s * 2, s * 2);
  const p = plan.pieces[plan.loan];
  if (p && others.length > 1) {
    const at = others.indexOf(im); const other = others[(at + 1 + (seed % (others.length - 1))) % others.length];
    const on = outlineOf(other); const y = mix(Math.min(...on.map((q) => q[1])), Math.max(...on.map((q) => q[1])), 0.58); const f = 1.5;
    c.save(); c.beginPath(); trace(c, p.poly, s); c.clip();
    c.drawImage(other, ((p.x - 0.5) * 2 - f) * s, ((p.y - 0.5) * 2 - f - (y - 0.5) * 2 * f) * s, s * 2 * f, s * 2 * f);
    c.restore();
    c.globalCompositeOperation = 'destination-in'; c.drawImage(small, -s, -s, s * 2, s * 2);
  }
  return cv;
}
let live = {};
const tiny = new Map();
export const kintsugi = {
  unique: true,
  pictures: true,
  everyKind: true,
  faces: () => Math.max(1, picturesFor('done').length),
  draw(c, r, style, kind, { seed, face, progress, live: running }) {
    const all = picturesFor('done'); const id = running ? seed % kintsugi.faces() : face;
    const im = all[id];
    if (!im) return;
    const metal = METALS[style.metal] ? style.metal : 'gold';
    if (r < 15 && !running) { // a year can hold thousands, so at this size each bowl breaks in one of six ways and is kept
      const way = seed % 6; const step = kind === 'done' ? 1 : (Math.floor(progress * 5) + 0.5) / 5; const w = Math.ceil(r * 2.6); const key = `${id}|${way}|${kind}|${step}|${w}|${metal}`;
      if (tiny.get(key)?.of !== im) { const [cv, g] = sheet(w * 2); kintsugi.draw(g, r * 2, style, kind, { seed: way * 7919 + id, face, progress: step }); cv.of = im; tiny.set(key, cv); }
      c.imageSmoothingQuality = 'high'; c.drawImage(tiny.get(key), -w / 2, -w / 2, w, w);
      return;
    }
    const { lip = [0.02, 0.98, 0.3, 0.3, 0.06], clay = '#a98a68' } = style.bowls?.[id] || {};
    const plan = breakUp(im, lip, seed);
    const s = r * FILL * (running ? Math.min(1, 0.66 / heightOf(im)) : 1); // a tall bowl is made smaller, to stay clear of the clock
    const n = Math.ceil(r * 2.6); const done = kind === 'done';
    const key = `${seed}|${id}|${n}`;
    const kept = running && live.key === key ? live : { key, bowl: whole(im, all, plan, s, n, seed), cut: new Map() };
    if (running) live = kept;
    const put = (cv) => c.drawImage(cv, -n / 2, -n / 2);
    const last = plan.pieces.at(-1);
    const laid = done ? 1 : Math.min(clamp((progress - 0.02) / 0.96), running ? 1 : last.lands);
    const home = (p, i) => i === 0 || done || (p.lands < laid || (running && p.lands <= laid && laid > 0));
    const loose = plan.pieces.filter((p, i) => !home(p, i) && (running || p !== last));

    if (!done && (loose.length || !running)) { // the shape that is still missing
      kept.ghost ||= (() => { const [cv, g] = sheet(n); g.drawImage(kept.bowl, -n / 2, -n / 2); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(10,6,4,.8)'; g.fillRect(-n / 2, -n / 2, n, n); return cv; })();
      c.save(); c.globalAlpha *= running ? 0.6 : 0.88; put(kept.ghost); c.restore();
    }
    const set = plan.pieces.filter(home);
    if (set.length === plan.pieces.length) put(kept.bowl);
    else { c.save(); c.beginPath(); for (const p of set) trace(c, p.poly, s); c.clip(); put(kept.bowl); c.restore(); }

    for (const p of loose) {
      const near = running ? (0.3 + 0.7 * (1 - laid / (p.lands || 1))) * smooth(0, 0.03, p.lands - laid) : 0.5;
      const reach = (running ? 0.2 : 0.17) * s * near;
      c.save();
      c.translate((p.x - 0.5) * 2 * s + p.away[0] * reach, (p.y - 0.5) * 2 * s + (running ? Math.max(-0.7, Math.min(0.5, p.away[1])) : p.away[1]) * reach);
      c.rotate(p.tilt * near); c.translate(-(p.x - 0.5) * 2 * s, -(p.y - 0.5) * 2 * s);
      if (r > 44) { // large enough to show the broken edge, which is bare clay
        if (!kept.cut.has(p)) {
          const [cv, g] = sheet(n); g.beginPath(); trace(g, p.poly, s); g.clip(); g.drawImage(kept.bowl, -n / 2, -n / 2);
          const [edge, e] = sheet(n);
          if (p.wall) {
            const [bare, f] = sheet(n); f.drawImage(cv, -n / 2, -n / 2); f.globalCompositeOperation = 'source-in'; f.fillStyle = clay; f.fillRect(-n / 2, -n / 2, n, n);
            e.save(); e.beginPath(); trace(e, plan.wall, s); e.clip();
            for (let k = 4; k > 0; k--) e.drawImage(bare, -n / 2, -n / 2 - k * 0.0085 * s);
            e.restore(); e.globalCompositeOperation = 'destination-in'; e.drawImage(kept.bowl, -n / 2, -n / 2); // only where it broke
          }
          kept.cut.set(p, [cv, edge]);
        }
        const [cv, edge] = kept.cut.get(p);
        c.globalAlpha = Math.min(1, near * 4); put(edge); c.globalAlpha = 1; put(cv);
      } else { c.beginPath(); trace(c, p.poly, s); c.clip(); put(kept.bowl); }
      c.restore();
    }

    // Gold that is finished stays as it is, so while a session runs only the crack being filled is drawn again.
    const area = { x: -n / 2, y: -n / 2, w: n, h: n }; const end = plan.pieces.length - 1;
    const begun = plan.seams.filter((k) => k.length && (done || laid > k.from) && (running || done || k.after !== end));
    const full = running ? begun.filter((k) => laid >= k.to) : begun;
    const chips = s > 26 ? plan.chips.filter((k) => done || laid >= 1 || (laid >= k.s.to && k.s.after !== end)) : [];
    for (const k of begun) {
      if (full.includes(k)) continue;
      const xs = k.points.map((p) => (p[0] - 0.5) * 2 * s); const ys = k.points.map((p) => (p[1] - 0.5) * 2 * s); const room = 0.09 * s;
      const x = Math.floor(Math.min(...xs) - room); const y = Math.floor(Math.min(...ys) - room);
      const f = { x: x + (n % 2) / 2, y: y + (n % 2) / 2, w: Math.ceil(Math.max(...xs) + room - x) + 1, h: Math.ceil(Math.max(...ys) + room - y) + 1 };
      c.drawImage(goldOf(im, plan, s, n, seed, metal, f, [k], [], laid), f.x, f.y);
    }
    if (!full.length && !chips.length) return;
    const count = `${full.length}|${chips.length}`;
    if (kept.count !== count) { kept.count = count; kept.gold = goldOf(im, plan, s, n, seed, metal, area, full, chips, done || running ? 1 : laid); }
    put(kept.gold);
  },
};
