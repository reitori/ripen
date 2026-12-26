// The shape of the Web theme's home screen (see web.js). Each kind of session is
// a hub. The first session of a day hangs on the hub, and the day's others hang on
// that one, so every day is a small branch. Everything here depends only on what is
// passed in, and one more session moves the others only a little.
import { seeded } from './clusters.js';

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5)); // turned by this much each time, new branches keep falling into the widest gaps
const AIR = 9; // the least room between two dots
const ROUNDS = 240;

export const dotSize = (sec) => Math.min(10.5, Math.max(3.2, 1.18 * Math.sqrt(sec / 60)));
export const hubSize = (sec) => Math.min(15, 7.5 + 0.95 * Math.sqrt(sec / 3600));

/**
 * One hub with its sessions. `items` have an id, a radius r and a day, in order of
 * time. `label` is half the width of the hub's name, which hangs below it and stays
 * free. Returns the places of the hub and the dots around the middle, the index of
 * the dot each one hangs on (-1 is the hub), and the radius of the whole.
 */
export function burst(name, size, items, label = 0) {
  const turn = seeded(name)() * TAU;
  const p = [{ x: 0, y: 0, r: size, up: -1 }]; const days = new Map();
  for (const it of items) {
    const first = days.get(it.day);
    if (first) {
      first.leaves += 1;
      const n = first.leaves; const a = first.out + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.72; const d = first.r + it.r + 15;
      p.push({ x: first.x + Math.cos(a) * d, y: first.y + Math.sin(a) * d, r: it.r, up: first.at });
    } else {
      const out = turn + days.size * GOLDEN; const d = size + it.r + 30;
      const dot = { x: Math.cos(out) * d, y: Math.sin(out) * d, r: it.r, up: 0, out, leaves: 0, at: p.length };
      days.set(it.day, dot); p.push(dot);
    }
  }
  const firsts = [...days.values()];
  const n = p.length; const fx = new Float64Array(n); const fy = new Float64Array(n);
  for (let k = 0; k < ROUNDS; k++) {
    const heat = 1 - k / ROUNDS; fx.fill(0); fy.fill(0);
    const push = (i, x, y, f) => { fx[i] += x * f; fy[i] += y * f; };
    for (let i = 1; i < n; i++) {
      const a = p[i];
      for (let j = 0; j < i; j++) {
        const b = p[j]; const dx = a.x - b.x; const dy = a.y - b.y; const d = Math.hypot(dx, dy) || 1; const gap = d - a.r - b.r;
        if (gap > 46) continue;
        const f = ((gap < AIR ? 1 + (AIR - gap) * 0.35 : ((46 - gap) / (46 - AIR)) ** 2) * (0.35 + heat)) / d;
        push(i, dx, dy, f); if (j) push(j, dx, dy, -f);
      }
      // Lines pull their ends to the right distance.
      const b = p[a.up]; const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1;
      const rest = a.r + b.r + (a.up ? 15 : 24 + Math.min(26, a.leaves * 6));
      const f = ((d - rest) * 0.09) / d; push(i, dx, dy, f); if (a.up) push(a.up, dx, dy, -f);
      // No dot lies on the line of another branch, or on the name of the hub.
      for (const o of firsts) {
        if (o === a || a.up === o.at) continue;
        const l = o.x * o.x + o.y * o.y || 1; const t = (a.x * o.x + a.y * o.y) / l;
        if (t < 0 || t > 1) continue;
        const ex = a.x - o.x * t; const ey = a.y - o.y * t; const e = Math.hypot(ex, ey) || 1; const near = a.r + 8 - e;
        if (near > 0) { push(i, ex, ey, (near * 0.3) / e); push(o.at, ex, ey, (-near * 0.12) / e); }
      }
      if (label && Math.abs(a.x) < label + a.r && a.y > 0 && a.y < size + 25 + a.r) push(i, a.x < 0 ? -1 : 1, 0.6, 1.2);
    }
    for (let i = 1; i < n; i++) { const l = Math.hypot(fx[i], fy[i]); const m = l > 5 ? 5 / l : 1; p[i].x += fx[i] * m; p[i].y += fy[i] * m; }
  }
  // Where it was too full for all that, at least no two dots touch.
  for (let k = 0, tight = true; tight && k < 200; k++) {
    tight = false;
    for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) {
      const a = p[i]; const b = p[j]; const dx = a.x - b.x; const dy = a.y - b.y; const d = Math.hypot(dx, dy) || 1; const more = a.r + b.r + AIR / 2 - d;
      if (more <= 0.01) continue;
      tight = true; const part = j ? 0.5 : 1; a.x += (dx / d) * more * part; a.y += (dy / d) * more * part; if (j) { b.x -= (dx / d) * more * part; b.y -= (dy / d) * more * part; }
    }
  }
  // The smallest circle around it, near enough: keep stepping toward whatever sticks out most.
  let cx = 0; let cy = 0; const far = () => p.reduce((a, q) => { const d = Math.hypot(q.x - cx, q.y - cy) + q.r; return d > a.d ? { q, d } : a; }, { d: -1 });
  for (let k = 0, step = 0.3; k < 60; k++, step *= 0.92) { const { q } = far(); cx += (q.x - cx) * step; cy += (q.y - cy) * step; }
  const at = p.map((q) => ({ x: q.x - cx, y: q.y - cy }));
  return { hub: at[0], at: at.slice(1), up: p.slice(1).map((q) => q.up - 1), r: Math.max(far().d, label * 0.8) };
}

const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const fromLine = (a, b, q) => { const x = b.x - a.x; const y = b.y - a.y; const t = Math.max(0, Math.min(1, ((q.x - a.x) * x + (q.y - a.y) * y) / (x * x + y * y || 1))); return Math.hypot(a.x + x * t - q.x, a.y + y * t - q.y); };
const hits = (a, b, box) => { for (let i = 0; i <= 40; i++) { const t = i / 40; if (Math.abs(a.x + (b.x - a.x) * t - box.x) < box.w + 6 && Math.abs(a.y + (b.y - a.y) * t - box.y) < box.h + 6) return true; } return false; };

/**
 * Which hubs are joined: those that share days, the ones with the most in common
 * first. No line crosses another, a box, or the web of a third hub. `hubs` have
 * x, y, days (a Set), and the middle mx, my and radius of their web. Lines stay
 * shorter than `most`, so that none runs across the window. Returns [i, j, days shared].
 */
export function bridges(hubs, boxes, most = Infinity) {
  const all = [];
  hubs.forEach((a, i) => hubs.forEach((b, j) => { if (j > i) { const n = [...a.days].filter((d) => b.days.has(d)).length; if (n) all.push([i, j, n, Math.hypot(a.x - b.x, a.y - b.y)]); } }));
  all.sort((a, b) => b[2] / (b[3] + 200) - a[2] / (a[3] + 200));
  const kept = [];
  for (const [i, j, n] of all) {
    const [a, b] = [hubs[i], hubs[j]];
    if (Math.hypot(a.x - b.x, a.y - b.y) > most || boxes.some((x) => hits(a, b, x)) || hubs.some((o, k) => k !== i && k !== j && fromLine(a, b, { x: o.mx, y: o.my }) < o.radius * 0.8)) continue;
    if (kept.some(([k, l]) => cross(a, b, hubs[k], hubs[l]))) continue;
    kept.push([i, j, n]);
  }
  return kept;
}
