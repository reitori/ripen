// The home screen as a sea chart, one of the scenes a theme can choose (see
// scenes.js). Finished sessions are islands around the clock. Every day has its own
// stretch of water, all about the same size, and its islands lie together in the
// middle of it, joined by a dotted line. The more there are, the further the chart zooms out: the
// islands get smaller and only the days keep a name, and roam.js lets you
// come closer again. Pictures named in `scene.images` (monsters, ships, a compass
// rose) lie in empty water and make way when it gets busy. Places depend only on
// the sessions and the size of the window, so islands stay put until the chart
// zooms out, and nothing is drawn while nothing changes.
import { app } from './state.js';
import { lookOf, nameOf, rareLabel, sprite } from './pieces.js';
import { sceneArt, theme } from './theme.js';
import { sessionPanel } from './panel.js';
import { radiusFor } from './pile.js';
import { Roam } from './roam.js';
import { clickSpent } from './ui.js';
import { fmtDur, monthStart, shortDate, weekStartOf } from '../shared/stats.js';
import { random } from './painters/stone-math.js';

const EDGE = 22; // the degree border and a little air
const GROW = 1100; // how long a new island takes to appear
const SAIL = 1500; // how long the chart takes to zoom out
const STEP = 0.92; // each time it zooms out, by this much
const NAMES = 0.95; // from this scale on islands have names, and in a full day a little longer; further out only days do
const WATERS = [2, 4, 6, 9, 12, 16, 20, 25, 31]; // how many stretches of water the chart is divided into, enough for the days so far
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** How far a point is from the frame of a picture or a label. */
const away = (d, x, y) => Math.hypot(Math.max(0, Math.abs(x - d.x) - d.wide / 2), Math.max(0, Math.abs(y - d.y) - d.tall / 2));
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2);

export class Archipelago {
  constructor(canvas) {
    this.o = { size: 1, most: 1.5, ...theme.t.scene };
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.items = []; this.days = []; this.decor = []; this.hidden = []; this.waters = new Map(); this.scale = this.o.most;
    this.active = true;
    this.stop = new AbortController();
    const { signal } = this.stop;
    this.sizes = new ResizeObserver(() => this.resize());
    this.sizes.observe(canvas);
    this.roam = new Roam(canvas, { changed: () => this.wake(), at: (e) => this.at(e), target: () => this.days.length && this.box(this.days.at(-1)), limits: () => ({ near: Math.max(1.6, 1.15 / this.scale), most: Math.max(2, 2 / this.scale) }) });
    canvas.addEventListener('pointermove', (e) => this.point(e), { signal });
    canvas.addEventListener('dblclick', (e) => { const it = this.at(e); if (it) sessionPanel(it.id, e.clientX); }, { signal });
    canvas.addEventListener('click', (e) => { const d = !this.roam.dragged && !clickSpent() && !this.at(e) && this.dayAt(e); if (d) this.roam.show(this.box(d)); }, { signal });
    this.art = sceneArt();
    this.resize();
  }

  destroy() { this.active = false; this.stop.abort(); clearTimeout(this.later); this.roam.destroy(); this.sizes.disconnect(); this.canvas.style.cursor = ''; this.canvas.title = ''; this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  setActive(on) { this.active = on; if (on) this.wake(); else this.roam.reset(); }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.roam.reset();
    const [kx, ky] = this.w ? [w / this.w, h / this.h] : [0, 0];
    this.w = w; this.h = h; this.dpr = devicePixelRatio || 1;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.waters.clear();
    clearTimeout(this.later);
    if (!kx || this.items.length < 60) { this.lay(); return; }
    // A busy chart stretches along while the window is dragged and is laid out again after that.
    for (const p of [...this.items, ...this.decor]) { p.x *= kx; p.y *= ky; }
    for (const p of [...this.items, ...this.days]) { p.label = null; p.course = null; }
    this.later = setTimeout(() => this.lay(), 140);
    this.wake();
  }

  sync() {
    this.roam.sync();
    const { settings, sessions } = app.s;
    const from = settings.monthTomatoes ? monthStart(Date.now()) : weekStartOf(Date.now(), settings.weekStart);
    const had = new Map(this.items.map((i) => [i.id, i]));
    const items = sessions.filter((s) => s.start >= from && s.start <= Date.now() + 6e4 && (s.status === 'done' || settings.showAbandoned)).sort((a, b) => a.start - b.start)
      .map((s) => { const old = had.get(s.id); const look = lookOf(s); const r = radiusFor(s.focusSec) * this.o.size * (theme.t.pieces[s.status].size || 1) * (look.rare?.size || 1); return old && old.r === r && old.kind === s.status && old.look.rare?.id === look.rare?.id ? old : { id: s.id, r, kind: s.status, look, sec: s.focusSec, day: new Date(s.start).toDateString(), date: shortDate(s.start), born: had.size ? performance.now() : 0 }; });
    if (items.length === this.items.length && items.every((it, i) => it === this.items[i])) return;
    this.items = items;
    this.lay(true);
  }

  /** Where nothing may lie: the clock with the island that grows around it and its ship, and the main button. */
  taken() {
    const { w, h } = this;
    const ring = Math.min(w, h) * 0.62 * (theme.t.clockArt?.size || 1) * (this.o.ring || 0.455);
    return { ring, x: w / 2, y: h * 0.341 + (this.o.drop || 0), button: Math.max(h - 188, h * 0.75) };
  }
  free(x, y, r) {
    const { w, h } = this; const t = this.t;
    if ((x - r < 96 && y - r < 44) || (Math.abs(y - h / 2) < r + 22 && Math.min(x, w - x) < r + 56)) return -1; // the window's buttons
    if ((Math.abs(x - w / 2) < r + 24 && y > h - r - 60) || (Math.min(x, w - x) < r + 54 && y > h - r - 54)) return -1;
    if (x < EDGE + r || x > w - EDGE - r || y < EDGE + 10 + r || y > h - EDGE - r) return -1;
    return Math.min(Math.hypot(x - t.x, y - t.y) - t.ring, Math.hypot(Math.max(0, Math.abs(x - t.x) - 40), y - t.button) - 36) - r;
  }

  /** Zooms out as the days add up. `glide` moves the islands to their new places. */
  lay(glide = false) {
    if (!this.w) return;
    this.t = this.taken();
    const dates = [...new Set(this.items.map((i) => i.day))];
    const n = WATERS.find((k) => k >= dates.length) || dates.length;
    const full = this.decorate(1);
    // Pictures shrink a little and some leave as the days fill the chart, but a monster always stays.
    this.decor = n <= 2 ? full : this.decorate(n <= 6 ? 0.92 : n <= 12 ? 0.84 : 0.74).slice(0, n <= 12 ? 4 : 3);
    const seats = this.seat(dates.length, n); const all = this.divide(n); // in this order, because it also measures the water
    const groups = dates.map((day, i) => ({ day, at: seats[i], others: all.filter((c) => c !== seats[i]), items: this.items.filter((it) => it.day === day) }));
    // The more days, the further out. A day with more islands than its water holds at that scale gets smaller ones.
    const most = Math.min(this.o.most, Math.sqrt(this.sea / n / 34000));
    const plans = groups.map((g) => { for (let scale = most; ; scale *= STEP) { const plan = this.place(scale, g, scale < 0.2, most >= NAMES && scale > NAMES * 0.8); if (plan) return plan; } });
    let moved = false;
    groups.forEach((g, i) => g.items.forEach((it, k) => {
      const to = plans[i].spots[k];
      const from = glide && !calm.matches && it.own && (Math.hypot(it.x - to.x, it.y - to.y) > 0.5 || it.own !== to.own) ? { x: it.x, y: it.y, own: it.own } : null;
      moved ||= !!from; Object.assign(it, to, { from });
    }));
    this.sailing = moved ? performance.now() : 0;
    if (moved) for (const it of this.items) if (it.born && !it.from && performance.now() - it.born < 200) it.born = this.sailing + SAIL * 0.8;
    this.scale = Math.min(most, ...plans.map((p) => p.scale));
    this.days = groups.map(({ day, items }, i) => ({ day, items, scale: plans[i].scale, named: plans[i].named, plate: { ...plans[i].plate, by: items[plans[i].plate.by] }, name: items[0].date }));
    // The monsters that had to leave wait where the clock was, for when you come closer.
    this.hidden = full.slice(this.decor.length).map((d, i, left) => { const a = -0.9 + (i * 2 * Math.PI) / left.length; return { ...d, wide: d.wide * 0.6, tall: d.tall * 0.6, x: this.t.x + Math.cos(a) * this.t.ring * 0.55, y: this.t.y + Math.sin(a) * this.t.ring * 0.55, far: true }; });
    this.roam.offer(this.days.some((d) => !d.named));
    this.written = null;
    this.sail();
    this.wake();
  }

  /** The middles of `n` stretches of open water, all about as large, wherever the clock, the buttons and the pictures leave room. */
  divide(n) {
    const key = `${n}|${this.decor.length}`;
    if (this.waters.has(key)) { const { mid, sea } = this.waters.get(key); this.sea = sea; return mid; }
    const step = Math.max(9, Math.sqrt((this.w * this.h) / 6000)); const sea = [];
    for (let y = EDGE; y < this.h - EDGE; y += step) for (let x = EDGE; x < this.w - EDGE; x += step) if (this.free(x, y, 14) >= 0 && this.decor.every((d) => away(d, x, y) > 12)) sea.push([x, y]);
    // Start as far apart as possible, then let every point join the nearest middle and move the middles, until they are even.
    const near = sea.map(([x, y]) => -Math.hypot(x - this.w / 2, y - this.h / 2)); const mid = [];
    while (mid.length < n) { let k = 0; if (mid.length) { near.forEach((d, i) => { if (d > near[k]) k = i; }); } else near.forEach((d, i) => { if (d < near[k]) k = i; }); const [x, y] = sea[k]; if (!mid.length) near.fill(Infinity); mid.push({ x, y }); sea.forEach((p, i) => { near[i] = Math.min(near[i], Math.hypot(p[0] - x, p[1] - y)); }); }
    for (let turn = 0; turn < 40; turn++) {
      const sum = mid.map(() => [0, 0, 0]);
      for (const [x, y] of sea) { let k = 0; let top = Infinity; for (let i = 0; i < n; i++) { const d = (mid[i].x - x) ** 2 + (mid[i].y - y) ** 2; if (d < top) { top = d; k = i; } } sum[k][0] += x; sum[k][1] += y; sum[k][2] += 1; }
      sum.forEach(([x, y, m], i) => { if (m) mid[i] = { x: x / m, y: y / m }; });
    }
    this.sea = sea.length * step * step;
    this.waters.set(key, { mid, sea: this.sea });
    return mid;
  }

  /** Which water each day gets: far from the days before it, and close to where it was when the chart is divided anew. */
  seat(days, most) {
    let seats = [];
    for (const n of WATERS.includes(most) ? WATERS.filter((k) => k <= most) : [...WATERS, most]) {
      const left = [...this.divide(n)]; const next = [];
      for (let i = 0; i < Math.min(days, n); i++) {
        const worth = (c) => (seats[i] ? -Math.hypot(c.x - seats[i].x, c.y - seats[i].y) : next.length ? Math.min(...next.map((o) => Math.hypot(c.x - o.x, c.y - o.y))) : -c.y - c.x);
        next.push(left.splice(left.reduce((top, c, k) => (worth(c) > worth(left[top]) ? k : top), 0), 1)[0]);
      }
      seats = next;
    }
    return seats;
  }

  /**
   * Puts the islands of one day around the middle of its water, or returns null when
   * they don't fit at this scale. Days don't look at each other and an island only
   * looks at those before it, so nothing else moves when one is added.
   */
  place(scale, { at, others, items }, force, named) {
    const { decor } = this;
    const name = named ? 13 : 0; // room for a name below
    const near = named ? 1.1 : 1.04; const gap = named ? name : 2 + 5 * scale; const shore = named ? 9 : 4 + 6 * scale;
    const spots = []; let far = 0;
    /** How far a point lies inside the water of its own day. */
    const inside = (x, y) => { let room = Infinity; const d = (x - at.x) ** 2 + (y - at.y) ** 2; for (const o of others) room = Math.min(room, ((x - o.x) ** 2 + (y - o.y) ** 2 - d) / (2 * Math.hypot(o.x - at.x, o.y - at.y))); return room; };
    for (const it of items) {
      const own = it.r * scale; const r = random(it.look.seed ^ 4711); let best = null; let top = -Infinity;
      const check = (x, y) => {
        const score = -Math.hypot(at.x - x, at.y - y);
        if (score <= top) return;
        if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < (s.own + own) * near + gap)) return;
        if (inside(x, y + name / 2) < own + name / 2 + shore || this.free(x, y + name / 2, own + name / 2) < 0 || decor.some((d) => away(d, x, y + name / 2) < own * 1.06 + name / 2 + 5)) return;
        top = score; best = { x, y, own };
      };
      for (let wide = far + own * 2.6 + gap, i = 0; i < (scale > 0.5 ? 1 : 3) && !best; i++, wide *= 1.5) for (let j = 0; j < 120; j++) { const a = r() * 7; const l = Math.sqrt(r()) * wide; check(at.x + Math.cos(a) * l, at.y + Math.sin(a) * l); }
      if (!best && !force) return null;
      best ||= { x: at.x + (r() - 0.5) * 40, y: at.y + (r() - 0.5) * 40, own };
      spots.push(best); far = Math.max(far, Math.hypot(best.x - at.x, best.y - at.y) + own);
    }
    // The date goes below the group, or wherever else there is room beside one of its islands.
    const x = spots.reduce((n, s) => n + s.x, 0) / spots.length; const y = Math.max(...spots.map((s) => s.y + s.own)); const size = { wide: named ? 54 : 46, tall: named ? 17 : 14 };
    let plate = null; let top = Infinity;
    spots.forEach((s, by) => { for (const above of [false, true]) for (const dx of [0, -0.5, 0.5]) {
      const p = { ...size, x: s.x + dx * size.wide, y: above ? s.y - s.own - size.tall / 2 - 3 : s.y + s.own + name + size.tall / 2 + 3, by, above };
      const far = Math.hypot(p.x - x, p.y - y - 10) + (above ? 25 : 0);
      if (far < top && this.clear(p, spots, name) && inside(p.x - p.wide / 2, p.y) > 2 && inside(p.x + p.wide / 2, p.y) > 2) { plate = p; top = far; }
    } });
    if (!plate && !force) return null;
    return { scale, named, spots, plate: plate || { ...size, x, y: y + 10, by: 0, above: false } };
  }
  /** Is there water for a date? */
  clear(a, spots, name) {
    const { w, h, t } = this;
    if (a.x - a.wide / 2 < EDGE || a.x + a.wide / 2 > w - EDGE || a.y - a.tall / 2 < EDGE + 2 || a.y + a.tall / 2 > h - EDGE + 2) return false;
    if (away(a, t.x, t.y) < t.ring || (Math.abs(a.x - t.x) < a.wide / 2 + 66 && Math.abs(a.y - t.button) < a.tall / 2 + 34) || (Math.abs(a.y - h / 2) < 28 && Math.min(a.x, w - a.x) < 80) || (Math.abs(a.x - w / 2) < 46 && a.y > h - 68) || (Math.min(a.x, w - a.x) < 80 && a.y > h - 62)) return false;
    return !spots.some((s) => away(a, s.x, s.y) < s.own + 2 || (name && Math.abs(a.x - s.x) < a.wide / 2 + 34 && Math.abs(a.y - s.y - s.own - 8) < a.tall / 2 + 6)) && !this.decor.some((d) => Math.abs(d.x - a.x) < (d.wide + a.wide) / 2 && Math.abs(d.y - a.y) < (d.tall + a.tall) / 2);
  }

  /**
   * Lettering for the view as it is now, in pixels of a chart that is `z` times as
   * large. Names go below their islands, or a little to the side or above, and are
   * left out where there is no room. Further out only the days are named.
   */
  letter(z) {
    const boxes = []; const { t } = this; const close = z > 1;
    const hit = (a, x, y, r) => Math.hypot(Math.max(0, Math.abs(x - a.x) - a.w / 2), Math.max(0, Math.abs(y - a.y) - a.h / 2)) < r;
    const meet = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 3 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
    const W = this.w * z; const H = this.h * z;
    const out = (a) => a.x - a.w / 2 < EDGE - 4 || a.x + a.w / 2 > W - EDGE + 4 || a.y + 9 > H - EDGE + 4 || a.y < EDGE + 4;
    const pictures = this.decor.map((d) => ({ x: d.x * z, y: d.y * z, w: d.wide * z - 8, h: d.tall * z }));
    const c = this.ctx;
    // The name of a day keeps the place that was left for it.
    for (const d of this.days) {
      d.label = null;
      const { by, above } = d.plate; const names = d.named || d.scale * z >= NAMES * 0.98; const h = close ? 17 : names ? 15 : 13;
      const font = `${h}px "Theme title", Georgia, serif`; c.font = font;
      d.label = { x: d.plate.x * z, y: close ? by.y * z + (above ? -1 : 1) * (by.own * z + 11 + (names && !above ? 15 : 0)) : d.plate.y, w: c.measureText(d.name).width, h, name: d.name, font, day: true };
      boxes.push(d.label);
    }
    for (const d of this.days) for (const it of d.items) {
      it.label = null;
      const name = (d.named || d.scale * z >= NAMES * 0.98) && it.kind === 'done' && nameOf(it.look)?.[0]; const own = it.own * z;
      if (!name || own < 13) continue;
      const font = `${Math.round(10 + Math.min(4, own / 12))}px "Theme italic", Georgia, serif`;
      c.font = font;
      const w = c.measureText(name).width; const h = 13; const x = it.x * z;
      const low = it.y * z + own * 0.98 + 8;
      for (const [dx, y] of [[0, low], [w * 0.22, low], [-w * 0.22, low], [w * 0.4, low], [-w * 0.4, low], [0, it.y * z - own - 6]]) {
        const a = { x: x + dx, y, w, h, name, font };
        if (out(a) || (!close && (hit(a, t.x, t.y, t.ring - 8) || meet(a, { x: t.x, y: t.button, w: 124, h: 62 }))) || this.items.some((o) => o !== it && hit(a, o.x * z, o.y * z, o.own * z * 0.94)) || pictures.some((d) => meet(a, d)) || boxes.some((b) => meet(a, b))) continue;
        it.label = a; boxes.push(a);
        break;
      }
    }
    this.written = z;
  }

  /** A dotted line from every island to the nearest one that was there before it that day, so that each day hangs together. */
  sail() {
    const { t } = this;
    for (const day of this.days) { const { items, plate } = day; day.course = items.flatMap((b, i) => {
      const line = (a, bend) => { const dx = b.x - a.x; const dy = b.y - a.y; const l = Math.hypot(dx, dy); const from = a.own * 0.98; const to = l - b.own * 0.98; return [a.x + (dx / l) * from, a.y + (dy / l) * from, (a.x + b.x) / 2 - dy * bend, (a.y + b.y) / 2 + dx * bend, a.x + (dx / l) * to, a.y + (dy / l) * to]; };
      const clear = (a, [x0, y0, x1, y1, x2, y2]) => [0.08, 0.2, 0.32, 0.44, 0.56, 0.68, 0.8, 0.92].every((k) => {
        const x = x0 * (1 - k) ** 2 + 2 * x1 * k * (1 - k) + x2 * k * k; const y = y0 * (1 - k) ** 2 + 2 * y1 * k * (1 - k) + y2 * k * k;
        return Math.hypot(x - t.x, y - t.y) > t.ring && away(plate, x, y) > 2 && this.decor.every((d) => away(d, x, y) > 3) && items.every((o) => o === a || o === b || Math.hypot(o.x - x, o.y - y) > o.own);
      });
      const gap = (a) => Math.hypot(a.x - b.x, a.y - b.y) - a.own;
      for (const a of items.slice(0, i).sort((p, q) => gap(p) - gap(q))) for (const bend of [0.1, -0.1, 0.24, -0.24]) { const l = line(a, bend); if (clear(a, l)) return [l]; }
      return [];
    }); }
  }

  /** Where the pictures go when nothing else is there, the most important first. Smaller ones stay in the same corner. */
  decorate(k) {
    const r = random(97); const spots = [];
    for (const a of this.art) {
      const wide = Math.min(a.size, this.w * (a.share || 0.2)); const tall = (wide * a.im.naturalHeight) / a.im.naturalWidth; const [nx, ny] = a.near || [0.5, 0.5];
      let best = null; let top = -Infinity;
      for (let i = 0; i < 500; i++) {
        const d = { x: r() * this.w, y: r() * this.h, wide, tall, im: a.im, flip: a.turns && r() < 0.5 };
        if (d.x < EDGE + wide / 2 + 4 || d.x > this.w - EDGE - wide / 2 - 4 || d.y < EDGE + tall / 2 + 14 || d.y > this.h - EDGE - tall / 2 - 4) continue;
        const { t } = this;
        let room = Math.min(away(d, t.x, t.y) - t.ring, away(d, t.x, t.button) - 60, away(d, 14, this.h / 2) - 40, away(d, this.w - 14, this.h / 2) - 40, away(d, this.w / 2, this.h) - 50, away(d, 40, 10) - 30, away(d, this.w - 30, this.h - 30) - 24, away(d, 30, this.h - 30) - 24);
        for (const s of spots) room = Math.min(room, Math.max(Math.abs(s.x - d.x) - (s.wide + wide) / 2, Math.abs(s.y - d.y) - (s.tall + tall) / 2) - 24);
        if (room < 4) continue;
        const score = -Math.hypot(d.x - nx * this.w, d.y - ny * this.h);
        if (score > top) { top = score; best = d; }
      }
      if (best) spots.push(best);
    }
    return k === 1 ? spots : spots.map((d) => ({ ...d, wide: d.wide * k, tall: d.tall * k, x: d.x + (Math.sign(d.x - this.w / 2) * d.wide * (1 - k)) / 2, y: d.y + (Math.sign(d.y - this.h / 2) * d.tall * (1 - k)) / 2 }));
  }

  /** The water that the islands of one day take up. */
  box(d) { const all = (f, side) => f(...d.items.map(side)); return { x0: all(Math.min, (i) => i.x - i.own), y0: all(Math.min, (i) => i.y - i.own), x1: all(Math.max, (i) => i.x + i.own), y1: all(Math.max, (i) => i.y + i.own) }; }

  wake() { if (!this.running && this.active) { this.running = true; requestAnimationFrame((t) => this.frame(t)); } }
  frame(t) {
    this.running = false;
    if (!this.active) return;
    const moving = this.roam.step(t);
    if (this.draw(t) || moving) this.wake();
  }

  draw(t) {
    const c = this.ctx; const { dpr, roam, w: W, h: H } = this; const { z } = roam;
    const ink = theme.t.colors.ink || '0,0,0';
    const near = Math.min(1, Math.max(0, (z - 1) * 2.5)); // 0 with the clock, 1 once you are close
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.save();
    c.beginPath(); c.rect(13, 13, W - 26, H - 26); c.clip();
    c.imageSmoothingQuality = 'high';
    let again = false;
    const go = this.sailing ? Math.min(1, (t - this.sailing) / SAIL) : 1; const part = ease(Math.max(0, go));
    if (go < 1) again = true; else if (this.sailing) { this.sailing = 0; for (const it of this.items) it.from = null; }
    for (const d of near > 0 ? [...this.decor, ...this.hidden] : this.decor) {
      const x = roam.sx(d.x); const y = roam.sy(d.y);
      if (Math.abs(x - W / 2) > (W + d.wide * z) / 2 || Math.abs(y - H / 2) > (H + d.tall * z) / 2) continue;
      c.save(); c.translate(x, y); if (d.flip) c.scale(-1, 1); c.globalAlpha = 0.86 * (d.far ? near : 1); c.drawImage(d.im, (-d.wide * z) / 2, (-d.tall * z) / 2, d.wide * z, d.tall * z); c.restore();
    }
    const until = performance.now() + 12;
    const where = (it) => (it.from ? { x: it.from.x + (it.x - it.from.x) * part, y: it.from.y + (it.y - it.from.y) * part, own: it.from.own + (it.own - it.from.own) * part } : it);
    // Shallow water binds the islands of a day together.
    if (this.o.shoal) for (const wide of [1, 0.7, 0.4]) {
      c.fillStyle = `rgba(${this.o.shoal},${0.066 * (1 - near * 0.4)})`; c.beginPath();
      for (const d of this.days) for (const it of d.items) { const p = where(it); const x = roam.sx(p.x); const y = roam.sy(p.y); const r = p.own * (it.kind === 'done' ? 0.94 : 0.8) * z + wide * (d.named ? 17 : 9) * z ** 0.4; c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); }
      c.fill();
    }
    // The day's course, from island to island.
    if (go >= 1) {
      c.strokeStyle = `rgba(${ink},.92)`; c.lineCap = 'round';
      for (const d of this.days) {
        const small = d.scale * z < 0.7; c.lineWidth = small ? 1.6 : 2; c.setLineDash([0.1, small ? 3.6 : 4.6]);
        for (const l of d.course || []) { c.beginPath(); c.moveTo(roam.sx(l[0]), roam.sy(l[1])); c.quadraticCurveTo(roam.sx(l[2]), roam.sy(l[3]), roam.sx(l[4]), roam.sy(l[5])); c.stroke(); }
      }
      c.setLineDash([]);
    }
    for (const it of this.items) {
      const p = where(it);
      const x = roam.sx(p.x); const y = roam.sy(p.y); const own = p.own * z;
      if (x < -own * 1.4 || x > W + own * 1.4 || y < -own * 1.4 || y > H + own * 1.4) continue;
      const want = it.own * z; const key = `${want.toFixed(1)}|${dpr}`;
      if (it.key !== key && (!it.art || (roam.still && go >= 1))) { if (performance.now() > until) again = true; else { it.art = sprite(it.kind, it.look, want / 1.02, dpr); it.key = key; it.drawn = want; } }
      if (!it.art) continue;
      const age = it.born ? Math.min(1, Math.max(0, (t - it.born) / GROW)) : 1;
      if (age < 1) again = true;
      const w = (it.art.width / dpr) * (own / it.drawn);
      c.globalAlpha = age;
      c.drawImage(it.art, x - w / 2, y - w / 2, w, w);
    }
    c.globalAlpha = 1;
    if (roam.still && go >= 1) this.write(z, ink);
    c.restore();
    return again;
  }

  write(z, ink) {
    const c = this.ctx; const { roam } = this;
    if (this.written !== z) this.letter(z);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    const dx = roam.sx(0); const dy = roam.sy(0);
    for (const { label } of [...this.days, ...this.items]) {
      if (!label) continue;
      const at = [label.name, label.x + dx, label.y + dy + 4];
      if (at[1] < -80 || at[1] > this.w + 80 || at[2] < -20 || at[2] > this.h + 20) continue;
      c.font = label.font;
      c.globalCompositeOperation = 'destination-out'; c.lineWidth = 5; c.strokeStyle = '#000'; c.strokeText(...at); // the course stops short of the lettering
      c.globalCompositeOperation = 'source-over'; c.fillStyle = label.day ? theme.t.colors.link || `rgb(${ink})` : `rgba(${ink},.95)`; c.fillText(...at);
    }
  }

  at(e) { const [x, y] = this.roam.under(e); const slack = 3 / this.roam.z; return this.items.find((i) => Math.hypot(i.x - x, i.y - y) < i.own + slack); }
  dayAt(e) { const [x, y] = this.roam.under(e); const { z } = this.roam; return this.days.find((d) => d.label && Math.abs(d.label.x - x * z) < d.label.w / 2 + 6 && Math.abs(d.label.y - y * z) < d.label.h / 2 + 5); }
  point(e) {
    const it = this.at(e); const name = it && nameOf(it.look); const day = !it && this.dayAt(e); const rare = it && rareLabel(it.look);
    this.canvas.style.cursor = it || day ? 'pointer' : this.roam.on ? 'move' : '';
    this.canvas.title = it ? `${name ? `${name[0]}, ` : ''}${fmtDur(it.sec, ' ')}${rare ? `\n${rare}` : ''}\nDouble-click for more` : day ? `${day.name}, ${day.items.length} ${day.items.length === 1 ? theme.t.pieces.one : theme.t.pieces.many}, ${fmtDur(day.items.reduce((n, i) => n + i.sec, 0), ' ')}\nClick to look closer` : '';
  }
}
