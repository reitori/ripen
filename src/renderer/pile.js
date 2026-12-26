// The heap on the home screen, one of the scenes a theme can choose (see
// scenes.js). Options: gravity, bounce, size and turn (a number keeps pieces
// upright, leaning at most that far). World origin is the middle of the
// window's bottom edge, so resizing the window does not disturb the heap.
import { app } from './state.js';
import { drawPiece, lookOf, nameOf, rareLabel, sprite } from './pieces.js';
import { theme } from './theme.js';
import { sessionPanel } from './panel.js';
import { fmtDur, monthStart, weekStartOf } from '../shared/stats.js';

const { Bodies, Body, Composite, Constraint, Engine, Query, Sleeping } = window.Matter;
const STEP = 1000 / 60;
const BUTTON = { w: 116, h: 54, y: -188 }; // the Start button, which sits lower in a small window (see .main-button)
const WALL = 400;

export function radiusFor(sec) { return Math.min(30, Math.max(12.5, 15.5 * Math.sqrt(sec / 1500))); }

export class Pile {
  /** `places` is where the pieces of the last scene were, so a new theme can take over without dropping them again. */
  constructor(canvas, places) {
    this.places = places;
    const o = theme.t.scene;
    this.o = { gravity: 1, bounce: 0.28, size: 1, turn: true, ...o };
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = Engine.create({ enableSleeping: true, gravity: { x: 0, y: 1, scale: 0.0011 * this.o.gravity }, positionIterations: 8 });
    this.items = new Map();
    this.scale = 1;
    this.drag = null;
    this.presses = [];
    this.running = false;
    this.active = true;
    const fixed = { isStatic: true, friction: 0.5 };
    this.floor = Bodies.rectangle(0, WALL / 2, 20000, WALL, fixed);
    this.left = Bodies.rectangle(0, -5000, WALL, 12000, fixed);
    this.right = Bodies.rectangle(0, -5000, WALL, 12000, fixed);
    this.button = Bodies.rectangle(0, BUTTON.y, BUTTON.w, BUTTON.h, { ...fixed, chamfer: { radius: 26 } });
    Composite.add(this.engine.world, [this.floor, this.left, this.right, this.button]);
    this.stop = new AbortController();
    const { signal } = this.stop;
    this.sizes = new ResizeObserver(() => this.resize());
    this.sizes.observe(canvas);
    canvas.addEventListener('pointerdown', (e) => this.grab(e), { signal });
    canvas.addEventListener('pointermove', (e) => this.move(e), { signal });
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => this.drop(), { signal });
    canvas.addEventListener('dblclick', (e) => this.open(e), { signal });
    this.resize();
  }

  /** The same heap as a still picture, for the weekly recap: come to rest at once, then drawn on `c`, which is `w` by `h` and `scale` pixels to the point. */
  static async still(c, sessions, w, h, scale) {
    const o = { size: 1, turn: true, ...theme.t.scene };
    const size = (s, look) => radiusFor(s.focusSec) * o.size * (theme.t.pieces[s.status].size || 1) * (look.rare?.size || 1);
    const items = sessions.map((s) => { const look = lookOf(s); return { s, look, r: size(s, look) }; });
    const fill = Math.min(3.1, Math.sqrt((w * h * 0.6) / Math.max(1, items.reduce((n, i) => n + Math.PI * i.r * i.r, 0))));
    const engine = Engine.create({ gravity: { x: 0, y: 1, scale: 0.0014 }, positionIterations: 10 });
    const wall = (x, y, a, b) => Bodies.rectangle(x, y, a, b, { isStatic: true, friction: 0.4 });
    Composite.add(engine.world, [wall(w / 2, h + 200, w + 900, 400), wall(-200, h - 4000, 400, 9000), wall(w + 200, h - 4000, 400, 9000)]);
    const across = Math.max(3, Math.floor(w / (46 * fill)));
    let seed = 7; const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
    items.forEach((it, i) => {
      it.r *= fill;
      it.body = Bodies.circle(((i % across) + 0.5 + (random() - 0.5) * 0.4) * (w / across), h - 60 - Math.floor(i / across) * 62 * fill, it.r, { friction: 0.3, frictionAir: 0.01, restitution: 0.1, angle: random() * 1.6 - 0.8 });
      Composite.add(engine.world, it.body);
    });
    for (let i = 0; i < 700; i++) { Engine.update(engine, STEP); if (i % 100 === 99) await new Promise(requestAnimationFrame); }
    const lean = Number.isFinite(o.turn) ? o.turn : null;
    if (lean !== null) items.sort((a, b) => a.body.position.y - b.body.position.y);
    for (const [i, { s, look, r, body }] of items.entries()) {
      c.save(); c.translate(body.position.x, body.position.y); c.scale(1 / scale, 1 / scale);
      c.rotate(lean !== null ? Math.sin(body.angle) * lean : o.turn ? body.angle : 0);
      drawPiece(c, s.status, look, r * scale); c.restore();
      if (i % 6 === 5) await new Promise(requestAnimationFrame);
    }
  }

  /** Where everything is now, by session, measured from the middle of the bottom edge. */
  where() { return new Map([...this.items].map(([id, { body }]) => [id, { x: body.position.x, y: body.position.y, angle: body.angle }])); }
  destroy() { this.active = false; this.stop.abort(); this.sizes.disconnect(); this.items.clear(); this.draw(); }

  resize() {
    const { clientWidth: w, clientHeight: hh } = this.canvas;
    if (!w || !hh) return;
    const dpr = devicePixelRatio || 1;
    this.w = w; this.h = hh; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(hh * dpr);
    Body.setPosition(this.button, { x: 0, y: Math.max(BUTTON.y, -hh / 4) });
    Body.setPosition(this.left, { x: -w / 2 - WALL / 2, y: -5000 });
    Body.setPosition(this.right, { x: w / 2 + WALL / 2, y: -5000 });
    for (const { body, r } of this.items.values()) {
      const lim = w / 2 - r * this.scale;
      if (Math.abs(body.position.x) > lim) Body.setPosition(body, { x: Math.sign(body.position.x) * lim, y: body.position.y });
    }
    this.fit();
    this.wake();
  }

  /** Shrink everything a little when a busy month would cover the clock. */
  fit() {
    if (!this.w) return;
    let area = 0;
    for (const { r } of this.items.values()) area += Math.PI * r * r;
    const room = this.w * this.h * 0.32 * 0.8;
    const want = Math.min(1, Math.sqrt(room / Math.max(area, 1)));
    if (Math.abs(want - this.scale) < 0.02) return;
    const f = want / this.scale;
    this.scale = want;
    for (const { body } of this.items.values()) Body.scale(body, f, f);
  }

  radius(s) { return radiusFor(s.focusSec) * this.o.size * (theme.t.pieces[s.status].size || 1) * (lookOf(s).rare?.size || 1); }

  sync() {
    const { settings, sessions } = app.s;
    const from = settings.monthTomatoes ? monthStart(Date.now()) : weekStartOf(Date.now(), settings.weekStart);
    const want = new Map(sessions.filter((s) => s.start >= from && s.start <= Date.now() + 6e4 && (s.status === 'done' || settings.showAbandoned)).map((s) => [s.id, s]));
    let touched = false;
    for (const [id, it] of this.items) {
      const s = want.get(id);
      if (!s || this.radius(s) !== it.r || s.status !== it.status) { Composite.remove(this.engine.world, it.body); this.items.delete(id); touched = true; }
    }
    const fresh = [...want.values()].filter((s) => !this.items.has(s.id)).sort((a, b) => a.start - b.start);
    const height = this.h || 700;
    fresh.forEach((s, i) => {
      const r = this.radius(s);
      const kind = s.status;
      const across = Math.max(6, Math.floor((this.w || 1000) / 46));
      const span = (this.w || 1000) / 2 - 40;
      const x = fresh.length < 3 ? (Math.random() * 2 - 1) * Math.min(span, 220) + (Math.random() < 0.5 ? -90 : 90) : (((i % across) + Math.random() * 0.7) / across) * 2 * span - span;
      const y = -height - 40 - Math.floor(i / across) * 46 - Math.random() * 20;
      const body = Bodies.circle(x, y, r * this.scale, { friction: 0.35, frictionAir: 0.006, restitution: this.o.bounce, density: 0.001, sleepThreshold: 45, angle: Math.random() * 1.6 - 0.8 });
      const was = this.places?.get(s.id);
      if (was) { Body.setPosition(body, was); Body.setAngle(body, was.angle); }
      Composite.add(this.engine.world, body);
      this.items.set(s.id, { body, r, status: s.status, kind, look: lookOf(s), sec: s.focusSec });
      touched = true;
    });
    this.places = null;
    if (touched) { this.fit(); this.wake(); }
  }

  wake() {
    for (const { body } of this.items.values()) Sleeping.set(body, false);
    this.quietFrames = 0;
    this.start();
  }
  start() {
    if (this.running || !this.active) return;
    this.running = true; this.last = performance.now(); this.debt = 0;
    requestAnimationFrame((t) => this.frame(t));
  }
  setActive(on) { this.active = on; if (on) this.start(); }

  frame(t) {
    this.debt = Math.min(this.debt + t - this.last, STEP * 4);
    this.last = t;
    while (this.debt >= STEP) { Engine.update(this.engine, STEP); this.debt -= STEP; }
    this.draw();
    // Stop using the processor once the heap has come to rest.
    let still = !this.drag && !this.waiting;
    if (still) for (const { body } of this.items.values()) if (!body.isSleeping && body.speed > 0.12) { still = false; break; }
    this.quietFrames = still ? this.quietFrames + 1 : 0;
    if (!this.active || this.quietFrames > 90) { this.running = false; return; }
    requestAnimationFrame((x) => this.frame(x));
  }

  /** Draw everything at once, for the moment when a new theme takes over. */
  settle() { this.draw(2500); }

  draw(ms = 9) {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // Artwork is made as it comes into view, with a time limit for each frame.
    // Until then a piece keeps the picture it had at its earlier size.
    const until = performance.now() + ms;
    this.waiting = false;
    // Upright pieces overlap like a bank of plants, so the lowest are in front.
    const lean = Number.isFinite(this.o.turn) ? this.o.turn : null;
    const items = [...this.items.values()];
    if (lean !== null) items.sort((a, b) => a.body.position.y - b.body.position.y);
    for (const it of items) {
      const { body, r, kind, look } = it;
      const size = r * this.scale;
      if (body.position.y < -this.h - size * 1.5) continue;
      const key = `${size.toFixed(2)}|${this.dpr}`;
      if (it.key !== key) {
        if (performance.now() < until) { it.art = sprite(kind, look, size, this.dpr); it.key = key; it.size = size * this.dpr; } else this.waiting = true;
      }
      const im = it.art;
      if (!im) continue;
      const f = (size * this.dpr) / it.size;
      const angle = lean !== null ? Math.sin(body.angle) * lean : this.o.turn ? body.angle : 0;
      const cos = Math.cos(angle); const sin = Math.sin(angle);
      c.setTransform(cos, sin, -sin, cos, (body.position.x + this.w / 2) * this.dpr, (body.position.y + this.h) * this.dpr);
      c.drawImage(im, (-im.width * f) / 2, (-im.height * f) / 2, im.width * f, im.height * f);
    }
  }

  at(e) { const b = this.canvas.getBoundingClientRect(); return { x: e.clientX - b.left - this.w / 2, y: e.clientY - b.top - this.h }; }
  grab(e) {
    const p = this.at(e);
    const [id, item] = [...this.items].find(([, i]) => Query.point([i.body], p).length) || [];
    this.presses = [this.presses[1], { id, x: e.clientX, y: e.clientY }];
    if (!item) return;
    const { body } = item;
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = Constraint.create({ pointA: p, bodyB: body, pointB: { x: 0, y: 0 }, length: 0, stiffness: 0.12, damping: 0.1 });
    Composite.add(this.engine.world, this.drag);
    this.wake();
  }
  move(e) {
    const p = this.at(e);
    if (this.drag) { this.drag.pointA = p; Sleeping.set(this.drag.bodyB, false); this.quietFrames = 0; this.start(); return; }
    const over = [...this.items.values()].find((i) => Query.point([i.body], p).length);
    this.canvas.style.cursor = over ? 'grab' : '';
    const name = over && nameOf(over.look); const rare = over && rareLabel(over.look);
    this.canvas.title = over ? `${name ? `${name[0]}, ` : ''}${fmtDur(over.sec, ' ')}${rare ? `\n${rare}` : ''}\nDouble-click for more` : '';
  }
  /** Both presses have to be on the same piece. The heap may have moved since, and a quick drag does not count. */
  open(e) {
    const [first, last] = this.presses;
    if (last?.id && first?.id === last.id && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6) sessionPanel(last.id, e.clientX);
  }
  drop() {
    if (!this.drag) return;
    const b = this.drag.bodyB;
    Composite.remove(this.engine.world, this.drag);
    this.drag = null;
    const max = 28;
    if (b.speed > max) Body.setVelocity(b, { x: (b.velocity.x / b.speed) * max, y: (b.velocity.y / b.speed) * max });
    this.wake();
  }
}
