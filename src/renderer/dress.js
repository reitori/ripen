// What makes a rare piece stand out: gold laid over the artwork, a sheen of
// other colors, a soft light around it and two glints. It works on whatever
// the theme's own painter drew, so any theme can use it.
import { cell, clamp, mix, smooth } from './painters/stone-math.js';

const RAMP = [[74, 40, 8], [146, 94, 24], [204, 154, 56], [243, 207, 118], [255, 243, 204]];
/** Turns light and dark into gold. `from` and `to` choose how light a spot must be, so that one band of a stone can be gold. */
function gild(cv, [from, to]) {
  const c = cv.getContext('2d'); const im = c.getImageData(0, 0, cv.width, cv.height); const { data } = im;
  const light = (i) => (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255;
  const all = [];
  for (let i = 0; i < data.length; i += 4 * 7) if (data[i + 3] > 60) all.push(light(i));
  if (!all.length) return;
  all.sort((a, b) => a - b);
  const low = all[Math.floor(all.length * 0.03)]; const high = all[Math.floor(all.length * 0.97)]; const wide = Math.max(0.12, high - low);
  const flat = high - low < 0.06; const n = cv.width; const f = (Math.PI * 2) / n; // ink of one color gets the look of gold powder
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const p = i / 4; const x = p % n; const y = (p / n) | 0;
    const t = flat ? 0.62 + Math.sin((x * 2 + y * 3) * f + Math.sin(y * 3 * f) * 1.4) * 0.15 + (cell(x, y, 7) - 0.5) * 0.16 : clamp((light(i) - low) / wide);
    const much = from <= 0 && to >= 1 ? 1 : smooth(from - 0.05, from + 0.03, t) * (1 - smooth(to - 0.03, to + 0.05, t));
    if (!much) continue;
    const v = (from <= 0 && to >= 1 ? 0.12 + t * 0.86 : 0.45 + 0.45 * ((t - from) / (to - from || 1))) * 3.999;
    const k = clamp(v, 0, 3.999) | 0;
    for (let j = 0; j < 3; j++) data[i + j] = mix(data[i + j], mix(RAMP[k][j], RAMP[k + 1][j], clamp(v - k)), much);
  }
  c.putImageData(im, 0, 0);
}
function sheen(cv, colors, strength) {
  const n = cv.width; const over = document.createElement('canvas'); over.width = over.height = n;
  const o = over.getContext('2d'); const g = o.createLinearGradient(n * 0.2, n * 0.16, n * 0.8, n * 0.84);
  colors.forEach((x, i) => g.addColorStop(colors.length > 1 ? i / (colors.length - 1) : 0, x));
  o.drawImage(cv, 0, 0); o.globalCompositeOperation = 'source-in'; o.fillStyle = g; o.fillRect(0, 0, n, n);
  const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0);
  for (const [how, a] of [['color', strength], ['soft-light', strength * 0.7]]) { c.globalCompositeOperation = how; c.globalAlpha = a; c.drawImage(over, 0, 0); }
}
function glint(c, x, y, s) {
  c.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; const d = i % 2 ? s * 0.17 : s; c[i ? 'lineTo' : 'moveTo'](x + Math.sin(a) * d, y - Math.cos(a) * d); }
  c.closePath(); c.fill();
}

/** Draw a rare piece around 0,0. `draw` puts the plain piece on the context it is given. */
export function dress(c, r, rare, draw) {
  const n = Math.ceil(r * 2.6);
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d'); g.translate(n / 2, n / 2);
  draw(g);
  if (rare.sheen) sheen(cv, rare.sheen, rare.sheenStrength);
  if (rare.gild) gild(cv, rare.gild);
  c.save();
  if (rare.glow && r > 8) { c.shadowColor = rare.glow; c.shadowBlur = r * 0.2; c.drawImage(cv, -n / 2, -n / 2); }
  c.drawImage(cv, -n / 2, -n / 2);
  c.restore();
  if (r > 8 && rare.glints) {
    c.save(); c.fillStyle = '#fffbe8'; c.shadowColor = rare.glow || 'rgba(255,220,130,.9)'; c.shadowBlur = r * 0.16;
    glint(c, r * 0.62, -r * 0.66, r * 0.3); glint(c, -r * 0.78, r * 0.36, r * 0.17); c.restore();
  }
}
