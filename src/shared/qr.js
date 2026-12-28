// A QR code for a short text such as a link, after the standard (ISO/IEC 18004): bytes, error correction M, versions 1 to 10.
const PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26]; // words for error correction in each block, by version
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

// Arithmetic in the field of 256 numbers that the error correction works in.
const EXP = new Uint8Array(255); const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i += 1) { EXP[i] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function correction(data, n) {
  let by = [1]; // the polynomial to divide by, highest power first
  for (let i = 0; i < n; i += 1) { const next = [...by, 0]; by.forEach((v, j) => { next[j + 1] ^= times(v, EXP[i]); }); by = next; }
  const rest = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i += 1) { const f = rest[i]; if (f) by.forEach((v, j) => { rest[i + j] ^= times(v, f); }); }
  return rest.slice(data.length);
}

/** Where the small squares sit, along both sides. */
function spots(version) {
  if (version === 1) return [];
  const last = version * 4 + 10; const n = Math.floor(version / 7) + 2; const step = Math.ceil((last - 6) / (n - 1) / 2) * 2;
  return [6, ...Array.from({ length: n - 1 }, (_, i) => last - step * (n - 2 - i))];
}

const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

/** How hard a pattern is to read: long runs, blocks of one color, shapes like the corners, too dark or too light. */
function trouble(m) {
  const n = m.length; let sum = 0; let dark = 0;
  for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) {
    for (let i = 0; i < n; i += 1) {
      let line = ''; for (let j = 0; j < n; j += 1) line += at(i, j) ? 1 : 0;
      for (const run of line.match(/0{5,}|1{5,}/g) || []) sum += run.length - 2;
      for (let j = 0; j + 11 <= n; j += 1) { const s = line.slice(j, j + 11); if (s === '10111010000' || s === '00001011101') sum += 40; }
    }
  }
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) { dark += m[y][x] ? 1 : 0; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) sum += 3; }
  return sum + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}

/** Rows of true (dark) and false. Without the quiet edge of four that belongs around it. */
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 0; let words; let room;
  do {
    version += 1; if (version > 10) throw new Error('Too long for a code');
    const align = Math.floor(version / 7) + 2;
    const bits = (16 * version + 128) * version + 64 - (version > 1 ? (25 * align - 10) * align - 55 : 0) - (version > 6 ? 36 : 0);
    words = Math.floor(bits / 8); room = words - PER_BLOCK[version - 1] * BLOCKS[version - 1];
  } while (bytes.length + (version > 9 ? 3 : 2) > room);

  // The text as words, filled up, in blocks that each get their own correction, and dealt out in turn.
  let bits = `0100${bytes.length.toString(2).padStart(version > 9 ? 16 : 8, '0')}${bytes.map((b) => b.toString(2).padStart(8, '0')).join('')}0000`;
  const data = bits.match(/.{1,8}/g).slice(0, room).map((b) => parseInt(b.padEnd(8, '0'), 2));
  for (let i = 0; data.length < room; i += 1) data.push(i % 2 ? 17 : 236);
  const count = BLOCKS[version - 1]; const short = Math.floor(room / count); const longer = room % count;
  const blocks = []; for (let i = 0, at = 0; i < count; i += 1) { const size = short + (i >= count - longer ? 1 : 0); blocks.push(data.slice(at, at + size)); at += size; }
  const fixes = blocks.map((b) => correction(b, PER_BLOCK[version - 1]));
  const all = [];
  for (let i = 0; i <= short; i += 1) for (const b of blocks) if (i < b.length) all.push(b[i]);
  for (let i = 0; i < PER_BLOCK[version - 1]; i += 1) for (const f of fixes) all.push(f[i]);
  bits = all.map((w) => w.toString(2).padStart(8, '0')).join('');

  const n = version * 4 + 17; const m = Array.from({ length: n }, () => Array(n).fill(false)); const taken = m.map((r) => [...r]);
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = !!on; taken[y][x] = true; } };
  for (let i = 0; i < n; i += 1) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let y = -4; y <= 4; y += 1) for (let x = -4; x <= 4; x += 1) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  const at = spots(version); const end = at.length - 1;
  at.forEach((cy, j) => at.forEach((cx, i) => { if ((i === 0 && j === 0) || (i === 0 && j === end) || (i === end && j === 0)) return; for (let y = -2; y <= 2; y += 1) for (let x = -2; x <= 2; x += 1) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  /** Which mask is used, twice, with its own correction. */
  const format = (mask) => {
    let rest = mask; for (let i = 0; i < 10; i += 1) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const v = ((mask << 10) | rest) ^ 0x5412; const bit = (i) => (v >> i) & 1;
    for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i += 1) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i += 1) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);
  if (version > 6) { let rest = version; for (let i = 0; i < 12; i += 1) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25); const v = (version << 12) | rest; for (let i = 0; i < 18; i += 1) { const a = n - 11 + (i % 3); const b = Math.floor(i / 3); set(a, b, (v >> i) & 1); set(b, a, (v >> i) & 1); } }

  // The words run up and down in columns of two, from the lower right.
  const free = []; let up = true;
  for (let right = n - 1; right > 0; right -= 2) { if (right === 6) right = 5; for (let i = 0; i < n; i += 1) for (const x of [right, right - 1]) { const y = up ? n - 1 - i : i; if (!taken[y][x]) free.push([x, y]); } up = !up; }
  let best = null; let least = Infinity;
  MASKS.forEach((mask, k) => {
    free.forEach(([x, y], i) => { m[y][x] = (bits[i] === '1') !== (mask(x, y) === 0); }); format(k);
    const t = trouble(m); if (t < least) { least = t; best = m.map((r) => [...r]); }
  });
  return best;
}
