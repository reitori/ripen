/**
 * Two-finger swipes, read from plain wheel events.
 *
 * After the fingers lift, a Mac keeps sending wheel events for a second or more
 * while the movement glides out, and nothing marks which events those are. So a
 * swipe turns the page as soon as it has moved TAKE pixels, and from then on
 * only a new push counts: a pause, a clear change of direction, or a speed that
 * had died down and rises again.
 *
 * `ways()` is asked once per push and says where each direction leads, such as
 * { left: 'settings' }. `follow(to, px)` moves the page with the fingers,
 * `take(to)` turns it, and `drop()` puts it back. After `take`, `free()` says
 * that the rest of that swipe is over, so lists may scroll again.
 */
const TAKE = 40; // px that turn the page
const SHOW = 6; // px before the page starts to move
const PAUSE = 100; // ms without events that end a push
const TOUCH = 35; // ms without events when new fingers stop the glide
const SETTLE = 130; // ms after a page turn in which the same push is still going on

const side = (x, y) => (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up'));

export function swipes({ ways, follow, take, drop, free = () => {} }) {
  let g = null;
  const begin = (t, vx = 0, vy = 0) => {
    const v = Math.hypot(vx, vy);
    if (g?.taken) free();
    g = { x: 0, y: 0, vx, vy, top: v, low: v, since: t, last: t, taken: null, touched: false, shown: false, ways: ways() };
  };
  /** Is this a new push, rather than the rest of the one before? */
  const pushed = (t, v) => {
    if (t - g.since < SETTLE) return false;
    if ((g.touched || g.low < g.top * 0.4) && v > g.low * 2.5 + 0.25) return true;
    const [a, b] = [Math.abs(g.vx), Math.abs(g.vy)];
    return v > 0.3 && Math.max(a, b) > 2 * Math.min(a, b) && side(g.vx, g.vy) !== (g.taken || side(g.x, g.y));
  };

  return (t, dx, dy) => {
    const gap = g ? t - g.last : Infinity;
    const d = Math.hypot(dx, dy);
    // One big late event is a busy moment in the app, not a pause of the fingers.
    if (gap > 400 || (gap > PAUSE && d < 30)) { if (g?.shown) drop(); begin(t); }
    const dt = Math.min(Math.max(gap, 4), 400), before = Math.hypot(g.vx, g.vy);
    const k = 1 - Math.exp(-dt / 25);
    g.vx += (dx / dt - g.vx) * k; g.vy += (dy / dt - g.vy) * k;
    const v = Math.hypot(g.vx, g.vy);
    g.last = t;
    if (g.taken && gap >= TOUCH && d < 30 && t - g.since >= SETTLE) { g.touched = true; g.low = Math.min(g.low, d / dt); if (d / dt < before / 2) free(); }
    if ((g.taken || !g.ways[side(g.x + dx, g.y + dy)]) && pushed(t, v)) begin(t, g.vx, g.vy);
    if (v > g.top && !g.touched && g.low >= g.top * 0.4) g.top = g.low = v; else g.low = Math.min(g.low, v);
    if (g.taken) return;

    g.x += dx; g.y += dy;
    const way = side(g.x, g.y), to = g.ways[way], px = Math.max(Math.abs(g.x), Math.abs(g.y));
    if (!to) { if (g.shown) { g.shown = false; drop(); } return; }
    if (px >= TAKE) { Object.assign(g, { taken: way, since: t, top: v, low: v, shown: false }); take(to); }
    else if (px >= SHOW) { g.shown = true; follow(to, px); }
  };
}
