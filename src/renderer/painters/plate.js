// Hand-colored book plates. The theme lists the same subjects twice, in the
// same order: in color under "done", and as uncolored engravings under
// "abandoned". A finished session is fully colored. One that was given up is
// colored from the ground up, as far as it got, and the top always stays bare
// so the two are easy to tell apart.
import { picturesFor, theme } from '../theme.js';
import { kindsAt } from '../../shared/finds.js';

const BARE = 0.55; // how far up the color can reach before the session is finished
const FILL = 1.14; // half the picture's size, in radii
const N = 160; // the wash is worked out at this size and then enlarged, which softens its edge

/** Top and bottom of the drawing inside its square picture, from 0 to 1. */
const spans = new WeakMap();
function spanOf(im) {
  if (spans.has(im)) return spans.get(im);
  const n = 48;
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.drawImage(im, 0, 0, n, n);
  const { data } = c.getImageData(0, 0, n, n);
  const rows = Array.from({ length: n }, (_, y) => y).filter((y) => { for (let x = 0; x < n; x++) if (data[(y * n + x) * 4 + 3] > 90) return true; return false; });
  const span = rows.length ? [rows[0] / n, (rows.at(-1) + 1) / n] : [0, 1];
  spans.set(im, span);
  return span;
}

/** Soft, cloudy noise from 0 to 1 that repeats at its edges. */
let cloud;
function clouds() {
  if (cloud) return cloud;
  let a = 1901;
  const random = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 2 ** 32; };
  cloud = new Float32Array(N * N);
  let total = 0;
  for (const [cells, weight] of [[4, 1], [8, 0.6], [20, 0.35], [40, 0.2]]) {
    const grid = Array.from({ length: cells * cells }, random);
    const at = (x, y) => grid[(y % cells) * cells + (x % cells)];
    const ease = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const gx = (x / N) * cells; const gy = (y / N) * cells;
        const x0 = Math.floor(gx); const y0 = Math.floor(gy);
        const fx = ease(gx - x0); const fy = ease(gy - y0);
        const upper = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
        const lower = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
        cloud[y * N + x] += (upper * (1 - fy) + lower * fy) * weight;
      }
    }
    total += weight;
  }
  for (let i = 0; i < cloud.length; i++) cloud[i] /= total;
  return cloud;
}

/** The part of the picture that has been painted: full color up to `edge`, and a pale first wash a little above it. */
const mask = document.createElement('canvas');
mask.width = mask.height = N;
const sheet = document.createElement('canvas');
function painted(color, size, edge, seed) {
  const m = mask.getContext('2d');
  const px = m.createImageData(N, N);
  const noise = clouds();
  const shift = seed % N; const drop = (seed >>> 8) % N;
  const step = (v) => Math.min(1, Math.max(0, v));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const wander = (noise[((y + drop) % N) * N + ((x + shift) % N)] - 0.5) * 0.34;
      const depth = y / N - edge + wander;
      px.data[(y * N + x) * 4 + 3] = 255 * Math.max(step(depth / 0.03), 0.42 * step((depth + 0.085) / 0.05));
    }
  }
  m.putImageData(px, 0, 0);
  sheet.width = sheet.height = size;
  const c = sheet.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(color, 0, 0, size, size);
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(mask, 0, 0, size, size);
  return sheet;
}

export const plate = {
  unique: true,
  pictures: true, // uses the pictures listed in the theme
  everyKind: true, // small icons in lists show each session's own picture too
  faces: () => Math.max(1, picturesFor('done').length),
  draw(c, r, style, kind, { seed, face, progress, live, at: start }) {
    const at = live ? seed % kindsAt(plate.faces(), theme.t.pieces.added, start) : face;
    const color = picturesFor('done')[at];
    const line = picturesFor('abandoned')[at];
    if (!color) return;
    const s = r * FILL;
    c.imageSmoothingQuality = 'high';
    if (kind === 'done' || !line) { c.drawImage(color, -s, -s, s * 2, s * 2); return; }
    c.drawImage(line, -s, -s, s * 2, s * 2);
    const [top, bottom] = spanOf(color);
    // The wash wanders, so it starts a little below the ground and ends a little above the cap.
    const reach = progress * (live ? 1.16 : BARE);
    c.drawImage(painted(color, Math.max(8, Math.round(s * 2)), bottom + 0.05 - (bottom - top) * reach, seed), -s, -s, s * 2, s * 2);
  },
};
