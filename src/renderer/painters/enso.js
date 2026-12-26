/*
 * enso.js: the enso painter for Ripen's theme system.
 *
 * A finished session is a closed circle. One that was given up has the same bold stroke, but
 * it stops where the session stopped and always stays clearly open. Behind the running clock, the circle is painted as you focus.
 *
 * Theme options, set on "done", "abandoned" or clockArt's "style":
 *   ink       color of the ink, as #rrggbb
 *   strength  0 to 1, thinner ink when lower
 *   widest    keeps the stroke slim, as a share of the radius, so it stays clear of the clock
 */
import { inkMap, settledUpTo } from './enso-brush.js';

const PAD = 2.6; // Ripen gives every piece a square 2.6 radii wide
const MAX_LIVE = 1400; // widest live drawing in pixels; larger windows scale it up

function rgb(hex) {
  const n = /^#[0-9a-f]{6}$/i.test(hex || '') ? parseInt(hex.slice(1), 16) : 0x1a1816;
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** Turns an ink map into a canvas of colored, see-through ink. */
function tint(map, size, style) {
  const [red, green, blue] = rgb(style.ink);
  const strength = 255 * (style.strength ?? 1);
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d');
  const im = c.createImageData(size, size);
  const { data } = im;
  for (let i = 0, k = 0; i < map.length; i++, k += 4) {
    if (!map[i]) continue;
    data[k] = red;
    data[k + 1] = green;
    data[k + 2] = blue;
    data[k + 3] = map[i] * strength + 0.5;
  }
  c.putImageData(im, 0, 0);
  return cv;
}

// The part of the live circle that is dry already, so each redraw only paints the brush's tail.
let settled = { key: '', upTo: 0, canvas: null };

function paintLive(size, radius, style, { seed, progress }) {
  const key = [seed, size, style.ink, style.strength, style.widest].join('|');
  const upTo = settledUpTo(seed, radius, progress);
  if (settled.key !== key || upTo < settled.upTo) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    settled = { key, upTo: -1, canvas };
  }
  const paint = (window) => tint(inkMap({ seed, progress, size, radius, window, live: true, widest: style.widest }), size, style);
  const add = (target, source) => {
    const c = target.getContext('2d');
    c.globalCompositeOperation = 'lighter';
    c.drawImage(source, 0, 0);
  };
  if (upTo > settled.upTo) {
    add(settled.canvas, paint([settled.upTo, upTo]));
    settled.upTo = upTo;
  }
  const whole = document.createElement('canvas');
  whole.width = whole.height = size;
  add(whole, settled.canvas);
  add(whole, paint([upTo, Infinity]));
  return whole;
}

export const enso = {
  unique: true,
  faces: () => 1,
  draw(c, r, style, kind, look) {
    const full = Math.round(r * PAD);
    const size = look.live ? Math.min(full, MAX_LIVE) : full;
    const radius = (size / PAD) * 1.02;
    const art = look.live
      ? paintLive(size, radius, style, look)
      : tint(inkMap({ seed: look.seed, progress: kind === 'done' ? 1 : Math.min(look.progress, 0.99), size, radius, widest: style.widest }), size, style);
    c.imageSmoothingQuality = 'high';
    c.drawImage(art, -full / 2, -full / 2, full, full);
  },
};
