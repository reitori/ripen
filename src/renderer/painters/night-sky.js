// The Night Sky theme's artwork. A finished session is one of the theme's
// photos (deepsky). One that was given up is a real star too dim to see
// (faintstar), with a thin arc for how far it got. Behind the running clock,
// the northern stars turn around the pole and draw their trails (trails).
import { picturesFor } from '../theme.js';
import { NORTH } from './north-stars.js';

// How many kinds there were from a moment on. When photos are added, put them
// at the end of the theme's list and add a line here, never change one:
// sessions people already have keep what they were.
const KINDS = [[0, 61]];
const FAINT = [[0, 10]];
const countAt = (list, at) => list.findLast(([from]) => (at ?? Date.now()) >= from)[1];

export const deepsky = {
  pictures: true,
  everyKind: true,
  faces: () => Math.max(1, picturesFor('done').length),
  faceOf: (seed, at) => seed % countAt(KINDS, at),
  draw(c, r, style, kind, { face }) {
    const im = picturesFor('done')[face];
    if (!im) return;
    const s = r * (style.fill ?? 1.3); // the photos fade out well before their edge
    c.imageSmoothingQuality = 'high';
    c.drawImage(im, -s, -s, s * 2, s * 2);
  },
};

// Warm for red dwarfs, deeper for brown dwarfs, which never lit up at all.
const DIM = ['#ff9a6b', '#ff8a5c', '#ff7f56', '#ffa27a', '#ff8558', '#ff9166', '#e0607a', '#c9546f', '#b84a63', '#d6586a'];
export const faintstar = {
  unique: true,
  faces: () => DIM.length,
  // Their names come after those of the photos.
  faceOf: (seed, at) => picturesFor('done').length + (seed % countAt(FAINT, at)),
  draw(c, r, style, kind, { face, progress }) {
    const i = Math.max(0, face - picturesFor('done').length);
    const color = DIM[i % DIM.length];
    const glow = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.5);
    glow.addColorStop(0, `${color}cc`); glow.addColorStop(0.16, `${color}66`); glow.addColorStop(0.5, `${color}1c`); glow.addColorStop(1, `${color}00`);
    c.fillStyle = glow;
    c.beginPath(); c.arc(0, 0, r * 0.5, 0, 7); c.fill();
    c.fillStyle = '#ffe3d6'; c.globalAlpha = 0.85;
    c.beginPath(); c.arc(0, 0, Math.max(0.8, r * 0.075), 0, 7); c.fill();
    if (!progress) { c.globalAlpha = 1; return; } // no ring for the old ones in a busy sky
    c.lineWidth = Math.max(0.7, r * 0.035); c.lineCap = 'round'; c.strokeStyle = '#c9d6f5';
    c.globalAlpha = 0.1; c.beginPath(); c.arc(0, 0, r * 0.62, 0, 7); c.stroke();
    c.globalAlpha = 0.42; c.beginPath(); c.arc(0, 0, r * 0.62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress); c.stroke();
    c.globalAlpha = 1;
  },
};

const REACH = 64; // degrees from the pole to the rim
/** A star's color from its B-V index, blue to orange. */
const tint = (bv) => (bv < 0 ? '170,196,255' : bv < 0.35 ? '214,226,255' : bv < 0.75 ? '255,247,232' : bv < 1.2 ? '255,222,176' : '255,190,138');
export const trails = {
  faces: () => 1,
  draw(c, r, style, kind, { progress }) {
    const half = r * 1.3;
    const px = half / 610; // line widths are for a circle of about this size
    const turn = Math.PI * Math.min(1, progress); // half a turn, as in twelve hours of sky
    const hush = style.hush ?? 0.4; // around the clock they stay dimmer
    c.lineCap = 'round';
    for (const [ra, pole, mag, bv] of NORTH) {
      const d = (pole / REACH) * half;
      if (d > half) continue;
      const at = d / half;
      const calm = at < 0.44 ? hush + (1 - hush) * Math.max(0, (at - 0.3) / 0.14) : 1;
      const light = Math.max(0.12, 0.95 - mag * 0.17) * calm * Math.min(1, (1 - at) / 0.22);
      const from = (-ra * Math.PI) / 180; // seen from below, the sky turns against the clock
      const to = from - turn;
      const wide = Math.max(0.7, 2.3 - mag * 0.36) * px;
      c.strokeStyle = `rgba(${tint(bv)},${(light * 0.58).toFixed(3)})`;
      c.lineWidth = wide;
      if (turn > 0.002) { c.beginPath(); c.arc(0, 0, d, from, to, true); c.stroke(); }
      const x = Math.cos(to) * d; const y = Math.sin(to) * d;
      c.fillStyle = `rgba(${tint(bv)},${(light * 0.2).toFixed(3)})`;
      c.beginPath(); c.arc(x, y, wide * 2.1, 0, 7); c.fill();
      c.fillStyle = `rgba(${tint(bv)},${Math.min(1, light * 1.25).toFixed(3)})`;
      c.beginPath(); c.arc(x, y, wide * 0.95, 0, 7); c.fill();
    }
  },
};
