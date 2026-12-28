// Looking around on a crowded home screen, for any scene (see scenes.js). A scene
// shows everything at once, as small as that takes. From there you can come closer:
//   pinch, or Control and scroll      closer or further, around the pointer
//   double-click where nothing lies   closer, and once you are close, back
//   two fingers, a drag, arrow keys   move around while you are close (pages stay put)
//   + and -                           closer or further
//   Escape, or "Back to the Timer"    back
// While you are close the clock and its buttons are away (`.roaming` in style.css).
// The view goes back by itself after a minute without a move, when a session
// starts, pauses or ends, and when another page opens.
//
// In a scene:
//   this.roam = new Roam(canvas, { changed: () => this.wake(), at: (e) => this.at(e), limits: () => ({ near: 2, most: 3 }) });
//   at(e)      what lies under the pointer, or null. A double-click on something is left to the scene.
//   grabs(e)   optional: true when a drag that starts here moves a piece, so the view stays put.
//   target()   optional: the box { x0, y0, x1, y1 } that "Look closer" shows, such as the pieces of today. Without it, the middle.
//   limits()   how close one step comes, and the closest there is.
//   frame(t)   const moving = this.roam.step(t);   draw again while this is true
//   draw()     a point (x, y) of the scene belongs at roam.sx(x), roam.sy(y), and everything is roam.z times as large.
//              roam.still is false while the view moves. Leave costly work, such as sharper pictures, until it is true;
//              changed() is called once more at that moment.
//   under(e)   the point of the scene under a pointer, in pixels of the canvas as it lies when the view is all the way out.
//   sync()     this.roam.sync()                    goes back when the session changes
//   resize()   this.roam.reset()
//   setActive(on)   if (!on) this.roam.reset()
//   destroy()  this.roam.destroy()
//   offer(on)  whether the button for coming closer is shown, for when there is something to see
//   go(x, y, z), show(box), back()   move the view, for example to a box { x0, y0, x1, y1 } that was clicked
//   dragged    true during the click that ends a drag, which should then do nothing
import { app } from './state.js';
import { clickSpent, h, overlayOpen, roundButton } from './ui.js';

const GLIDE = 520; // ms from one view to the next
const REST = 160; // ms without a move until the view counts as still
const AWAY = 60000; // ms without a move until it goes back by itself
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const far = ([x, y], e) => Math.hypot(e.clientX - x, e.clientY - y) >= 4; // a drag, not a click

export class Roam {
  constructor(canvas, { changed, at = () => null, grabs = () => false, target = () => null, limits = () => ({ near: 2, most: 3 }) }) {
    Object.assign(this, { canvas, changed, at, grabs, target, limits, z: 1, still: true, on: false, dragged: false, last: -1e4 });
    this.home = canvas.parentElement;
    this.closer = roundButton('search', 'Look closer', () => this.closeUp(), 'edge closer');
    this.closer.hidden = true;
    this.away = h('button', { class: 'back-button', onclick: () => this.back() }, 'Back to the Timer');
    this.home.append(this.closer, this.away);
    this.away.hidden = true;
    this.stop = new AbortController();
    const { signal } = this.stop;
    this.home.addEventListener('wheel', (e) => this.wheel(e), { signal, passive: false });
    canvas.addEventListener('dblclick', (e) => this.twice(e), { signal });
    canvas.addEventListener('pointerdown', (e) => { this.dragged = false; this.from = [e.clientX, e.clientY]; if (this.on && e.button === 0 && !this.grabs(e)) { this.drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); } }, { signal });
    canvas.addEventListener('pointermove', (e) => { if (e.buttons && this.from && far(this.from, e)) this.dragged = true; this.pull(e); }, { signal });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { this.drag = null; }, { signal });
    window.addEventListener('keydown', (e) => this.key(e), { signal, capture: true });
    this.sync();
  }

  destroy() { this.reset(); this.stop.abort(); clearTimeout(this.rest); this.closer.remove(); this.away.remove(); }

  get w() { return this.canvas.clientWidth; }
  get h() { return this.canvas.clientHeight; }
  sx(x) { return this.on || this.glide ? (x - this.x) * this.z + this.w / 2 : x; }
  sy(y) { return this.on || this.glide ? (y - this.y) * this.z + this.h / 2 : y; }
  /** The point of the scene that lies under a pointer. */
  under(e) {
    const b = this.canvas.getBoundingClientRect(); const x = e.clientX - b.left; const y = e.clientY - b.top;
    return this.on || this.glide ? [(x - this.w / 2) / this.z + this.x, (y - this.h / 2) / this.z + this.y] : [x, y];
  }
  offer(on) { this.closer.hidden = !on; }

  /** The view never leaves the scene. */
  fit(x, y, z) {
    const w = this.w / 2 / z; const h = this.h / 2 / z;
    return { x: Math.min(this.w - w, Math.max(w, x)), y: Math.min(this.h - h, Math.max(h, y)), z };
  }
  /** Something moved: no lettering or sharp pictures until it rests. */
  moved() {
    this.still = false;
    clearTimeout(this.rest);
    this.rest = setTimeout(() => { if (this.glide) return; this.still = true; this.changed(); }, REST);
    this.stay();
    this.changed();
  }
  stay() {
    clearTimeout(this.leave);
    if (this.on) this.leave = setTimeout(() => { if (overlayOpen()) this.stay(); else this.back(); }, AWAY);
  }
  set(v) { Object.assign(this, v); this.mode(this.z > 1.001); }
  mode(on) {
    if (on === this.on) return;
    this.on = on;
    this.home.classList.toggle('roaming', on);
    this.away.hidden = !on;
    const ui = document.getElementById('home-ui'); if (ui) ui.inert = on;
    if (!on) { clearTimeout(this.leave); this.canvas.style.cursor = ''; if (document.activeElement === this.away) this.away.blur(); }
  }

  go(x, y, z) {
    if (!this.on && !this.glide) Object.assign(this, { x: this.w / 2, y: this.h / 2, z: 1 });
    const to = this.fit(x, y, Math.min(Math.max(1, z), this.limits().most));
    if (calm.matches) { this.glide = null; this.set(to); this.moved(); return; }
    this.glide = { from: { x: this.x, y: this.y, z: this.z }, to, since: performance.now() };
    this.mode(to.z > 1.001);
    this.moved();
  }
  show({ x0, y0, x1, y1 }, air = 70) {
    const z = Math.min((this.w - air * 2) / Math.max(1, x1 - x0), (this.h - air * 2) / Math.max(1, y1 - y0));
    this.go((x0 + x1) / 2, (y0 + y1) / 2, Math.max(1.4, z));
  }
  closeUp() { const box = this.target(); if (box) this.show(box); else this.go(this.w / 2, this.h / 2, this.limits().near); }
  back() { if (this.on) this.go(this.w / 2, this.h / 2, 1); }
  reset() { this.glide = null; this.drag = null; this.still = true; clearTimeout(this.rest); this.z = 1; this.mode(false); }

  /** Moves a glide along. True while the picture still changes. */
  step(t) {
    const g = this.glide;
    if (!g) return false;
    const k = Math.min(1, Math.max(0, (t - g.since) / GLIDE)); const e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
    // The edges of the view move evenly, so nothing swings sideways on the way.
    const z = 1 / (1 / g.from.z + (1 / g.to.z - 1 / g.from.z) * e);
    Object.assign(this, { x: g.from.x + (g.to.x - g.from.x) * e, y: g.from.y + (g.to.y - g.from.y) * e, z });
    if (k < 1) return true;
    this.glide = null; this.still = true; clearTimeout(this.rest);
    return true;
  }

  /** A session that starts, pauses or ends brings the clock back. */
  sync() {
    const { phase, pausedAt, sessionId } = app.s?.engine || {};
    const now = `${phase}|${!!pausedAt}|${sessionId}`;
    if (this.session && this.session !== now) this.back();
    this.session = now;
    this.home.classList.toggle('card-up', phase === 'done');
  }

  wheel(e) {
    if (app.s?.engine.phase === 'done' && !this.on) return;
    if (e.ctrlKey) {
      e.preventDefault(); e.stopPropagation();
      if (this.glide) return;
      const was = this.on ? this.z : 1;
      const z = Math.min(this.limits().most, was * Math.exp(-Math.max(-30, Math.min(30, e.deltaY)) * 0.011));
      if (z < 1.04 && e.deltaY > 0) { if (this.on) this.back(); return; }
      const [x, y] = this.under(e); const b = this.canvas.getBoundingClientRect();
      this.set(this.fit(x - (e.clientX - b.left - this.w / 2) / z, y - (e.clientY - b.top - this.h / 2) / z, z));
      this.moved();
      return;
    }
    // The glide of the last move should not turn the page once the clock is back.
    if (this.on || e.timeStamp - this.last < 150) { e.preventDefault(); e.stopPropagation(); this.last = e.timeStamp; }
    if (this.on && !this.glide) this.shift(e.deltaX, e.deltaY);
  }
  shift(dx, dy) { this.set(this.fit(this.x + dx / this.z, this.y + dy / this.z, this.z)); this.moved(); }
  pull(e) {
    if (!this.drag || this.glide) return;
    const dx = this.drag[0] - e.clientX; const dy = this.drag[1] - e.clientY;
    if (!this.dragged) return;
    this.drag = [e.clientX, e.clientY];
    this.shift(dx, dy);
  }
  twice(e) {
    if (this.glide || this.dragged || clickSpent() || this.at(e)) return;
    const { near, most } = this.limits();
    if (this.on && this.z >= most * 0.96) { this.back(); return; }
    this.go(...this.under(e), this.on ? Math.max(this.z * 1.6, near) : near);
  }
  key(e) {
    if (overlayOpen() || e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.('input, textarea, select') || document.getElementById('stage').dataset.view !== 'home') return;
    const { x, y } = this; const closer = () => (this.on ? this.go(x, y, this.z * 1.4) : this.closeUp());
    const act = {
      '+': closer, '=': closer,
      ...(this.on && { '-': () => (this.z / 1.4 < 1.2 ? this.back() : this.go(x, y, this.z / 1.4)), 0: () => this.back(), Escape: () => this.back(),
        ArrowLeft: () => this.shift(-90, 0), ArrowRight: () => this.shift(90, 0), ArrowUp: () => this.shift(0, -90), ArrowDown: () => this.shift(0, 90) }),
    }[e.key];
    if (!act || app.s?.engine.phase === 'done') return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!this.glide || e.key === 'Escape') act();
  }
}
