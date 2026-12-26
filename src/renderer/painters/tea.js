// A cup of tea. The theme lists photos of real cups under "done", and for each
// cup where its rim is and what tea goes in it. The tea is worked out pixel by
// pixel over the photo: it rises from the bottom of the cup and gets stronger as
// the session runs. A session that was given up is a cup left half full, with
// weak tea in it.
//
// `cups` has one entry for each picture:
//   rim    [x, y, half width, half height, tilt] of the opening
//   deep   how far down the bottom is, straight below the middle of the opening
//   floor  how wide the bottom is, compared with the opening
//   curve  1 for a cone, 2 for a round bowl, 4 for straight walls
//   tea    the color of the tea at full strength, in a white cup
//   kind   clear, milk, cream or froth
//   glow   how much of the tea's own color shows in a dark cup, if not 0.4
// All lengths are shares of the picture's width.
import { picturesFor } from '../theme.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The radius of the cup at a depth, compared with the opening. */
const widthAt = (cup, d) => 1 - (1 - cup.floor) * clamp(d / cup.deep) ** cup.curve;
/** The lowest level that can be seen over the front of the rim. */
function lowest(cup) {
  const ry = cup.rim[3];
  let d = ry;
  for (let i = 0; i < 12; i++) d = Math.min(cup.deep * 0.96, ry * 0.86 * (1 + widthAt(cup, d)));
  return d;
}

/** Slow, uneven swirls from -1 to 1, for tea that is still steeping. */
function swirl(x, y, seed) {
  const a = (seed % 97) / 9;
  const bend = Math.sin(y * 3.1 + a) * 1.3 + Math.sin(x * 2.3 - a * 1.7);
  return (Math.sin(x * 4.2 + bend + a) + Math.sin(y * 5.3 - bend * 1.4 + a * 2.1) + Math.sin((x + y) * 7.1 + bend * 2)) / 3;
}
/** The little cloud that cream makes, from 0 to 1. */
function cloud(a, b, seed) {
  const x = a - 0.05 + 0.07 * Math.sin(b * 3.7 + seed) + 0.03 * Math.sin(b * 9 - seed);
  const y = b - 0.1 + 0.07 * Math.sin(a * 3.3 - seed * 1.7) + 0.03 * Math.sin(a * 8 + seed);
  let puff = 0;
  for (let i = 0; i < 9; i++) {
    const turn = i * 2.4 + seed; const far = 0.155 * Math.sqrt(i);
    const size = 0.29 - i * 0.012;
    puff += Math.exp(-((x - Math.cos(turn) * far) ** 2 + (y - Math.sin(turn) * far) ** 2) / (size * size));
  }
  return smooth(0.1, 2.1, puff) ** 0.8 * 0.95;
}
/** The same grain for the same spot, from 0 to 1. */
const grain = (x, y) => { const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return n - Math.floor(n); };

/** Pour tea into the cup drawn on `c`, whose picture is `w` pixels wide. */
function pour(c, w, cup, level, strength, seed) {
  const [cx, cy, rx, ry, tilt] = cup.rim.map((v, i) => (i < 4 ? v * w : v));
  const top = 0.16 * ry;
  const low = lowest(cup) * w;
  const drop = low + (top - low) * level;
  const s = widthAt(cup, drop / w);
  const x0 = Math.max(0, Math.floor(cx - rx)); const x1 = Math.min(c.canvas.width, Math.ceil(cx + rx) + 1);
  const y0 = Math.max(0, Math.floor(cy - ry - Math.abs(tilt) * rx)); const y1 = Math.min(c.canvas.height, Math.ceil(cy + ry + Math.abs(tilt) * rx) + 1);
  if (x1 - x0 < 2 || y1 - y0 < 2) return;
  const img = c.getImageData(x0, y0, x1 - x0, y1 - y0);
  const p = img.data;
  const tea = rgb(cup.tea);
  const absorb = tea.map((v) => -Math.log(clamp(v / 250, 0.012, 0.99)));
  const glow = cup.glow ?? 0.4; // how much of the tea's own color shows in a dark cup
  const thick = cup.kind !== 'clear' && cup.kind !== 'cream';
  const remaining = 0.45 + 0.55 * level; // how much tea there is to look through
  const px = 1 / (s * ry); // one pixel, measured across the surface
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = ((y - y0) * (x1 - x0) + (x - x0)) * 4;
      const slope = tilt * (x - cx);
      const u = (x + 0.5 - cx) / rx; const v = (y + 0.5 - cy - slope) / ry;
      const inside = smooth(1, 1 - 2.2 / ry, u * u + v * v);
      if (!inside) continue;
      const a = u / s; const b = (y + 0.5 - cy - drop - slope) / (s * ry);
      const rho = Math.sqrt(a * a + b * b);
      if (rho > 1.12) continue;
      const on = inside * smooth(1 + px * 0.7, 1 - px * 0.7, rho);
      // The wall just above the tea is a little darker, and picks up its color.
      const near = b < 0 ? inside * smooth(1.12, 1, rho) * 0.2 * strength : 0;
      const uneven = 1 + (1 - level) * 0.55 * swirl(a, b, seed);
      const through = remaining * (0.34 + 0.86 * (1 - rho ** 3)) * strength * uneven;
      const back = clamp(0.5 - b * 0.5); // 1 at the far edge
      const sheen = 0.03 + 0.13 * back ** 3 + 0.24 * smooth(1.1, 0.2, Math.hypot((a + 0.38) / 0.3, (b + 0.42) / 0.3));
      const light = (p[i] + p[i + 1] + p[i + 2]) / 765;
      let cream = 0;
      if (cup.kind === 'cream') cream = cloud(a, b, seed) * smooth(0.35, 0.8, level);
      const foam = cup.kind === 'milk' ? 0.05 * swirl(a * 0.7, b * 0.9, seed) - 0.16 * smooth(0.86, 1, rho) + (rho > 0.8 ? 0.12 * smooth(0.72, 0.95, grain(x >> 1, y >> 1)) : 0) : cup.kind === 'froth' ? (grain(x >> 1, y) - 0.5) * 0.09 + (rho > 0.86 ? (grain(x, y >> 1) - 0.4) * 0.16 : 0) + 0.05 * swirl(a, b, seed) : 0;
      for (let k = 0; k < 3; k++) {
        let v1;
        if (thick) {
          const cover = clamp(0.55 + strength * 0.5);
          v1 = p[i + k] * (1 - cover) + tea[k] * cover * (0.86 + 0.14 * (1 - rho ** 4)) * (1 + foam);
        } else {
          const t = absorb[k] * through;
          // What comes through from the cup below, plus the glow of the tea itself, which shows in a dark cup.
          v1 = p[i + k] * Math.exp(-t) + tea[k] * glow * (1 - light) * (1 - Math.exp(-through * 1.6));
          if (cream) v1 += ([244, 226, 198][k] - v1) * cream * 0.93;
        }
        const f = sheen * (cup.kind === 'froth' ? 0.25 : thick ? 0.6 : 1);
        v1 += (246 - v1) * f;
        const wall = p[i + k] * (1 - near * (1 - tea[k] / 420));
        p[i + k] = wall + (v1 - wall) * on;
      }
    }
  }
  c.putImageData(img, x0, y0);
}

/** A tea stalk that stands upright in the full cup, which means luck in Japan. For the rare find with `"style": { "stalk": true }`. */
function stalk(c, w, cup, seed) {
  const [cx, cy, rx, ry, tilt] = cup.rim.map((v, i) => (i < 4 ? v * w : v));
  const s = widthAt(cup, (0.16 * ry) / w);
  const x = cx + rx * s * (seed % 2 ? 0.2 : -0.16);
  const y = cy + 0.2 * ry + tilt * (x - cx); // where it breaks the surface
  const tall = Math.max(0.3 * rx, 0.75 * ry); const lean = 0.05 * rx * (seed % 3 - 1);
  const thick = Math.max(1.6, 0.055 * rx);
  c.save();
  c.lineCap = 'round';
  // The ring it makes on the tea, and its shadow below the surface.
  c.lineWidth = Math.max(0.7, 0.018 * rx); c.strokeStyle = 'rgba(255,246,220,.55)';
  c.beginPath(); c.ellipse(x, y, 0.17 * rx, 0.17 * ry, 0, 0, 7); c.stroke();
  const line = (x1, y1, width, color) => { c.lineWidth = width; c.strokeStyle = color; c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.stroke(); };
  line(x - lean * 0.6, y + Math.min(0.42 * ry, 0.3 * tall), thick, 'rgba(70,48,20,.38)');
  line(x + lean, y - tall, thick, '#8A6A34');
  c.translate(-thick * 0.16, 0);
  line(x + lean, y - tall, thick * 0.56, '#E9D29A');
  c.restore();
}

const sheet = document.createElement('canvas');

export const tea = {
  unique: true,
  pictures: true, // uses the pictures listed in the theme
  everyKind: true, // lists show each session's own cup too
  faces: () => Math.max(1, picturesFor('done').length),
  draw(c, r, style, kind, { seed, face, progress, live, rare }) {
    const at = live ? seed % tea.faces() : face;
    const im = picturesFor('done')[at];
    const cup = style.cups?.[at];
    if (!im || !cup) return;
    const tall = im.naturalHeight / im.naturalWidth;
    // Wide cups and tall cups should look about the same size.
    // A rare find is a little narrower, to leave room for its glow.
    const w = Math.max(4, Math.round(Math.min((rare ? 1.92 : 2.5) * r, (2.02 * r) / Math.sqrt(tall))));
    const h = Math.round(w * tall);
    sheet.width = w; sheet.height = h;
    const s = sheet.getContext('2d', { willReadFrequently: true });
    s.imageSmoothingQuality = 'high';
    s.drawImage(im, 0, 0, w, h);
    const done = kind === 'done';
    const level = done ? 1 : live ? progress : 0.08 + 0.42 * progress;
    const strength = done ? 1 : live ? 0.16 + 0.84 * progress ** 0.8 : 0.2 + 0.3 * progress;
    pour(s, w, cup, level, strength, seed);
    // One that was given up stands back in the shade.
    c.filter = done || live ? 'none' : 'saturate(.55) brightness(.66)';
    const left = Math.round(-w / 2); const top = Math.round(live ? -h / 2 : r * 0.98 - h);
    c.drawImage(sheet, left, top);
    c.filter = 'none';
    if (style.stalk && done) { c.save(); c.translate(left, top); stalk(c, w, cup, seed); c.restore(); }
  },
};
