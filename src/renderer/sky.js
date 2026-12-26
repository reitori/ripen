// A home screen where finished sessions hang in the sky instead of falling.
// Every piece has a place it keeps. It can be dragged and flung, and then
// drifts back. The sessions of one day hang close together, and thin lines join
// the finished ones, so each day is a constellation of its own. The days spread
// evenly over the sky (see clusters.js). Options: size and lines (opacity).
//
// The sky zooms out as the hours add up: the more there is in it, the smaller
// and fainter the older days get, while today stays larger and in front.
// Pointing at a small one brings it closer and shows the lines of its day, and
// roam.js lets you come closer to the whole sky.
import { app } from './state.js';
import { lookOf, PAINTERS, sprite } from './pieces.js';
import { pieceStyle, theme } from './theme.js';
import { Pile, radiusFor } from './pile.js';
import { anchors, arrange, cluster } from './clusters.js';
import { Roam } from './roam.js';
import { monthStart, weekStartOf } from '../shared/stats.js';

const { Bodies, Body, Composite, Events, Query } = window.Matter;
const BLOOM = 1500; // how long a piece takes to light up, in milliseconds
const GROUND = 0.89; // where the sky ends and the landscape begins, from the top
const TOUCH = 0.62; // the part of a piece that can be grabbed and bumps into others
const FULL = 0.54; // how much of the free sky the days may take up before it zooms out
const LEAST = 0.2; // as far as it zooms out
const LATE = 18; // about this many of the latest pieces before today are at a middle distance
const CLOSE = 46; // the size a small piece grows to under the pointer, in pixels
const MOST = 96; // the largest a piece gets when you come closer, which is as far as the photos stay sharp

const dayOf = (t) => new Date(t).toDateString();
// Where the days were, as shares of the window, so that they are still there after a restart.
const PLACES = 'sky-places';
const recall = () => { try { return JSON.parse(localStorage.getItem(PLACES)) || {}; } catch { return {}; } };

/** A picture for a view from close by. It is not kept in the store of sprites, which would fill up with every size there was. */
function closeUp(kind, look, r, dpr) {
  const style = pieceStyle(kind);
  const cv = document.createElement('canvas');
  cv.width = cv.height = Math.ceil(r * dpr * 2.6);
  const c = cv.getContext('2d');
  c.translate(cv.width / 2, cv.height / 2);
  PAINTERS[style.draw].draw(c, r * dpr, style, kind, look);
  return cv;
}

export class Sky extends Pile {
  constructor(canvas) {
    super(canvas);
    this.engine.gravity.scale = 0;
    Composite.remove(this.engine.world, [this.floor, this.button]);
    Events.on(this.engine, 'beforeUpdate', () => {
      for (const { body, home } of this.items.values()) {
        if (!home || body.isSleeping || this.drag?.bodyB === body) continue;
        Body.applyForce(body, body.position, { x: (home.x - body.position.x) * body.mass * 5e-6, y: (home.y - body.position.y) * body.mass * 5e-6 });
      }
    });
    canvas.addEventListener('pointerleave', () => this.point(null), { signal: this.stop.signal });
    this.roam = new Roam(canvas, {
      changed: () => { this.quietFrames = 0; this.start(); },
      at: (e) => this.piece(this.at(e)),
      grabs: () => !!this.drag, // grab() has run by then
      target: () => this.latest(),
      limits: () => { const most = Math.min(4, Math.max(2.6, 1.3 / (this.zoom || 1))); return { near: Math.min(most, 2.2), most }; },
    });
    this.ready = true;
    this.layout();
  }

  fit() {} // see layout()
  resize() { super.resize(); if (this.ready) { this.roam.reset(); this.layout(); } }
  setActive(on) { if (!on) this.roam.reset(); super.setActive(on); }
  destroy() { this.roam.destroy(); super.destroy(); }
  radius(s) { return radiusFor(s.focusSec) * 2.9 * this.o.size * (theme.t.pieces[s.status].size || 1) * (lookOf(s).rare?.size || 1); }

  sync() {
    this.roam.sync();
    const { settings, sessions } = app.s;
    const from = settings.monthTomatoes ? monthStart(Date.now()) : weekStartOf(Date.now(), settings.weekStart);
    const want = new Map(sessions.filter((s) => s.start >= from && s.start <= Date.now() + 6e4 && (s.status === 'done' || settings.showAbandoned)).map((s) => [s.id, s]));
    let touched = dayOf(Date.now()) !== this.today;
    for (const [id, it] of this.items) {
      const s = want.get(id);
      if (!s || this.radius(s) !== it.r || s.status !== it.status || s.start !== it.start) { Composite.remove(this.engine.world, it.body); this.items.delete(id); touched = true; }
    }
    const fresh = [...want.values()].filter((s) => !this.items.has(s.id)).sort((a, b) => a.start - b.start);
    // The whole sky lights up within about two seconds, however full it is.
    const gap = Math.min(70, 2000 / Math.max(1, fresh.length));
    fresh.forEach((s, i) => {
      const r = this.radius(s);
      const body = Bodies.circle(0, 0, r * TOUCH, { frictionAir: 0.055, restitution: 0.5, density: 0.001, sleepThreshold: 45 });
      Composite.add(this.engine.world, body);
      this.items.set(s.id, { id: s.id, body, r, reach: r * TOUCH, status: s.status, kind: s.status, start: s.start, day: dayOf(s.start), look: lookOf(s), sec: s.focusSec, born: performance.now() + i * gap, near: 0 });
      touched = true;
    });
    if (touched) this.layout();
  }

  /** Everything a piece should stay clear of, as boxes with round corners: the clock, what is above and under it, and the main button. */
  clear() {
    const digits = Math.min(200, Math.max(96, this.w * 0.111));
    const y = -this.h * 0.659;
    return [{ x: 0, y, w: digits * 1.5, h: digits * 0.5 }, { x: 0, y: y - digits * 0.5 - 16, w: 46, h: 18 }, { x: 0, y: y + digits * 0.5 + 62, w: 100, h: 60 }, { x: 0, y: Math.max(-188, -this.h / 4), w: 72, h: 34 }];
  }

  /** Give every day its place in the sky, and every piece its place in its day and its size. */
  layout() {
    if (!this.w) return;
    const { w, h } = this;
    const list = [...this.items.values()].sort((a, b) => a.start - b.start);
    const fresh = this.placed !== `${w}x${h}`; // in a window of another size nothing drifts, it is just there
    this.placed = `${w}x${h}`;
    this.today = dayOf(Date.now());

    // How each day looks. That changes only when the day does.
    const days = [...Map.groupBy(list, (it) => it.day)].map(([day, items]) => {
      const key = items.map((it) => `${it.id}/${it.r.toFixed(1)}/${it.status}`).join();
      const old = this.days?.get(day);
      if (old?.key === key) return { ...old, items }; // the pieces themselves may be new
      return { day, key, items, ...cluster(day, items.map((it) => ({ id: it.id, r: it.r, linked: it.status === 'done' }))) };
    });
    this.days = new Map(days.map((d) => [d.day, d]));
    let count = 0;
    for (const d of [...days].reverse()) { d.age = d.day === this.today ? 0 : count < LATE ? 1 : 2; if (d.age) count += d.items.length; }

    // The sky zooms out, in steps, until the days fit with some air between them.
    const boxes = [...this.clear(), { x: w * 0.32, y: -h * 0.12, w: w * 0.11, h: h * 0.045 }]; // and the highest mountain
    const area = { x0: -w / 2 + 10, x1: w / 2 - 10, y0: -h + 14, y1: -h * (1 - GROUND) };
    const widest = Math.max(60, Math.min(h * 0.24, (w / 2 - boxes[0].w) * 0.41)); // a day has to fit beside the clock
    // The days stay about where they are, and a new one starts where the sky is emptiest.
    const had = this.places ?? recall();
    const start = anchors(days.map(({ day }) => (had[day]?.every(Number.isFinite) ? { x: had[day][0] * w, y: had[day][1] * h } : null)), area, boxes, days[0]?.day);
    const sizes = (zoom) => days.map((d) => Math.min(zoom ** [0.35, 0.75, 1][d.age], widest / d.r));
    const found = arrange(start, (zoom) => sizes(zoom).map((f, i) => f * days[i].r), area, boxes, { full: FULL, least: LEAST });
    const scales = sizes(found.zoom);
    this.zoom = found.zoom;
    if (days.length) {
      this.places = Object.fromEntries(days.map(({ day }, i) => [day, [found.at[i].x / w, found.at[i].y / h]]));
      localStorage.setItem(PLACES, JSON.stringify(this.places));
    }
    days.forEach((d, n) => {
      const { x, y } = found.at[n]; const f = scales[n];
      d.items.forEach((it, i) => {
        const before = it.home;
        it.home = { x: x + d.at[i].x * f, y: y + d.at[i].y * f };
        if (!before || fresh) Body.setPosition(it.body, it.home);
        it.from = d.items[d.from[i]] || null;
        it.age = d.age;
        it.size = Math.max(it.r * f, 7);
        it.now ??= it.size;
        const reach = Math.max(it.size * TOUCH, Math.min(it.size * 0.85, 12));
        if (Math.abs(reach - it.reach) > 0.01) { Body.scale(it.body, reach / it.reach, reach / it.reach); it.reach = reach; }
      });
    });
    this.roam.offer(this.zoom < 0.75);
    this.wake();
  }

  /** The box around the latest day, for "Look closer". */
  latest() {
    const day = [...this.items.values()].reduce((a, b) => (b.start > (a?.start || 0) ? b : a), null)?.day;
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const it of this.items.values()) {
      if (it.day !== day) continue;
      const x = it.home.x + this.w / 2; const y = it.home.y + this.h;
      box.x0 = Math.min(box.x0, x - it.size); box.x1 = Math.max(box.x1, x + it.size); box.y0 = Math.min(box.y0, y - it.size); box.y1 = Math.max(box.y1, y + it.size);
    }
    return day ? box : null;
  }

  at(e) { if (!this.roam) return super.at(e); const [x, y] = this.roam.under(e); return { x: x - this.w / 2, y: y - this.h }; }
  piece(p) { return [...this.items.values()].find((i) => Query.point([i.body], p).length) || null; }

  move(e) { super.move(e); if (!this.drag) this.point(this.at(e)); }
  /** Bring the piece at this point closer. */
  point(p) {
    const over = p && this.piece(p);
    if (over === (this.over || null)) return;
    this.over = over;
    this.quietFrames = 0;
    this.start();
  }

  frame(t) { this.moving = this.roam.step(t); super.frame(t); }

  draw() {
    const c = this.ctx;
    const { dpr, roam } = this;
    const { z } = roam;
    const seen = (r) => Math.min(r * z, Math.max(r, MOST)); // how large a piece is in this view
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.items.size) return;
    const now = performance.now();
    const until = now + 9;
    this.waiting = !!this.moving;
    const lit = (it) => { const t = Math.min(1, Math.max(0, (now - it.born) / BLOOM)); if (t < 1) this.waiting = true; return 1 - (1 - t) ** 3; };
    const at = ({ body: { position: p } }) => [roam.sx(p.x + this.w / 2) * dpr, roam.sy(p.y + this.h) * dpr];
    const ease = (v, to, by, end) => { if (Math.abs(to - v) < end) return to; this.waiting = true; return v + (to - v) * by; };
    const day = this.over?.day;
    // The oldest are at the back, and the one under the pointer is in front.
    const items = [...this.items.values()].sort((a, b) => (a === this.over) - (b === this.over) || b.age - a.age || a.start - b.start);
    for (const it of items) { it.now = ease(it.now, it.size, 0.07, 0.15); it.near = ease(it.near, it === this.over ? 1 : 0, 0.2, 0.01); it.line = ease(it.line ?? 0, it.day === day ? 1 : 0, 0.15, 0.01); }

    // The lines of a day, from edge to edge of its pieces. Today's are the brightest, and those of a day you point at light up.
    const plain = this.o.lines ?? 0.34;
    const crowd = (1 - this.zoom) / 0.4; // 0 in an open sky, 1 and more in a busy one
    c.lineWidth = 0.9 * dpr; c.lineCap = 'round';
    for (const it of items) {
      if (!it.from || !this.items.has(it.from.id)) continue;
      const light = Math.max(it.line * 0.75, plain * [2, 1.6, 1.3][it.age]);
      const [x1, y1] = at(it.from); const [x2, y2] = at(it);
      const d = Math.hypot(x2 - x1, y2 - y1); const a = seen(it.from.now) * 0.7 * dpr; const b = seen(it.now) * 0.7 * dpr;
      if (d < a + b + 2 * dpr) continue;
      const ux = (x2 - x1) / d; const uy = (y2 - y1) / d;
      const reach = a + (d - a - b) * lit(it);
      c.strokeStyle = `rgba(196,214,255,${light.toFixed(3)})`;
      c.beginPath(); c.moveTo(x1 + ux * a, y1 + uy * a); c.lineTo(x1 + ux * reach, y1 + uy * reach); c.stroke();
    }

    for (const it of items) {
      const t = lit(it);
      if (t <= 0) continue;
      const [x, y] = at(it);
      const wide = seen(it.now) * dpr * 1.4;
      if (z > 1 && (x < -wide || y < -wide || x > this.canvas.width + wide || y > this.canvas.height + wide)) continue;
      // Older given-up stars lose their ring in a busy sky, and have it again from close by.
      const bare = it.status !== 'done' && it.age === 2 && crowd > 0.5 && z < 1.8;
      const sharp = seen(it.size);
      const key = `${sharp.toFixed(2)}|${dpr}|${bare}`;
      // While the view moves, the pictures there are will do.
      if (it.key !== key && (roam.still || !it.art)) {
        if (performance.now() < until) { it.art = (z > 1 && !it.look.rare ? closeUp : sprite)(it.kind, bare ? { ...it.look, progress: 0 } : it.look, sharp, dpr); it.key = key; it.drawn = sharp; } else this.waiting = true;
      }
      // A star first, which then opens into the photo.
      if (t < 1) {
        const g = c.createRadialGradient(x, y, 0, x, y, seen(it.now) * 0.8 * dpr);
        g.addColorStop(0, `rgba(235,242,255,${0.95 * (1 - t)})`); g.addColorStop(0.12, `rgba(200,218,255,${0.4 * (1 - t)})`); g.addColorStop(1, 'rgba(160,190,255,0)');
        c.fillStyle = g; c.fillRect(x - wide, y - wide, wide * 2, wide * 2);
      }
      let art = it.art; let drawn = it.drawn;
      if (!art) continue;
      const size = seen(it.now) + Math.max(0, CLOSE - seen(it.now)) * it.near;
      if (it.near > 0 && size > sharp * 1.05) { const big = Math.max(CLOSE, sharp); art = sprite(it.kind, it.look, big, dpr); drawn = big; }
      const f = (size / drawn) * (0.45 + 0.55 * t);
      const far = ([0, 0.1, 0.26][it.age] * Math.min(1, crowd)) / z;
      c.globalAlpha = t * (1 - far * (1 - it.near));
      c.drawImage(art, x - (art.width * f) / 2, y - (art.height * f) / 2, art.width * f, art.height * f);
      c.globalAlpha = 1;
    }
  }
}
