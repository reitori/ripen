// Fits a color from somewhere else, such as Google's, to a theme. The hue stays, so blue is still blue. How strong and
// how light it is follows the theme's own tag colors. Everything is worked out in OKLCH, where equal steps look equal.
import { TAG_COLORS } from './colors.js';

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toScreen = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const linear = (hex) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));

/** Lightness from 0 to 1, strength from 0 (grey) to about 0.3, and hue in degrees. */
export function toLch(hex) {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b); const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b); const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(x, y), (Math.atan2(y, x) * 180) / Math.PI];
}
/** The way back. A color that a screen can't show is made weaker until it can. */
export function toHex([light, strength, hue]) {
  const a = (hue * Math.PI) / 180;
  for (let c = strength; ; c = Math.max(0, c - 0.004)) {
    const [x, y] = [c * Math.cos(a), c * Math.sin(a)];
    const l = (light + 0.3963377774 * x + 0.2158037573 * y) ** 3; const m = (light - 0.1055613458 * x - 0.0638541728 * y) ** 3; const s = (light - 0.0894841775 * x - 1.291485548 * y) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c === 0 || rgb.every((v) => v > -0.001 && v < 1.001)) return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, toScreen(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
}
const glow = (hex) => { const [r, g, b] = linear(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How well one color can be read on another, from 1 to 21. Small text needs 4.5. */
export const contrast = (a, b) => { const [hi, lo] = [glow(a), glow(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const [LIGHT, STRONG] = [0.64, 0.15]; // the middle of Google's own colors
const WHITE = '#ffffff';

/**
 * Gives a function that turns a color into what a plan needs: `c` for a dot, `fill` for the block, `edge` for the line at
 * its side and `ink` for the words. A light page gets pastels that let the paper through, a dark page deep colors like
 * the theme's sessions, and a dark page that is `soft` gets pastels too.
 */
export function fitting({ tagColors, light = false, soft = false, bg = WHITE, text = '#000000' }) {
  const own = (tagColors?.length ? tagColors : TAG_COLORS).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).map(toLch);
  const base = middle(own.map(([l]) => l)) || LIGHT; const most = Math.max(0.13, ...own.map(([, c]) => c));
  const calm = Math.min(1, Math.max(0.75, (middle(own.map(([, c]) => c)) || STRONG) / STRONG));
  return (hex) => {
    const [l, c, h] = toLch(hex); const off = Math.min(0.24, Math.max(-0.24, l - LIGHT)); // black and white stay visible
    const strength = Math.min(most, c * calm);
    const pastel = [0.82 + off * 0.45, strength * 0.66, h]; const dark = [0.27, Math.min(0.05, c), h];
    if (light) {
      const mark = toHex([base + 0.06 + off * 0.7, strength, h]);
      return { c: mark, fill: `color-mix(in srgb, ${toHex(pastel)} 76%, ${bg})`, edge: mark, ink: text };
    }
    if (soft) { const fill = toHex(pastel); return { c: fill, fill, edge: toHex([base + off * 0.5, strength, h]), ink: toHex(dark) }; }
    let deep = base - 0.05 + off * 0.5; const edge = toHex([0.8 + off * 0.3, strength * 0.85, h]);
    // Yellow is only yellow while it is light, so it gets dark words instead of being darkened for white ones.
    if (l > 0.76) { const fill = toHex([Math.max(0.68, deep), strength * 0.9, h]); return { c: fill, fill, edge, ink: toHex(dark) }; }
    let fill = toHex([deep, strength * 0.9, h]);
    while (contrast(WHITE, fill) < 4.6 && deep > 0) { deep -= 0.01; fill = toHex([deep, strength * 0.9, h]); }
    return { c: fill, fill, edge, ink: WHITE };
  };
}
