// A home screen where every session is a dot in a web. Each kind of session is a hub
// with its name, the sessions of one day are a small branch on it, and hubs that
// share days are joined (see web-layout.js). Today's dots have the color of their
// tag and older ones turn gray. A running session has its place in the web already:
// its piece fills up there, inside a ring that closes when the time is up.
//
// Pointing at a dot lights up its day and dims the rest, and pointing at a hub
// lights up its sessions. A dot can be dragged, with its neighbors pulled along, and
// springs back. Nothing is drawn while the web is at rest. Coming closer (roam.js)
// opens each dot into its piece. Options: size and lines (opacity).
import { app, elapsedMs, tagOf } from './state.js';
import { lookOf, PAINTERS, rareLabel, sprite } from './pieces.js';
import { pieceStyle, theme } from './theme.js';
import { anchors, arrange } from './clusters.js';
import { bridges, burst, dotSize, hubSize } from './web-layout.js';
import { sessionPanel } from './panel.js';
import { Roam } from './roam.js';
import { fmtDur, monthStart, weekStartOf } from '../shared/stats.js';

const STEP = 1000 / 60;
const HOLD = 0.018; const PULL = 0.075; const CALM = 0.86; // how a dot is held in place, how lines pull, and how fast it settles
const OPEN = 1.9; // from this close on, dots open into their pieces
const CLOSE = 25; // the size a dot grows to under the pointer
const FULL = 0.5; const LEAST = 0.2; // how much of the free room the webs may take up before it zooms out, and how far
const PLACES = 'web-places';
const recall = () => { try { return JSON.parse(localStorage.getItem(PLACES)) || {}; } catch { return {}; } };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const dayOf = (t) => new Date(t).toDateString();
const LIVE = 17; // the size of the running session
const BIG = 1.35; // an open web is drawn this much larger than a busy one
const PAST = 0.3; // how much of its color a dot keeps after its day
/** How large a dot is. A rare find shows its picture, which takes more room. */
const sizeOf = (s, look, size) => Math.max(dotSize(s.focusSec) * (s.status === 'abandoned' ? 0.85 : 1), look?.rare ? 11 : 0, s.status === 'live' ? LIVE : 0) * size;
const clamp = (v) => Math.min(1, Math.max(0, v));

/** Every hub with its dots, in places of its own and joined to others. `where(webs)` gives the start of each one. */
function weave(items, area, boxes, widest, size, where) {
  const webs = [...Map.groupBy(items, (it) => it.tagId)].map(([id, dots]) => {
    const sec = dots.reduce((n, it) => n + (it.status === 'live' ? 0 : it.sec), 0);
    const tag = tagOf(id); const r = hubSize(sec) * size;
    return { id, tag, dots, r, days: new Set(dots.map((it) => it.day)), ...burst(`${id}`, r, dots.map((it) => ({ day: it.day, r: it.r })), tag.name.length * 4 * size), size: r };
  });
  const reach = webs.map((w) => w.r); // burst() gives the radius of the whole
  const scales = (zoom) => reach.map((r) => Math.min(zoom * BIG, widest / r));
  const found = arrange(where(webs), (zoom) => scales(zoom).map((f, i) => f * reach[i]), area, boxes, { full: FULL, least: LEAST });
  scales(found.zoom).forEach((f, i) => {
    const w = webs[i]; const { x, y } = found.at[i];
    Object.assign(w, { mx: x, my: y, radius: reach[i] * f, f, x: x + w.hub.x * f, y: y + w.hub.y * f, size: Math.max(4.5, w.size * Math.max(f, 0.6)) });
    w.dots.forEach((it, k) => { it.home = { x: x + w.at[k].x * f, y: y + w.at[k].y * f }; it.up = w.up[k] < 0 ? w.id : w.dots[w.up[k]].id; it.size = Math.max(2.4, it.r * f ** 0.8); });
  });
  return { webs, zoom: found.zoom, lines: bridges(webs, boxes, Math.max(420, (area.x1 - area.x0) * 0.42)).map(([i, j, n]) => ({ a: webs[i].id, b: webs[j].id, n })) };
}

/** Draws a web. A node has x, y, size, color, `lit` (how much of its color shows), `dim`, `grown` and `near`. */
function paint(c, { nodes, lines }, { at, z = 1, open: all = 0, dpr, ink, ground, gray, plain, font, names = 1 }) {
  const get = (id) => nodes.get(id);
  const line = (a, b, light, wide, color, dash) => {
    if (light <= 0.004) return;
    const [x1, y1] = at(a); const [x2, y2] = at(b); const d = Math.hypot(x2 - x1, y2 - y1); const ra = seen(a) * dpr; const rb = seen(b) * dpr;
    if (d <= ra + rb) return;
    const ux = (x2 - x1) / d; const uy = (y2 - y1) / d; const end = ra + (d - ra - rb) * b.grown;
    c.globalAlpha = light; c.lineWidth = wide * dpr; c.strokeStyle = color || `rgb(${ink})`; c.setLineDash(dash ? [0.1, 3.6 * dpr] : []);
    c.beginPath(); c.moveTo(x1 + ux * ra, y1 + uy * ra); c.lineTo(x1 + ux * end, y1 + uy * end); c.stroke();
  };
  const seen = (n) => (n.size + Math.max(0, CLOSE / z - n.size) * n.near) * z * (n.hub ? 1 : 0.3 + 0.7 * n.grown);
  c.lineCap = 'round';
  for (const { a, b, n } of lines) { const [p, q] = [get(a), get(b)]; line(p, q, plain * Math.min(0.85, 0.42 + n * 0.05) * (1 - 0.7 * Math.max(p.dim, q.dim)) * p.grown, 1); }
  for (const n of nodes.values()) {
    if (n.hub) continue;
    const up = get(n.up); if (!up) continue;
    const bright = Math.max(clamp((n.lit - PAST) / (1 - PAST)) * 0.75, n.show); const gone = n.status === 'abandoned';
    line(up, n, (plain + (0.85 - plain) * bright * 0.7) * (1 - 0.72 * n.dim) * (gone ? 1.25 : 1), gone ? 1.5 : 1.1 + bright * 0.3, bright > 0.5 ? n.color : null, gone);
  }
  c.setLineDash([]);
  for (const n of nodes.values()) {
    const [x, y] = at(n); const r = seen(n); const light = 1 - 0.74 * n.dim;
    if (r <= 0.3 || x < -99 || y < -99 || x > c.canvas.width + 99 || y > c.canvas.height + 99) continue;
    if (n.status === 'live') {
      const whole = r * dpr; c.lineWidth = 1.4 * dpr; c.strokeStyle = n.color;
      c.globalAlpha = 0.2 * n.grown; c.beginPath(); c.arc(x, y, whole, 0, 7); c.stroke();
      c.globalAlpha = n.grown; c.beginPath(); c.arc(x, y, whole, -Math.PI / 2, Math.PI * (2 * n.share - 0.5)); c.stroke();
      c.save(); c.translate(x, y); PAINTERS.knot.draw(c, whole * 0.8, pieceStyle('done'), 'abandoned', { seed: n.look.seed, progress: n.share, minutes: (n.sec / 60) * n.share, color: n.color, live: true }); c.restore();
      continue;
    }
    const open = n.hub ? 0 : n.look.rare ? 1 : Math.max(all, n.near);
    if (open < 1) {
      c.globalAlpha = light * (1 - open) * (n.hub ? n.grown : 1);
      if (n.hub || n.status === 'done') {
        if (n.lit < 1) { c.fillStyle = gray; c.beginPath(); c.arc(x, y, r * dpr, 0, 7); c.fill(); }
        if (n.lit > 0) { c.globalAlpha *= n.lit; c.fillStyle = n.color; c.beginPath(); c.arc(x, y, r * dpr, 0, 7); c.fill(); }
      } else {
        c.lineWidth = 1.3 * dpr; c.strokeStyle = n.lit > 0.5 ? n.color : gray; c.beginPath(); c.arc(x, y, Math.max(1.5, r * 0.8) * dpr, 0, 7); c.stroke();
      }
    }
    if (open > 0) {
      c.globalAlpha = light * open;
      if (n.look.rare) { const big = Math.max(9, r * 1.25); const im = sprite('done', n.look, Math.ceil(big / 4) * 4, dpr); const f = big / (Math.ceil(big / 4) * 4); c.drawImage(im, x - (im.width * f) / 2, y - (im.height * f) / 2, im.width * f, im.height * f); } else {
        c.save(); c.translate(x, y); PAINTERS.knot.draw(c, Math.max(r * 1.25, 13 * all) * dpr, pieceStyle(n.status), n.status, { ...n.look, color: n.color }); c.restore();
      }
    }
  }
  // The names, with the lines interrupted around them.
  c.textAlign = 'center'; c.textBaseline = 'top'; c.lineJoin = 'round';
  for (const n of nodes.values()) {
    if (!n.hub) continue;
    const [x, y] = at(n); const px = 11 * dpr * Math.min(1.5, z ** 0.4) * names; c.font = `600 ${px}px ${font}`;
    const top = y + (n.size * z + 5) * dpr;
    c.globalAlpha = n.grown; c.strokeStyle = ground; c.lineWidth = 5 * dpr; c.strokeText(n.name, x, top);
    c.globalAlpha = n.grown * (0.82 - 0.5 * n.dim + 0.18 * n.show); c.fillStyle = `rgb(${ink})`; c.fillText(n.name, x, top);
  }
  c.globalAlpha = 1;
}
const inks = (o) => { const css = getComputedStyle(document.documentElement); const v = (n) => css.getPropertyValue(n).trim(); return { ink: v('--ink'), ground: v('--bg'), gray: o.gray || v('--mid'), plain: o.lines ?? 0.34, font: v('--font') || 'sans-serif' }; };

export class Web {
  constructor(canvas, places) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.o = { size: 1, ...theme.t.scene };
    this.places = places; this.items = new Map(); this.nodes = new Map(); this.lines = [];
    this.active = true; this.running = false; this.presses = []; this.open = 0;
    this.stop = new AbortController(); const { signal } = this.stop;
    this.sizes = new ResizeObserver(() => this.resize()); this.sizes.observe(canvas);
    canvas.addEventListener('pointerdown', (e) => this.grab(e), { signal });
    canvas.addEventListener('pointermove', (e) => this.move(e), { signal });
    canvas.addEventListener('pointerleave', () => this.point(null), { signal });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { if (this.drag) { this.drag = null; this.wake(); } }, { signal });
    canvas.addEventListener('dblclick', (e) => this.twice(e), { signal });
    this.roam = new Roam(canvas, { changed: () => this.wake(), at: (e) => this.under(e), grabs: () => !!this.drag, target: () => this.latest(), limits: () => ({ near: 2.2, most: Math.min(6, Math.max(4, 3 / (this.zoom || 1))) }) });
    this.resize();
  }

  destroy() { this.setActive(false); this.stop.abort(); this.sizes.disconnect(); this.roam.destroy(); this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  setActive(on) { this.active = on; if (on) this.wake(); else { clearTimeout(this.tick); this.roam?.reset(); } }
  /** Where the dots are now, by session, measured from the middle of the bottom edge, for the next theme. */
  where() { return new Map([...this.items.values()].map((it) => [it.id, { x: it.x, y: it.y, angle: 0 }])); }
  settle() { this.draw(); }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.dpr = devicePixelRatio || 1; this.w = w; this.h = h;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.roam.reset(); this.layout(true);
  }

  /** What there is to show, and the running session, which has its place already. */
  sync() {
    this.roam.sync();
    const { settings, sessions, engine: e } = app.s;
    const from = settings.monthTomatoes ? monthStart(Date.now()) : weekStartOf(Date.now(), settings.weekStart);
    const list = sessions.filter((s) => s.start >= from && s.start <= Date.now() + 6e4 && (s.status === 'done' || settings.showAbandoned));
    if (e.phase === 'focus' && !list.some((s) => s.id === e.sessionId)) list.push({ id: e.sessionId, tagId: e.tagId, start: e.startedAt, status: 'live', focusSec: e.plannedSec || 1500 });
    const key = `${dayOf(Date.now())}|${list.map((s) => `${s.id}/${s.tagId}/${s.start}/${s.focusSec}/${s.status}`).join()}|${JSON.stringify(app.s.tags.map((t) => [t.id, t.name, t.color]))}`;
    if (key !== this.key) {
      this.key = key;
      const old = this.items;
      this.items = new Map(list.sort((a, b) => a.start - b.start).map((s) => {
        const was = old.get(s.id); const look = lookOf(s.status === 'live' ? { ...s, status: 'done' } : s);
        return [s.id, { ...was, id: s.id, tagId: s.tagId, start: s.start, day: dayOf(s.start), sec: s.focusSec, status: s.status, look, r: sizeOf(s, look, this.o.size), grown: was && was.status === s.status ? was.grown : 0 }];
      }));
      this.layout();
    }
    this.wake();
  }

  /** Everything the web should stay clear of, as boxes: the clock, what is above and under it, and the main button. */
  clear() {
    const { w, h } = this; const digits = Math.min(200, Math.max(96, w * 0.111)); const y = -h * 0.659;
    return [{ x: 0, y, w: digits * 1.5, h: digits * 0.5 }, { x: 0, y: y - digits * 0.5 - 16, w: 46, h: 18 }, { x: 0, y: y + digits * 0.5 + 62, w: 100, h: 60 }, { x: 0, y: Math.max(-188, -h / 4), w: 72, h: 34 }];
  }

  layout(jump = false) {
    if (!this.w || !this.key) return;
    const { w, h } = this; const items = [...this.items.values()]; const boxes = this.clear();
    const area = { x0: -w / 2 + 26, x1: w / 2 - 26, y0: -h + 26, y1: -26 };
    const widest = Math.max(70, Math.min(h * 0.36, (w / 2 - boxes[0].w) * 0.47));
    const had = this.spots ?? recall(); const today = dayOf(Date.now());
    // Webs stay about where they are, and a new one starts where there is the most room.
    const web = weave(items, area, boxes, widest, this.o.size, (webs) => anchors(webs.map(({ id }) => (had[id]?.every?.(Number.isFinite) ? { x: had[id][0] * w, y: had[id][1] * h } : null)), area, boxes, webs[0]?.id));
    this.zoom = web.zoom; this.lines = web.lines;
    this.spots = { ...had, ...Object.fromEntries(web.webs.map((x) => [x.id, [x.mx / w, x.my / h]])) };
    localStorage.setItem(PLACES, JSON.stringify(this.spots));
    const nodes = new Map(); const now = performance.now(); let n = 0;
    const put = (id, node, more, from) => {
      const was = this.nodes.get(id); const { home } = more.home ? more : node;
      const start = was && !jump ? was : (!jump && !calm.matches && from) || home;
      const { vx = 0, vy = 0, near = 0, dim = 0, show = 0, lit = more.want } = was || {};
      nodes.set(id, Object.assign(node, more, { x: start.x, y: start.y, vx, vy, near, dim, show, lit }));
      return !was;
    };
    for (const x of web.webs) {
      const hub = this.nodes.get(x.id) || { hub: true, id: x.id, grown: 0, born: now };
      put(x.id, hub, { name: x.tag.name, color: x.tag.color, size: x.size, home: { x: x.x, y: x.y }, want: 1 });
      for (const it of x.dots) if (put(it.id, it, { color: x.tag.color, want: it.day === today ? 1 : PAST }, this.places?.get(it.id) || nodes.get(it.up)?.home)) { it.born = now + Math.min(26, 1400 / items.length) * n; n += 1; }
    }
    this.places = null; this.nodes = nodes; this.over = this.over && nodes.get(this.over.id);
    if (this.drag) this.drag = nodes.get(this.drag.id) || null;
    this.look(); this.roam.offer(items.length > 6); this.wake();
  }

  /** What is lit and what is dimmed, from what the pointer is on. */
  look() {
    const o = this.over; const run = app.s.engine.phase === 'focus'; const near = new Set(o ? [o.id] : []);
    if (o) for (const n of this.nodes.values()) if (!n.hub && (o.hub ? n.tagId === o.id : n.day === o.day)) { near.add(n.id); near.add(n.tagId); }
    for (const n of this.nodes.values()) {
      n.toShow = near.has(n.id) && !n.hub ? 1 : 0; n.toNear = n === o && !n.hub && n.status !== 'live' ? 1 : 0;
      n.toDim = o ? (near.has(n.id) ? 0 : 1) : run && !n.hub && n.want < 1 ? 0.45 : 0; // while a session runs, the days before step back a little
      n.toLit = Math.max(n.want, n.toShow);
    }
  }

  wake() { this.quiet = 0; if (this.running || !this.active || !this.w) return; this.running = true; this.last = performance.now(); this.debt = 0; requestAnimationFrame((t) => this.frame(t)); }

  frame(t) {
    const moving = this.roam.step(t); let still = !this.drag && !moving;
    this.debt = Math.min(this.debt + Math.max(0, t - this.last), STEP * 4); this.last = t;
    while (this.debt >= STEP) { this.debt -= STEP; if (!this.step()) still = false; }
    this.draw();
    this.quiet = still ? this.quiet + 1 : 0;
    if (!this.active || this.quiet > 12) { this.running = false; this.next(); return; }
    requestAnimationFrame((x) => this.frame(x));
  }

  /** One step of the springs. Returns true when nothing moves any more. */
  step() {
    const now = performance.now(); let rest = true; const { roam } = this;
    const ease = (n, k, to, by) => { const d = to - n[k]; if (Math.abs(d) < 0.01) n[k] = to; else { n[k] += d * by; rest = false; } };
    for (const n of this.nodes.values()) { n.ax = 0; n.ay = 0; }
    for (const n of this.nodes.values()) {
      const x = n.x - n.home.x; const y = n.y - n.home.y; n.ax -= x * HOLD; n.ay -= y * HOLD;
      const up = !n.hub && this.nodes.get(n.up);
      if (up) { const dx = (up.x - up.home.x - x) * PULL; const dy = (up.y - up.home.y - y) * PULL; n.ax += dx; n.ay += dy; up.ax -= dx * 0.35; up.ay -= dy * 0.35; }
    }
    const { x: px, y: py } = this.pointer || {};
    for (const n of this.nodes.values()) {
      if (n === this.drag) { n.vx = 0; n.vy = 0; n.x = px; n.y = py; } else {
        n.vx = (n.vx + n.ax) * CALM; n.vy = (n.vy + n.ay) * CALM; n.x += n.vx; n.y += n.vy;
        if (Math.abs(n.vx) + Math.abs(n.vy) < 0.02 && Math.hypot(n.x - n.home.x, n.y - n.home.y) < 0.15) { n.x = n.home.x; n.y = n.home.y; n.vx = 0; n.vy = 0; } else rest = false;
      }
      if (now < n.born) { rest = false; continue; }
      if (calm.matches) n.grown = 1;
      ease(n, 'grown', 1, 0.09); ease(n, 'dim', n.toDim, 0.14); ease(n, 'show', n.toShow, 0.16); ease(n, 'lit', n.toLit, 0.12); ease(n, 'near', n.toNear, 0.2);
    }
    ease(this, 'open', roam.on && (roam.glide?.to.z ?? roam.z) > OPEN ? 1 : 0, 0.12);
    return rest;
  }

  /** While a session runs, its ring is drawn again each time it is half a pixel longer. */
  next() {
    clearTimeout(this.tick);
    const e = app.s?.engine; const live = this.active && [...this.items.values()].find((n) => n.status === 'live');
    if (!live || e.pausedAt) return;
    const wait = Math.max(1000, (live.sec * 1000) / (live.size * this.roam.z * 4 * Math.PI));
    if (elapsedMs(e) < live.sec * 1000) this.tick = setTimeout(() => { if (!this.running) { this.draw(); this.next(); } }, wait);
  }

  draw() {
    const { ctx: c, dpr, roam } = this;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.nodes.size) return;
    for (const n of this.items.values()) if (n.status === 'live') n.share = clamp(elapsedMs() / 1000 / n.sec);
    paint(c, this, { at: (n) => [roam.sx(n.x + this.w / 2) * dpr, roam.sy(n.y + this.h) * dpr], z: roam.on || roam.glide ? roam.z : 1, open: this.open, dpr, ...inks(this.o) });
  }

  /** The web of a week as a still picture, for the recap. */
  static async still(c, sessions, w, h, scale) {
    const o = { size: 1, ...theme.t.scene }; const last = dayOf(Math.max(...sessions.map((s) => s.start))); const grow = 1.5;
    const items = [...sessions].sort((a, b) => a.start - b.start).map((s) => { const look = lookOf(s); return { id: s.id, tagId: s.tagId, day: dayOf(s.start), sec: s.focusSec, status: s.status, look, r: sizeOf(s, look, o.size * grow) }; });
    const area = { x0: 14, x1: w - 14, y0: 14, y1: h - 14 };
    const web = weave(items, area, [], Math.min(w * 0.3, h * 0.47), o.size * grow, (webs) => anchors(webs.map(() => null), area, [], 'recap'));
    const base = { grown: 1, dim: 0, show: 0, near: 0 };
    const nodes = new Map(web.webs.flatMap((x) => [[x.id, { ...base, hub: true, name: x.tag.name, color: x.tag.color, size: x.size, x: x.x, y: x.y, lit: 1 }], ...x.dots.map((it) => [it.id, { ...base, ...it, ...it.home, color: x.tag.color, lit: it.day === last ? 1 : 0.6 }])]));
    const m = c.getTransform();
    paint(c, { nodes, lines: web.lines }, { at: (n) => [n.x, n.y], dpr: 1, names: 1.25, ...inks(o) });
    c.setTransform(m);
  }

  // ---- The pointer -------------------------------------------------------
  at(e) { const [x, y] = this.roam.under(e); return { x: x - this.w / 2, y: y - this.h }; }
  under(e) {
    const p = this.at(e); const z = this.roam.on ? this.roam.z : 1; let best = null; let top = Infinity;
    for (const n of this.nodes.values()) { const d = Math.hypot(n.x - p.x, n.y - p.y) - Math.max(n.size + 3 / z, 10 / z); if (d < 0 && d < top) { top = d; best = n; } }
    return best;
  }
  grab(e) {
    const n = this.under(e); this.presses = [this.presses[1], { id: n?.id, x: e.clientX, y: e.clientY }];
    if (!n || e.button) return;
    this.canvas.setPointerCapture(e.pointerId); this.drag = n; this.pointer = { x: n.x, y: n.y }; const p = this.at(e); this.hold = { x: n.x - p.x, y: n.y - p.y }; this.wake();
  }
  move(e) {
    if (this.drag) { const p = this.at(e); this.pointer = { x: p.x + this.hold.x, y: p.y + this.hold.y }; this.wake(); return; }
    this.point(this.roam.drag ? null : this.under(e));
  }
  point(n) {
    if (n === (this.over || null)) return;
    this.over = n; this.look(); this.wake();
    this.canvas.style.cursor = n ? 'grab' : '';
    const rare = n?.look && n.status === 'done' && rareLabel(n.look); const day = n && !n.hub && new Date(n.start).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const sum = n?.hub && [...this.items.values()].filter((i) => i.tagId === n.id && i.status !== 'live');
    this.canvas.title = !n ? '' : n.hub ? `${n.name}, ${fmtDur(sum.reduce((a, i) => a + i.sec, 0), ' ')}` : n.status === 'live' ? 'This session' : `${tagOf(n.tagId).name}, ${fmtDur(n.sec, ' ')}\n${day}${rare ? `\n${rare}` : ''}\nDouble-click for more`;
  }
  twice(e) {
    const [first, last] = this.presses; const n = last?.id && this.nodes.get(last.id);
    if (n && !n.hub && n.status !== 'live' && first?.id === last.id && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6) sessionPanel(n.id, e.clientX);
  }
  /** The box around the web of the latest session, for "Look closer". */
  latest() {
    const last = [...this.items.values()].at(-1); if (!last) return null;
    const own = [...this.nodes.values()].filter((n) => (n.hub ? n.id : n.tagId) === last.tagId);
    const X = own.map((n) => n.home.x + this.w / 2); const Y = own.map((n) => n.home.y + this.h);
    return { x0: Math.min(...X) - 14, x1: Math.max(...X) + 14, y0: Math.min(...Y) - 14, y1: Math.max(...Y) + 26 };
  }
}
