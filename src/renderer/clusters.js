// Places for things that belong together in groups, such as the sessions of one
// day in the Night Sky theme. Each group is packed into a small cluster of its
// own, and the clusters spread out evenly over the free part of the window.
// Everything here depends only on what is passed in. Handed the places from before,
// one more session moves the other days only a little.

const TAU = Math.PI * 2;
const SPACE = 0.93; // how far apart two neighbors are, counted in their radii
const SEEN = 0.8; // the photos fade out, so this much of a radius is what you see
const STEP = 0.93; // each time the sky zooms out, by this much

/** Random numbers that are always the same for the same text. */
export const seeded = (id) => {
  let n = [...String(id)].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 2 ** 32; };
};

/**
 * Pack one group. `items` have an id, a radius r and `linked`, whether lines go to
 * them. Returns their places around the middle, the radius of the whole cluster,
 * and for each item the one its line comes from. A later item never changes how
 * the earlier ones lie to each other.
 */
export function cluster(name, all) {
  const items = all.map((it) => (it.linked ? it : { ...it, r: it.r * 0.75 })); // a faint star takes less room
  const turn = seeded(name)() * Math.PI; const cos = Math.cos(turn); const sin = Math.sin(turn);
  const at = [];
  let sx = 0; let sy = 0; let sum = 0;
  for (const it of items) {
    let best = { x: 0, y: 0 };
    if (at.length) {
      const random = seeded(it.id); const mx = sx / sum; const my = sy / sum;
      let top = Infinity;
      for (const p of at) {
        const start = random() * TAU;
        for (let i = 0; i < 16; i++) {
          const a = start + (i / 16) * TAU; const d = (p.r + it.r) * SPACE * (1 + random() * 0.14);
          const x = p.x + Math.cos(a) * d; const y = p.y + Math.sin(a) * d;
          // Close to the middle, but longer one way than the other, so that no two days look the same.
          const u = (x - mx) * cos + (y - my) * sin; const v = (y - my) * cos - (x - mx) * sin;
          const score = Math.hypot(u, v * 1.2) + random() * it.r * 0.5;
          if (score < top && at.every((q) => q === p || Math.hypot(q.x - x, q.y - y) >= (q.r + it.r) * SPACE)) { top = score; best = { x, y }; }
        }
      }
    }
    at.push({ ...best, r: it.r });
    const m = it.r * it.r; sx += best.x * m; sy += best.y * m; sum += m;
  }
  // The smallest circle around it, near enough: keep stepping toward whatever sticks out most.
  let cx = sx / sum; let cy = sy / sum; let far = 0;
  const out = () => at.reduce((a, p) => { const d = Math.hypot(p.x - cx, p.y - cy) + p.r * SEEN; return d > a.d ? { p, d } : a; }, { d: -1 });
  for (let i = 0, step = 0.5; i < 40; i++, step *= 0.9) { const { p } = out(); cx += (p.x - cx) * step * 0.3; cy += (p.y - cy) * step * 0.3; }
  far = out().d;
  // Lines take the shortest way that joins them all, which never crosses itself.
  const from = items.map(() => -1); const open = items.map((it, i) => i).filter((i) => items[i].linked); const done = open.splice(0, 1);
  while (open.length) {
    let short = Infinity; let a = 0; let b = 0;
    for (const i of open) for (const j of done) { const d = Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y) - at[i].r - at[j].r; if (d < short) { short = d; a = i; b = j; } }
    from[a] = b; done.push(a); open.splice(open.indexOf(a), 1);
  }
  return { at: at.map((p) => ({ x: p.x - cx, y: p.y - cy })), r: far, from };
}

/** How far a point is from a box { x, y, w, h }, where w and h are half its size. */
const fromBox = (b, x, y) => Math.hypot(Math.max(0, Math.abs(x - b.x) - b.w), Math.max(0, Math.abs(y - b.y) - b.h));

/** An even scatter of points over an area (Halton). */
function scatter(n, { x0, y0, x1, y1 }) {
  return Array.from({ length: n }, (_, i) => {
    let u = 0; let v = 0;
    for (let k = i + 1, f = 0.5; k; k >>= 1, f /= 2) u += (k & 1) * f;
    for (let k = i + 1, f = 1 / 3; k; k = Math.floor(k / 3), f /= 3) v += (k % 3) * f;
    return { x: x0 + u * (x1 - x0), y: y0 + v * (y1 - y0) };
  });
}

/**
 * Where groups start out. `known` has the places of those that were there before,
 * or null for a new one, which gets the emptiest spot: as far as possible from the
 * others, the edges and the boxes. `area` is { x0, y0, x1, y1 }.
 */
export function anchors(known, area, boxes, name = '') {
  const { x0, y0, x1, y1 } = area; const spots = [];
  for (const { x, y } of scatter(900, area)) {
    const wall = Math.min(x - x0, x1 - x, y - y0, y1 - y, ...boxes.map((b) => fromBox(b, x, y)));
    if (wall > 26) spots.push({ x, y, room: wall * 1.7 });
  }
  const take = (p) => { for (const s of spots) s.room = Math.min(s.room, Math.hypot(s.x - p.x, s.y - p.y)); return p; };
  const list = known.map((p) => p && take({ x: p.x, y: p.y })); const random = seeded(name);
  return list.map((p, i) => {
    if (p) return p;
    let best = { x: (x0 + x1) / 2, y: y0 }; let top = -1;
    for (const s of spots) { const v = i ? s.room : s.room * (0.6 + random() * 0.4); if (v > top) { top = v; best = s; } }
    return take({ x: best.x, y: best.y });
  });
}

/**
 * Let circles of the sizes `radii` drift apart from `start` until the gaps between
 * them, to the edges and to the boxes are about the same. With `move`, one that is
 * stuck with less than `want` around it goes to where there is more room. Returns
 * their places and `gap`, the narrowest gap there is, below 0 when they do not fit.
 */
export function spread(start, radii, area, boxes, want = 0, move = false) {
  const at = start.slice(0, radii.length).map((p) => ({ x: p.x, y: p.y }));
  const gapOf = (i, x, y) => {
    let gap = Infinity; const r = radii[i];
    for (let j = 0; j < at.length; j++) if (j !== i) gap = Math.min(gap, Math.hypot(at[j].x - x, at[j].y - y) - radii[j] - r);
    for (const b of boxes) gap = Math.min(gap, fromBox(b, x, y) - r);
    return gap;
  };
  drift(at, radii, area, boxes, 160);
  let kept = null;
  for (let k = 0; ; k++) {
    const gaps = at.map((p, i) => gapOf(i, p.x, p.y)); const gap = Math.min(...gaps);
    if (!kept || gap > kept.gap) kept = { at: at.map((p) => ({ ...p })), gap };
    if (gap >= want || !move || k === 14) return kept;
    // Of those that are too close, a small one finds a new place more easily. When that did not help, a larger one goes.
    const tight = gaps.map((g, i) => i).filter((i) => gaps[i] < want).sort((a, b) => radii[a] - radii[b]); const i = tight[k % tight.length];
    const r = radii[i]; let best = null; let top = -Infinity;
    for (const { x, y } of scatter(300, { x0: area.x0 + r, x1: area.x1 - r, y0: area.y0 + r, y1: area.y1 - r })) { const g = gapOf(i, x, y); if (g > top && Math.hypot(at[i].x - x, at[i].y - y) > r) { top = g; best = { x, y }; } }
    if (!best) return kept;
    at[i] = best;
    drift(at, radii, area, boxes, 90);
  }
}
function drift(at, radii, { x0, y0, x1, y1 }, boxes, rounds) {
  const n = radii.length; const px = new Float64Array(n); const py = new Float64Array(n);
  const soft = 34; // from this gap on they hardly notice each other
  const push = (gap) => (gap < 0 ? 1 - gap / 12 : (soft / (gap + soft)) ** 2);
  for (let k = 0; k < rounds; k++) {
    px.fill(0); py.fill(0);
    for (let i = 0; i < n; i++) {
      const p = at[i]; const r = radii[i];
      for (let j = 0; j < i; j++) {
        const dx = p.x - at[j].x; const dy = p.y - at[j].y; const d = Math.sqrt(dx * dx + dy * dy) || 1; const gap = d - r - radii[j];
        if (gap > 260) continue;
        const f = push(gap) / d; const share = r / (r + radii[j]); // a small one gives way more
        px[i] += dx * f * (1 - share) * 2; py[i] += dy * f * (1 - share) * 2; px[j] -= dx * f * share * 2; py[j] -= dy * f * share * 2;
      }
      px[i] += push((p.x - x0 - r) * 1.6) - push((x1 - p.x - r) * 1.6); py[i] += push((p.y - y0 - r) * 1.6) - push((y1 - p.y - r) * 1.6);
      for (const b of boxes) {
        const cx = Math.max(b.x - b.w, Math.min(b.x + b.w, p.x)); const cy = Math.max(b.y - b.h, Math.min(b.y + b.h, p.y));
        let dx = p.x - cx; let dy = p.y - cy; let d = Math.hypot(dx, dy);
        if (!d) { dx = p.x - b.x || 1; dy = 0; d = Math.abs(dx); }
        const f = push((d - r) * 1.3) / d; px[i] += dx * f; py[i] += dy * f;
      }
    }
    const step = 9 * (1 - k / rounds) + 0.5;
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(px[i], py[i]); const f = l > 1 ? step / l : step;
      at[i].x = Math.max(x0 + radii[i], Math.min(x1 - radii[i], at[i].x + px[i] * f)); at[i].y = Math.max(y0 + radii[i], Math.min(y1 - radii[i], at[i].y + py[i] * f));
    }
  }
}

/**
 * Zoom out until all groups fit with some air between them. `radii(zoom)` tells how
 * large they are, `full` how much of the free area they may take up, and `least` is
 * as far as it goes. Groups only trade places when that saves a lot of room.
 */
export function arrange(start, radii, area, boxes, { full, least }) {
  const free = (area.x1 - area.x0) * (area.y1 - area.y0) - boxes.reduce((n, b) => n + (b.w + 14) * (b.h + 14) * 4, 0);
  const fit = (move, until) => {
    for (let zoom = 1; zoom >= until; zoom *= STEP) {
      const all = radii(zoom); const last = zoom * STEP < least; const air = 12 + 12 * zoom;
      if (!last && all.reduce((n, r) => n + Math.PI * (r + 6) ** 2, 0) > free * full) continue;
      const found = spread(start, all, area, boxes, air, move);
      if (last || found.gap >= air) return { zoom, ...found };
    }
    return null;
  };
  const calm = fit(false, 0);
  return (calm.zoom < 1 && fit(true, calm.gap < 0 ? 0 : calm.zoom / STEP ** 2.5)) || calm;
}
