// The kinds of stone that agate.js can cut. Each one borrows its colours and
// its pattern from a real stone. `keys` run from the wall to the middle.
// A kind with only colours is banded all the way through, like the first
// seven. `make` adds a pattern. It gets { seed, ring, random, px, ink } and
// returns any of these:
//   edge(a)        how far the outline moves in or out at an angle
//   depth(p)       how deep a point is, for stones that don't fill evenly
//   along(p)       where to read the bands, for straight or many-centred ones
//   spread         how much faster than usual `along` changes, to keep it smooth
//   over(col, p)   changes the colour of a point
//   heart          size of the quartz middle, 0 for a stone that is solid
//   core(x, y, q, lit)  what fills the middle in place of quartz: q is how far in it is, lit the light on a crystal there
//   facet, wob     how angular and how wavy the bands are
//   skin           colour and depth of the outside, or null
// Points are { x, y, a, d, rim, t }, with the stone's radius as 1.
import { cell, clamp, hex, mix, noise, smooth } from './stone-math.js';

const TAU = Math.PI * 2;
const blend = (col, to, k) => { if (k > 0) for (let c = 0; c < 3; c++) col[c] = mix(col[c], to[c], k > 1 ? 1 : k); };
const dim = (col, k) => { col[0] *= k; col[1] *= k; col[2] *= k; };
/** A soft rainbow, h from 0 (red) to 1 (red again). */
const rainbow = (h, light = 1) => [0, 0.33, 0.67].map((o) => light * (0.5 + 0.5 * Math.cos(TAU * (h - o))) ** 1.6);
/** The nearest point of a jittered grid, and how far the second nearest is. */
const near = { d: 0, d2: 0, id: 0, x: 0, y: 0 };
function nearest(x, y, s) {
  const xi = Math.floor(x); const yi = Math.floor(y);
  near.d = 9; near.d2 = 9;
  for (let j = -1; j < 2; j++) {
    for (let i = -1; i < 2; i++) {
      const cx = xi + i; const cy = yi + j;
      const dx = cx + 0.12 + 0.76 * cell(cx, cy, s) - x; const dy = cy + 0.12 + 0.76 * cell(cx, cy, s ^ 91) - y;
      const d = Math.hypot(dx, dy);
      if (d < near.d) { near.d2 = near.d; near.d = d; near.id = cell(cx, cy, s ^ 5); near.x = -dx; near.y = -dy; } else if (d < near.d2) near.d2 = d;
    }
  }
  return near;
}
const fold = (v) => { const f = Math.abs(v) % 2; return f > 1 ? 2 - f : f; };
/** Straight layers at a slant, a little wavy. */
const layers = (turn, wave, s) => { const c = Math.cos(turn); const n = Math.sin(turn); return (p) => { const v = p.x * n + p.y * c; const u = p.x * c - p.y * n; return clamp(0.5 + v * 0.52 + wave * noise(u * 1.6 + 5, v * 1.3, s) + wave * 0.3 * noise(u * 4.5, v * 3 + 9, s)); }; };
/** Rings around several centres, as in stones that grew as a crust of small domes. */
const domes = (size, s, spread = 0.75) => (p) => { const n = nearest(p.x * size + 40, p.y * size + 40, s); return clamp(fold(n.d * spread + 0.1 * n.id + 0.05 * noise(p.x * 5, p.y * 5, s))); };

const c = Object.fromEntries(Object.entries({
  moss: '#2c6a34', fern: '#6b9a3c', soot: '#17120f', gold: '#e2ab35', straw: '#f6dc92', rust: '#7a3a17', bark: '#3b2519',
  shell: '#ead9b8', shellDark: '#8a6a48', calcite: '#edbb3f', calciteLight: '#fbe08a', aragonite: '#4d2d18', mud: '#8c8579',
  rose: '#e2487e', roseLight: '#f59ab8', leaf: '#2f8a4f', leafDark: '#155c37', white: '#fbf6ee', ink: '#101216', water: '#1d4a63', deepWater: '#0a2233',
}).map(([k, v]) => [k, hex(v)]));

export const STONES = {
  // The first seven. Their order and numbers decide how older sessions look.
  lace: { keys: ['#2f4a78', '#5c86bd', '#a9c8e6', '#7ba3d2', '#dbe8f3', '#8fb2da'], light: '#f3f8fc', dark: '#24406e', quartz: '#eaf4ff' },
  lagoon: { keys: ['#0d4650', '#14808a', '#4fc0bd', '#1b9aa0', '#a8e2d8', '#2aa7a6'], light: '#eefaf5', dark: '#083640', quartz: '#dcfff6' },
  laguna: { keys: ['#6d1a24', '#b8323a', '#e2674f', '#c93d4a', '#f0a487', '#d9506a'], light: '#fdeee4', dark: '#4e0f1c', quartz: '#ffe9e4' },
  honey: { keys: ['#5f3312', '#a9641c', '#dd9a35', '#c27a22', '#f2cb7c', '#e0a040'], light: '#fff4dc', dark: '#472409', quartz: '#fff1cf' },
  amethyst: { keys: ['#3a2560', '#6a4a9f', '#a183cc', '#7d5bb4', '#cdb9e6', '#8c68c4'], light: '#f6f0fb', dark: '#2b1850', quartz: '#e9d8ff' },
  moss: { keys: ['#1e4430', '#3c7a50', '#86b47c', '#4f9166', '#c9dcae', '#5ba277'], light: '#f5f8e8', dark: '#14331f', quartz: '#eafbe0' },
  botswana: { keys: ['#4a3a40', '#8b6a70', '#c79c98', '#a37a80', '#e6cbc2', '#b88a8c'], light: '#fbf3ee', dark: '#33262c', quartz: '#ffeee9' },

  superior: { keys: ['#5c130c', '#b5341a', '#e06a30', '#8e1f12', '#c9441f', '#a82a16'], light: '#fff6ee', dark: '#3d0b07', quartz: '#f4ece8', white: 0.5,
    make: () => ({ heart: 0.12, facet: 0.35 }) },

  crazy: { keys: ['#c08d47', '#efdfba', '#b8492a', '#f6ebd2', '#dba644', '#8d8a8c'], light: '#fffaf0', dark: '#7c301b', quartz: '#fff6e2', mixed: true, white: 0.24,
    make: ({ seed, ring }) => ({ heart: 0, spread: 2.6, along: ring ? null : (p) => { const u = p.x * 1.7; const v = p.y * 1.7; const k = noise(u + 3, v, seed); const m = noise(u, v + 8, seed ^ 3); const g = noise(u + 1.5 * k + 4, v + 1.5 * m, seed ^ 7); return fold(1.15 * g + 0.5 * (1 - p.rim) + 2.2); } }) },

  fairburn: { keys: ['#1f1512', '#c2482a', '#f2c877', '#2a1b16', '#ec9a78', '#7e2c1a'], light: '#fffaf0', dark: '#0f0a09', quartz: '#fff3e6', white: 0.42,
    make: ({ random, ring }) => { const n = 9 + Math.floor(random() * 4); const at = random(); return { heart: 0.1, facet: 0.1, wob: ring ? 0.01 : 0.02, bend: ring ? 0.02 : 0.15, zig: (a) => { const f = ((a / TAU + 1 + at) * n) % 1; const deep = 0.55 + 0.45 * cell(Math.floor((a / TAU + 1 + at) * n) % n, 1, n); return deep * (1 - Math.abs(f * 2 - 1)) ** 1.5; } }; } },

  fire: { keys: ['#3a1a0c', '#6e3012', '#8f4316', '#5a260f', '#7a3a17', '#47200f'], light: '#c98a4a', dark: '#200d06', quartz: '#ffd9a0',
    make: ({ seed, ring }) => { const k = ring ? 11 : 3.4; const glow = ['#ff4a12', '#ff9a1c', '#ffd83a', '#7fd63e', '#1fae7c'].map(hex); return { heart: 0, over: (col, p) => {
      const n = nearest(p.x * k + 30, p.y * k + 30, seed); const e = n.d2 - n.d; const h = clamp(0.4 * n.id + n.d * 1.15, 0, 0.999) * 4; const i = Math.floor(h); const lit = [0, 1, 2].map((b) => mix(glow[i][b], glow[i + 1][b], h - i));
      dim(col, 0.45 + 0.6 * smooth(0, 0.3, e)); blend(col, lit, (0.35 + 0.5 * smooth(0.6, 0.2, n.d)) * smooth(0.05, 0.4, e) * smooth(0.03, 0.16, p.t));
      blend(col, c.white, 0.7 * smooth(0.12, 0.03, Math.hypot(n.x + 0.14, n.y + 0.16)));
    } }; } },

  iris: { keys: ['#7d808e', '#c9ccd6', '#a9aebb', '#dfe3ea', '#b9c0cc', '#d3d9e2'], light: '#ffffff', dark: '#565b69', quartz: '#ffffff', white: 0.36,
    make: ({ seed, ring }) => ({ heart: 0.15, facet: 0.5, over: (col, p) => { const at = ring ? p.t * 5.2 + p.a / TAU : p.t * 1.35 + 0.05 * Math.sin(p.a * 2 + (seed % 6)); const tone = (col[0] + col[1] + col[2]) / 3; const r = rainbow(at + 0.93); blend(col, r.map((v) => (0.12 + 0.88 * v) * (0.22 + 0.95 * tone)), ring ? 0.9 * smooth(0.03, 0.06, p.t) : 0.8 * smooth(0.07, 0.18, p.t)); } }) },

  mossy: { keys: ['#9fb0a8', '#dfe8df', '#c9d6cc', '#eef3ea', '#d5e0d6', '#e8efe6'], light: '#fbfdf8', dark: '#a9bbb0', quartz: '#f4fbf2',
    make: ({ seed, ring, px }) => { const k = ring ? 9 : 3.1; return { heart: 0.0, over: (col, p) => { const x = p.x * k; const y = p.y * k; const wx = x + 0.9 * noise(x * 1.3, y * 1.3 + 4, seed); const wy = y + 0.9 * noise(x * 1.3 + 9, y * 1.3, seed); const v = Math.abs(noise(wx * 1.15, wy * 1.15, seed ^ 8)); const v2 = Math.abs(noise(wx * 2.7 + 5, wy * 2.7, seed ^ 12)); const here = smooth(-0.35, 0.25, noise(x * 0.55 + 2, y * 0.55, seed ^ 31)); const w = px * k * 0.6; blend(col, c.fern, 0.9 * here * smooth(0.17 + w, 0.09, v2)); blend(col, c.moss, here * smooth(0.13 + w, 0.05, v)); } }; } },

  dendrite: { keys: ['#b9ab98', '#efe6d6', '#e2d6c2', '#f6efe2', '#e9deca', '#f3ebdc'], light: '#fffdf7', dark: '#cdbda4', quartz: '#fffaf0',
    make: ({ random, ink, ring }) => {
      const read = ink((line) => {
        const grow = (x, y, a, len, w, left) => {
          let px = x; let py = y; let dir = a;
          const steps = left === 2 ? 8 : 5;
          for (let i = 0; i < steps; i++) {
            const nx = px + Math.cos(dir) * len / steps; const ny = py + Math.sin(dir) * len / steps;
            line(px, py, nx, ny, w * (1 - (0.6 * i) / steps));
            if (left && i) for (const side of [-1, 1]) if (random() < 0.9) grow(nx, ny, dir + side * (0.6 + random() * 0.35), len * (left === 2 ? 0.4 : 0.42) * (1 - (0.75 * i) / steps) * (0.7 + random() * 0.5), w * 0.6, left - 1);
            px = nx; py = ny; dir += (random() - 0.5) * 0.3;
          }
        };
        const many = ring ? 13 : 3 + Math.floor(random() * 2); const from = random() * TAU;
        for (let i = 0; i < many; i++) { const a = from + ((i + (random() - 0.5) * 0.5) / many) * TAU; grow(Math.cos(a) * 0.93, Math.sin(a) * 0.93, a + Math.PI + (random() - 0.5) * 0.5, ring ? 0.2 : 0.7 + random() * 0.45, ring ? 0.008 : 0.034, 2); }
      });
      return { heart: 0, over: (col, p) => blend(col, c.soot, 0.94 * read(p, 0)) };
    } },

  water: { keys: ['#5a6f80', '#93acbd', '#c6d6df', '#7f9bb0', '#dbe6ec', '#a5bccb'], light: '#f6fafc', dark: '#435867', quartz: '#eaf6ff',
    make: ({ random }) => { const bx = 0.05 + random() * 0.05; const by = -0.09 - random() * 0.04; return { heart: 0.42, facet: 0.25, wob: 0.05, core: (x, y, q) => { const col = [0, 1, 2].map((i) => mix(c.water[i], c.deepWater[i], smooth(-0.35, 0.3, y + 0.3 * x))); blend(col, c.white, 0.5 * smooth(0.05, 0.0, q)); const b = Math.hypot(x - bx, (y - by) * 1.12) / 0.15; blend(col, [0.55, 0.78, 0.88], 0.55 * smooth(1.02, 0.85, b)); blend(col, c.white, 0.85 * smooth(0.16, 0.06, Math.abs(b - 0.92)) * smooth(0.5, -0.6, (y - by) * 6)); blend(col, c.white, smooth(0.045, 0.02, Math.hypot(x - bx + 0.055, y - by + 0.05))); return col; } }; } },

  eyes: { keys: ['#5d6670', '#8d98a2', '#a9b2b8', '#76828d', '#bcc4c8', '#8b97a1'], light: '#e8ecee', dark: '#474f58', quartz: '#eef3f6',
    make: ({ seed, ring, random }) => {
      const spots = []; const many = ring ? 15 : 3; const from = random() * TAU;
      for (let i = 0; i < many; i++) { const a = from + ((i + random() * 0.4) / many) * TAU; const d = ring ? 0.86 : 0.46 + random() * 0.08; spots.push([Math.cos(a) * d, Math.sin(a) * d, ring ? 0.075 + random() * 0.03 : 0.27 + random() * 0.17]); }
      const rings = ['#1c1512', '#f3e9da', '#9c5a34', '#e9d6bd', '#5d3322', '#d8c4ae', '#f7f0e6'].map(hex); const last = rings.length - 1;
      return { heart: 0, over: (col, p) => { for (const [x, y, r] of spots) { const q = Math.max(0, Math.hypot(p.x - x, p.y - y) / r + 0.06 * noise(p.x * 5, p.y * 5, seed)); if (q >= 1) continue; const f = q * last; const i = Math.min(last - 1, Math.floor(f)); const e = smooth(0.7, 1, f - i); const mark = [0, 1, 2].map((k) => mix(rings[i][k], rings[i + 1][k], e) * (1.02 - 0.16 * q)); blend(col, mark, smooth(1, 0.95, q)); return; } } };
    } },

  sagenite: { keys: ['#4b3a4a', '#7b6478', '#94808f', '#6a5468', '#a593a0', '#7a6577'], light: '#cfc2ca', dark: '#33253a', quartz: '#f6eef4',
    make: ({ random, ink, ring }) => {
      const read = ink((line) => {
        const fans = ring ? 16 : 7; const from = random() * TAU;
        for (let i = 0; i < fans; i++) {
          const a = from + ((i + random() * 0.4) / fans) * TAU; const out = ring ? 0.9 : i % 2 ? 0.92 : 0.3 + random() * 0.4; const x = Math.cos(a) * out; const y = Math.sin(a) * out; const dir = ring || i % 2 ? a + Math.PI + (random() - 0.5) * 1.1 : random() * TAU; const len = ring ? 0.2 : 0.4 + random() * 0.4; const open = ring ? 1.1 : 0.7 + random() * 0.9;
          const n = ring ? 13 : 17;
          for (let k = 0; k < n; k++) { const b = dir + ((k + random() * 0.6) / n - 0.5) * open; const l = len * (0.62 + random() * 0.38); line(x, y, x + Math.cos(b) * l, y + Math.sin(b) * l, ring ? 0.0045 : 0.014, k % 3 ? 0 : 1); }
        }
      });
      return { heart: 0, over: (col, p) => { blend(col, c.gold, 0.95 * read(p, 0)); blend(col, c.straw, 0.95 * read(p, 1)); } };
    } },

  sardonyx: { keys: ['#5e1f10', '#8f3418', '#a8431f', '#742913', '#9c3c1c', '#6a2410'], light: '#fff3e6', dark: '#3c1209', quartz: '#ffeadb', white: 0.62, wide: 1.7,
    make: ({ seed, ring, random }) => ({ heart: 0, along: ring ? null : layers((random() - 0.5) * 0.24, 0.035, seed) }) },

  onyx: { keys: ['#0d0e11', '#17191d', '#101216', '#1c1f24', '#0f1013', '#16181c'], light: '#f7f5f1', dark: '#07080a', quartz: '#ffffff', white: 0.3, wide: 1.4, strong: 1,
    make: ({ seed, ring, random }) => ({ heart: 0, along: ring ? null : layers((random() < 0.5 ? -1 : 1) * (0.75 + random() * 0.35), 0.05, seed), skin: ['#5a5650', ring ? 0.028 : 0.05] }) },

  thunder: { keys: ['#5f8fb8', '#dfeaf2', '#8fb6d4', '#f3f7fa', '#6f9fc4', '#c3d8e6'], light: '#ffffff', dark: '#3f6a90', quartz: '#ffffff',
    make: ({ seed, ring, random, px }) => {
      const host = hex('#8a5a3c'); const hostDark = hex('#54331f');
      if (ring) return { skin: ['#7a4c31', 0.06] };
      // An uneven star: every point has its own direction and reach.
      const n = 4 + Math.floor(random() * 3); const turn = random() * TAU;
      const tips = Array.from({ length: n }, (_, i) => [turn + ((i + (random() - 0.5) * 0.45) / n) * TAU, 0.24 + random() * 0.2]);
      let out = 0; // how far the last point was outside the star
      const star = (a) => { let r = 0.42; for (const [at, reach] of tips) { const e = Math.abs(a - at - TAU * Math.round((a - at) / TAU)); r += reach * Math.max(0, 1 - e / 0.62) ** 2; } return r; };
      return { heart: 0.24, facet: 0, wob: 0.02, edge: (a) => 1 + 0.018 * noise(Math.cos(a) * 4, Math.sin(a) * 4, seed), skin: null,
        depth: (p) => { const s = star(p.a) + 0.03 * noise(p.x * 4, p.y * 4, seed) + 0.012 * noise(p.x * 11, p.y * 11, seed); out = p.d - s; return p.d > s ? 0.2 * clamp((1 - p.rim) / (1 - s)) : 0.2 + 0.8 * (1 - p.d / s); }, from: 0.2,
        over: (col, p) => { if (out < -px) return; const g = 0.5 + 0.5 * noise(p.x * 13, p.y * 13, seed) * 0.7 + 0.25 * noise(p.x * 31, p.y * 31, seed ^ 4); const rock = [0, 1, 2].map((k) => mix(hostDark[k], host[k], g) * (1.12 - 0.45 * p.rim ** 4)); blend(rock, hostDark, 0.9 * smooth(0.05, 0, out)); blend(col, rock, smooth(-px, px, out)); } };
    } },

  turritella: { keys: ['#2e1c12', '#4f3120', '#3d2517', '#5a3a26', '#45291a', '#38220f'], light: '#7d5a3e', dark: '#1d110a', quartz: '#e9d6ba',
    make: ({ random, ink, ring }) => {
      const read = ink((line, shape) => {
        const many = ring ? 26 : 12; const from = random() * TAU;
        for (let i = 0; i < many; i++) {
          const d = ring ? 0.86 : i < 4 ? 0.26 + random() * 0.08 : 0.68 + random() * 0.1; const a = from + (ring ? i / many : i < 4 ? i / 4 : (i - 3.6) / 8) * TAU; const x = Math.cos(a) * d; const y = Math.sin(a) * d; const dir = random() * TAU; const len = ring ? 0.13 : 0.34 + random() * 0.24; const w = len * 0.21;
          const px = -Math.sin(dir); const py = Math.cos(dir); const at = (t, s) => [x + Math.cos(dir) * len * (t - 0.5) + px * w * s, y + Math.sin(dir) * len * (t - 0.5) + py * w * s];
          const whorls = 6; const side = []; const back = [];
          for (let k = 0; k < whorls; k++) { const f = k / whorls; const e = (k + 0.55) / whorls; side.push(at(f, f), at(e - 0.04, e + 0.13), at(e + 0.04, e + 0.13)); back.unshift(at(f, -f)); back.unshift(at(e - 0.04, -e - 0.13)); back.unshift(at(e + 0.04, -e - 0.13)); }
          shape([...side, at(1, 0.75), at(1.06, 0.2), at(1, -0.6), ...back], 0);
          for (let k = 1; k < whorls; k++) { const f = k / whorls; const [x1, y1] = at(f - 0.03, f + 0.1); const [x2, y2] = at(f + 0.07, -f - 0.1); line(x1, y1, x2, y2, len * 0.045, 1); }
        }
      });
      return { heart: 0, over: (col, p) => { blend(col, c.shell, 0.95 * read(p, 0)); blend(col, c.shellDark, 0.95 * read(p, 1)); } };
    } },

  ocean: { keys: ['#3f6b5a', '#6f9a80', '#4f7f6c', '#86ad90', '#5b8a74', '#477562'], light: '#cfe0cd', dark: '#274a3d', quartz: '#f2f7ee',
    make: ({ seed, ring }) => { const k = ring ? 13 : 3.5; const orbs = ['#f3e6c8', '#e7a6a0', '#e6bf58', '#f7f1e4', '#c9604f'].map(hex); return { heart: 0, over: (col, p) => { const n = nearest(p.x * k + 20, p.y * k + 20, seed); const size = 0.36 + 0.16 * n.id; const q = n.d / size; if (q > 1.12) return; const a = orbs[Math.floor(n.id * 97) % 5]; const dark = orbs[(Math.floor(n.id * 97) + 4) % 5]; const e = smooth(1.12, 1, q); const ringed = [0, 1, 2].map((i) => mix(a[i], c.white[i], 0.65 * smooth(0.2, 0.05, Math.abs(q - 0.68)))); blend(ringed, dark, 0.85 * smooth(0.42, 0.28, q)); blend(ringed, c.white, 0.8 * smooth(0.14, 0.08, q)); blend(ringed, c.leafDark, 0.55 * smooth(0.12, 0.02, Math.abs(q - 1.02))); blend(col, ringed, e); } }; } },

  grape: { keys: ['#3a2358', '#6b46a0', '#8a63bd', '#5a3a8c', '#a583d2', '#7450ab'], light: '#d9c6ee', dark: '#22123c', quartz: '#e8d9fb',
    make: ({ seed, ring }) => {
      const k = ring ? 12 : 3.3; const berry = ['#6d46a6', '#9068c6', '#b392dc', '#7f8fc9', '#57368c'].map(hex);
      return { heart: 0, skin: null, cover: ring ? null : (x, y, r) => { const d = Math.hypot(x, y); if (d < 0.74) return 1; const n = nearest(x * k + 60, y * k + 60, seed); return Math.hypot(x - n.x / k, y - n.y / k) > 0.82 ? 0 : clamp((0.58 - n.d) * (r / k) + 0.5); },
        over: (col, p) => { const n = nearest(p.x * k + 60, p.y * k + 60, seed); const q = n.d / 0.58; if (q > 1) { col[0] = 0.02; col[1] = 0.01; col[2] = 0.035; return; } const b = berry[Math.floor(n.id * 89) % 5]; const nx = n.x / 0.58; const ny = n.y / 0.58; const light = clamp(0.42 + 0.75 * (Math.sqrt(Math.max(0, 1 - q * q)) * 0.62 - nx * 0.42 - ny * 0.52), 0.06, 1.25); for (let i = 0; i < 3; i++) col[i] = b[i] * light * 1.25 + 0.012; dim(col, 0.25 + 0.75 * smooth(0, 0.16, n.d2 - n.d)); blend(col, c.white, 0.8 * smooth(0.2, 0.06, Math.hypot(nx + 0.36, ny + 0.42))); } };
    } },

  wood: { keys: ['#7c2f1c', '#b5532a', '#d99a4a', '#8e3a22', '#c9743a', '#6e2a1d'], light: '#f2d9ae', dark: '#3f1a12', quartz: '#fbe9cf',
    make: ({ seed, ring, random }) => {
      const cracks = Array.from({ length: 7 }, () => [random() * TAU, 0.25 + random() * 0.45, random()]); const patch = ['#e0b45a', '#6b4a78', '#a9b0a6', '#c7482a'].map(hex);
      return { heart: 0, facet: 0.05, wob: 0.035, skin: ['#2b1a12', ring ? 0.045 : 0.1], over: (col, p) => {
        const tone = clamp((col[0] + col[1] + col[2]) * 0.9 + 0.12); const g = noise(p.x * 1.5 + 2, p.y * 1.5, seed) + 0.35 * noise(p.x * 4, p.y * 4, seed); const h = noise(p.x * 1.4, p.y * 1.4 + 6, seed ^ 5);
        blend(col, patch[0].map((v) => v * (0.5 + tone)), 0.75 * smooth(0.12, 0.34, g)); blend(col, patch[1].map((v) => v * (0.45 + tone)), 0.8 * smooth(0.14, 0.36, -g)); blend(col, patch[2].map((v) => v * (0.5 + tone)), 0.7 * smooth(0.24, 0.42, h));
        const fine = 0.5 + 0.5 * Math.sin((1 - p.t) * (ring ? 620 : 105) + 3 * noise(p.x * 3, p.y * 3, seed)); dim(col, 0.8 + 0.28 * fine);
        if (ring) return;
        for (const [a, len, id] of cracks) { let e = p.a - a - 0.06 * noise(p.d * 9, id * 9, seed); e = Math.abs(e - TAU * Math.round(e / TAU)) * p.d; blend(col, c.bark, 0.9 * smooth(0.026, 0.008, e + 0.02 * smooth(len, len + 0.3, 1 - p.d) + 0.014 * p.t)); }
      } };
    } },

  iron: { keys: ['#3f434d', '#5b606c', '#8e2314', '#a93018', '#3a3e48', '#6a707c', '#9c2a16', '#d99a2b'], light: '#eab443', dark: '#17181d', quartz: '#ffe3a8', mixed: true, white: 0.16, wide: 1.3,
    make: ({ seed, ring, random }) => { const flat = layers((random() - 0.5) * 0.9, 0.05, seed); const at = random() * 6; return { heart: 0, along: ring ? null : (p) => clamp(flat(p) + 0.075 * Math.sin(p.x * 5.2 + at) + 0.03 * Math.sin(p.x * 11 + at * 2)), over: (col, p) => { const gold = clamp((col[0] - col[2]) * 1.5) * clamp(col[1] * 3); dim(col, 1 + 0.35 * gold * Math.sin(p.x * 13 + 5 * noise(p.x * 2, p.y * 2, seed))); }, skin: ['#4a2a1c', 0.045] }; } },

  malachite: { keys: ['#053322', '#0f7a4c', '#46c088', '#0a4d33', '#1f9a63', '#7fdcae'], light: '#c4f3d6', dark: '#021c12', quartz: '#c8f5da', mixed: true, wide: 1.25,
    make: ({ seed, ring }) => ({ heart: 0, spread: 2, along: ring ? null : domes(1.75, seed, 1.25), skin: ['#1c2a20', 0.045] }) },

  azurite: { keys: ['#0a1c70', '#1b46c9', '#0d2a94', '#2558dd', '#0f7a5c', '#3fbf92', '#12349f', '#1a8f6c'], light: '#8fe0c4', dark: '#050f45', quartz: '#cfe6ff', mixed: true, white: 0.16, wide: 1.2,
    make: ({ seed, ring }) => ({ heart: 0, spread: 1.5, along: ring ? null : domes(1.05, seed, 1.05), skin: ['#14352c', 0.05] }) },

  rose: { keys: ['#a82a50', '#e2688a', '#f7c3cc', '#d64b74', '#fbdfe2', '#e87c98'], light: '#fff8f6', dark: '#8c1d42', quartz: '#ffe6ea', white: 0.44,
    make: ({ random, ring }) => { const n = ring ? 34 : 9 + Math.floor(random() * 4); const at = random() * TAU; return { heart: 0, facet: 0, wob: 0.02, skin: ['#5c3a34', 0.04], bend: ring ? 0.012 : 0.07, zig: (a) => Math.abs(Math.sin((a * n) / 2 + at)), edge: ring ? null : (a) => 0.97 + 0.035 * Math.abs(Math.sin((a * n) / 2 + at)) }; } },

  john: { keys: ['#2b1a78', '#5a34c4', '#f3dc8c', '#3a2296', '#f0c04a', '#6d4ad6'], light: '#fffaf0', dark: '#150a45', quartz: '#fff6dc', mixed: true, white: 0.2, wide: 1.2,
    make: ({ random, ring }) => { const n = ring ? 26 : 7; const at = random(); return { heart: 0.13, facet: 0.7, bend: ring ? 0.012 : 0.05, zig: (a) => Math.abs((((a / TAU + 1 + at) * n) % 1) * 2 - 1) }; } },

  melon: { keys: ['#1c6b3f', '#2f9a5a', '#f3f1e6', '#f48fb0', '#e2487e', '#c92c66'], light: '#ffffff', dark: '#0f4a2c', quartz: '#ffd3e0',
    make: ({ random, ring }) => {
      const turn = random() * TAU; const green = [c.leafDark, c.leaf];
      return { heart: 0, facet: 0.0, wob: 0.02, skin: null, edge: ring ? null : (a) => 0.93 + 0.055 * Math.cos(3 * (a - turn)) - 0.012 * Math.cos(6 * (a - turn)),
        over: (col, p) => { const tone = 0.88 + 0.24 * clamp((col[0] + col[1] + col[2]) / 2); const t = ring ? p.t * 2.6 : p.t; const base = [0, 1, 2].map((i) => mix(green[0][i], green[1][i], smooth(0, 0.14, t)));
          blend(base, c.white, smooth(0.17, 0.23, t)); blend(base, c.roseLight, smooth(0.26, 0.36, t)); blend(base, c.rose, smooth(0.36, 0.75, t)); for (let i = 0; i < 3; i++) col[i] = base[i] * tone * (1.05 - 0.12 * p.rim); } };
    } },

  septarian: { keys: ['#6f695f', '#8f887c', '#9a9386', '#7d766b', '#a59d8f', '#8a8377'], light: '#b9b1a3', dark: '#57514a', quartz: '#fff0c0',
    make: ({ seed, ring }) => { const k = ring ? 8 : 2.15; const turn = 0.4 + (seed % 7) * 0.13; const co = Math.cos(turn) * k; const si = Math.sin(turn) * k; return { heart: 0, skin: ['#6b6256', 0.03], over: (col, p) => { const x = p.x * co - p.y * si + 50 + 0.3 * noise(p.x * 2.2, p.y * 2.2, seed); const y = p.x * si + p.y * co + 50 + 0.3 * noise(p.x * 2.2 + 4, p.y * 2.2, seed); const n = nearest(x, y, seed); const e = n.d2 - n.d; const w = ring ? 0.16 : 0.3 * smooth(1.02, 0.45, p.rim); blend(col, c.aragonite, smooth(w + 0.1, w + 0.045, e) * smooth(0.98, 0.9, p.rim)); blend(col, c.calcite, smooth(w + 0.015, w - 0.03, e)); blend(col, c.calciteLight, 0.8 * smooth(w * 0.55, w * 0.2, e)); } }; } },

  bee: { keys: ['#f2b51d', '#f7cf3c', '#ee8a1e', '#f9de6a', '#f0a51c', '#f4c22c'], light: '#fbf3dc', dark: '#141210', quartz: '#fff3c4', black: 0.4, white: 0.12, wide: 1.6, strong: 1,
    make: ({ seed, ring, random }) => { const flat = layers((random() - 0.5) * 1.8, 0.16, seed); return { heart: 0, along: ring ? null : flat, skin: ['#3a342b', 0.045] }; } },

  opal: { keys: ['#3d2014', '#6a3a22', '#8a5230', '#4a2818', '#7a4528', '#5c321e'], light: '#a87048', dark: '#26130b', quartz: '#bff5ee',
    make: ({ seed, ring }) => { const fire = (x, y, k) => { const n = nearest(x * k + 70, y * k + 70, seed); const col = rainbow(0.36 + 0.42 * n.id + 0.12 * noise(x * 3, y * 3, seed), 1.05); blend(col, [0.1, 0.62, 0.72], 0.35); dim(col, 0.62 + 0.55 * smooth(0, 0.3, n.d2 - n.d)); return col; };
      return { heart: 0.4, facet: 0.1, wob: 0.09, core: (x, y) => fire(x, y, 7), over: (col, p) => { const v = Math.abs(noise(p.x * (ring ? 7 : 2.2), p.y * (ring ? 7 : 2.2), seed ^ 14)); blend(col, fire(p.x, p.y, ring ? 16 : 7), 0.95 * smooth(0.05, 0.02, v) * (ring ? smooth(0.03, 0.06, p.t) : smooth(0.1, 0.2, p.t))); } }; } },
};
export const NAMES = Object.keys(STONES);

/** Veins as short pieces of line that get thinner, sorted into squares so that a point only looks at the ones close by.
    Gives back how far a point is from the nearest one, 1 being its edge, and which way that lies. */
function veins(lines, reach) {
  const n = 26; const size = 2.2 / n; const near = Array.from({ length: n * n }, () => []); const hit = { q: 9, nx: 0, ny: 0, w: 0.01 };
  for (const l of lines) {
    const far = reach * Math.max(l.w1, l.w2) + size * 0.75;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * size - 1.1 - l.x; const y = (j + 0.5) * size - 1.1 - l.y; const f = clamp((x * l.dx + y * l.dy) * l.per);
      if (Math.hypot(x - l.dx * f, y - l.dy * f) < far) near[j * n + i].push(l);
    }
  }
  return (x, y) => {
    hit.q = 9;
    for (const l of near[clamp(Math.floor((y + 1.1) / size), 0, n - 1) * n + clamp(Math.floor((x + 1.1) / size), 0, n - 1)]) {
      const dx = x - l.x; const dy = y - l.y; const f = clamp((dx * l.dx + dy * l.dy) * l.per);
      const ex = dx - l.dx * f; const ey = dy - l.dy * f; const d = Math.hypot(ex, ey); const w = mix(l.w1, l.w2, f);
      if (d / w < hit.q) { hit.q = d / w; hit.nx = ex / (d || 1); hit.ny = ey / (d || 1); hit.w = w; }
    }
    return hit;
  };
}

// Rare finds that are a stone of their own. They are not in NAMES, so they
// never change which kind a session gets.
export const FINDS = {
  'gold-quartz': { keys: ['#ddd5ca', '#faf6ef', '#eee7dc', '#fffdfa', '#e9e1d5', '#fdfaf4'], light: '#ffffff', dark: '#cbbfae', quartz: '#ffffff', white: 0.42, black: 0.26,
    make: ({ seed, px, random }) => {
      const ramp = ['#4a2a06', '#94600f', '#d8a02c', '#f8d469', '#fff6d2'].map(hex); const milk = hex('#b4bccb'); const warm = hex('#f4dfb4');
      const lines = [];
      const add = (x, y, nx, ny, w1, w2) => { const dx = nx - x; const dy = ny - y; lines.push({ x, y, dx, dy, per: 1 / (dx * dx + dy * dy || 1), w1: Math.max(0.005, w1), w2: Math.max(0.005, w2) }); };
      const grow = (x, y, dir, len, w, left) => {
        const steps = Math.max(3, Math.round(len / 0.1)); const step = len / steps; let turn = (random() - 0.5) * 0.5; let wide = w; let side = random() < 0.5 ? 1 : -1;
        for (let i = 0; i < steps; i++) {
          const next = w * (1 - 0.86 * ((i + 1) / steps)) * (0.6 + random() * 0.8); const nx = x + Math.cos(dir) * step; const ny = y + Math.sin(dir) * step;
          add(x, y, nx, ny, wide, next);
          if (left && i && random() < 0.42) { side = -side; grow(nx, ny, dir + side * (0.45 + random() * 0.8), len * (0.2 + random() * 0.45) * (1 - 0.4 * (i / steps)), next * 0.7, left - 1); }
          if (random() < 0.16) { const a = random() * TAU; const d = 0.05 + random() * 0.09; const fx = nx + Math.cos(a) * d; const fy = ny + Math.sin(a) * d; add(fx, fy, fx + 0.012, fy + 0.008, 0.008 + random() * 0.013, 0.006); }
          x = nx; y = ny; wide = next; turn = (turn + (random() - 0.5) * 0.9) * 0.75; dir += turn * 0.7;
        }
      };
      const from = random() * TAU;
      for (let i = 0; i < 3; i++) { const a = from + ((i + (random() - 0.5) * 0.5) / 3) * TAU; grow(Math.cos(a) * 0.95, Math.sin(a) * 0.95, a + Math.PI + (random() - 0.5) * 0.9, 0.6 + random() * 0.55, [0.062, 0.048, 0.036][i] * (1 + px * 14), 2); }
      const nearest = veins(lines, 3.6);
      const gold = (col, light, k) => { const v = clamp(light) * 3.999; const i = v | 0; blend(col, [0, 1, 2].map((b) => mix(ramp[i][b], ramp[i + 1][b], v - i)), k); };
      const pit = (x, y, q, lit) => { const col = [0, 0, 0]; gold(col, lit < 0 ? 0.93 : 0.2 + 0.72 * lit + 0.12 * smooth(0.03, 0.15, q), 1); return col; };
      return { heart: 0.19, facet: 0.75, wob: 0.09, skin: null, core: pit, over: (col, p) => {
        // Milky quartz, cool where it is thick and warm next to the gold.
        const cloud = noise(p.x * 1.6 + 3, p.y * 1.6, seed) + 0.5 * noise(p.x * 3.4, p.y * 3.4 + 8, seed ^ 2);
        blend(col, milk, 0.4 * smooth(0.05, 0.8, cloud)); dim(col, 0.84 + 0.14 * smooth(1, 0.55, p.rim));
        const wx = p.x + 0.04 * noise(p.x * 5, p.y * 5, seed) + 0.016 * noise(p.x * 17, p.y * 17, seed ^ 6); const wy = p.y + 0.04 * noise(p.x * 5 + 9, p.y * 5, seed) + 0.016 * noise(p.x * 17 + 9, p.y * 17, seed ^ 6);
        const v = nearest(wx, wy); const soft = (px * 0.9) / v.w;
        blend(col, warm, 0.55 * smooth(3.4, 1, v.q)); dim(col, 1 - 0.34 * smooth(1.8, 1, v.q) * clamp(0.5 + v.nx * 0.5 + v.ny * 0.6));
        gold(col, 0.62 - (v.nx * 0.5 + v.ny * 0.62) * clamp(v.q) * 0.75 + 0.15 * noise(p.x * 24, p.y * 24, seed ^ 11), smooth(1 + soft, 1 - soft, v.q));
        // Gold leaf around the edge, and a fine line where the crystals begin.
        const tilt = Math.cos(p.a) * 0.5 + Math.sin(p.a) * 0.62; const e = (1 - p.rim) / 0.045;
        gold(col, 0.58 - tilt * 0.5 * (1 - e * 1.6) + 0.07 * noise(p.x * 9, p.y * 9, seed ^ 3), smooth(1 + px * 20, 1 - px * 20, e));
        gold(col, 0.6 + tilt * 0.4, smooth(0.8 - px * 1.5, 0.8, p.t));
      } };
    } },
};
