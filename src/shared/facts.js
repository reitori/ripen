// What a theme says about one piece in the session panel. `entries` is either
// an object, matched by the piece's name, or a list, from which every session
// gets one that stays the same.
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
export function score(text) {
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.codePointAt(0), 16777619);
  n = Math.imul(n ^ (n >>> 15), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return (n ^ (n >>> 16)) >>> 0;
}

/** Every entry gets a score for this session and the highest wins, so adding one later moves few sessions. */
export function entryFor(facts, seed, name) {
  if (!facts) return null;
  if (!Array.isArray(facts.entries)) return name ? own(facts.entries, name) : null;
  let best = null; let top = -1;
  facts.entries.forEach((e, i) => { const n = score(`${seed}/${e.id || i}`); if (n > top) { top = n; best = e; } });
  return best;
}

const TONES = ['good', 'care', 'danger', 'plain'];
const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
const array = (v) => (Array.isArray(v) ? v : v ? [v] : []);
export function entry(e) {
  const [label, tone] = array(e?.badge);
  return {
    id: text(e?.id, 60), badge: text(label, 40) ? [text(label, 40), TONES.includes(tone) ? tone : 'plain'] : null,
    quote: text(e?.quote, 1200), by: text(e?.by, 200), title: text(e?.title, 120),
    rows: array(e?.rows).map((r) => [text(r?.[0], 40), text(r?.[1], 400)]).filter(([a, b]) => a && b).slice(0, 12),
    text: array(e?.text).map((p) => text(p, 2000)).filter(Boolean).slice(0, 8), source: text(e?.source, 400),
  };
}
/** Bring a theme's file into the shape above, whatever was typed into it. */
export function readFacts(f) {
  if (!f || typeof f !== 'object' || !f.entries || typeof f.entries !== 'object') throw new Error('has no "entries".');
  return { title: text(f.title, 80), note: text(f.note, 400), entries: Array.isArray(f.entries) ? f.entries.map(entry) : Object.fromEntries(Object.entries(f.entries).map(([k, e]) => [k, entry(e)])) };
}
