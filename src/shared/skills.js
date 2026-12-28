// The skill tree: what the person wants to learn, and what each skill takes first.
//
// A saved skill is { id, name, state, at, x, y, needs, goal, created, updatedAt }.
// `state` is 'todo', 'learning' or 'done', and `at` is when that last changed.
// `x` and `y` are the middle of its box. `needs` lists the ids of what it takes,
// which is drawn below it. With `goal`, the box stands for a big goal from the
// logbook: its words and whether it is done come from that record in `tasks`.

export const STATES = ['todo', 'learning', 'done'];
export const MOST = 200; // letters in a name

const BOX = { w: 180, h: 48 };
const GOAL = { w: 250, h: 72 };
const even = (n) => Math.ceil(n / 2) * 2; // so that the middle is a whole number
/** The box of a skill. The width stays the same, and the height goes by the lines of its name (`.skill b` in style.css). */
export const sizeOf = ({ isGoal, lines = 1 }) => (isGoal ? { w: GOAL.w, h: Math.max(GOAL.h, even(lines * 18.08 + 42)) } : { w: BOX.w, h: Math.max(BOX.h, even(lines * 16.47 + 15)) });

const IN = 30; // how far a list of skills is moved in from the one above it
const BETWEEN = 12; // room between two in such a list
const FIRST = 22; // room above the first
// OPEN QUESTION: are the rows close enough now? This was 62 until 1.11.2.
const ROW = 36; // room between two rows
const GAP = 30; // room between two branches
const APART = 80; // room between two trees

export const isSkill = (s) => !!s && typeof s.id === 'string' && (s.deleted || (typeof s.name === 'string' && Number.isFinite(s.x) && Number.isFinite(s.y)));

/** The parts of a change that may be saved, each in its proper form. */
export function skillPart(s) {
  const out = {};
  if (s.name !== undefined) out.name = String(s.name).trim().slice(0, 500);
  if (STATES.includes(s.state)) out.state = s.state;
  for (const k of ['x', 'y']) if (Number.isFinite(s[k])) out[k] = Math.round(Math.max(-1e5, Math.min(1e5, s[k])));
  if (Array.isArray(s.needs)) out.needs = [...new Set(s.needs.filter((id) => typeof id === 'string' && id !== s.id))].slice(0, 200);
  if (typeof s.goal === 'string' || s.goal === null) out.goal = s.goal;
  if (out.name === '') delete out.name;
  return out;
}

/** The big goals in the order of the logbook, which is also their order in the skill tree. */
export const bigGoals = (tasks) => tasks.filter((t) => t.goal && t.id !== 'goals').sort((a, b) => a.created - b.created);

/** Whether `to` is somewhere below `from`. */
export function leadsTo(t, from, to, seen = new Set()) {
  if (from === to) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return !!t.get(from)?.needs.some((id) => leadsTo(t, id, to, seen));
}

/**
 * The tree as a map from id to skill, each with `needs`, `over` (the ones that need
 * it), `isGoal`, `rank` (the place of the goal in the logbook) and `standing`: 'done', 'learning', 'ready' when nothing is in the
 * way any more, or 'later'. Lines to skills that are gone are left out, and so is a
 * line that would close a circle, as two Macs can make together. `linesOf` counts the
 * lines that a name takes on the screen.
 */
export function treeOf(skills, tasks = [], linesOf = () => 1) {
  const goals = new Map(bigGoals(tasks).map((t, rank) => [t.id, { ...t, rank }]));
  const t = new Map(skills.map((s) => {
    const goal = goals.get(s.goal);
    return [s.id, { ...s, ...(goal ? { name: goal.text, state: goal.done ? 'done' : 'todo' } : {}), isGoal: !!goal, rank: goal?.rank ?? Infinity, needs: [], over: [] }];
  }));
  for (const s of skills) {
    for (const id of s.needs || []) {
      const it = t.get(id); const from = t.get(s.id);
      if (!it || from.needs.includes(id) || leadsTo(t, id, s.id)) continue;
      from.needs.push(id); it.over.push(s.id);
    }
  }
  for (const s of t.values()) s.lines = linesOf(s);
  for (const s of t.values()) s.standing = s.state !== 'todo' ? s.state : s.needs.every((id) => t.get(id).state === 'done') ? 'ready' : 'later';
  return t;
}

/** Everything below a skill, each once. */
export function below(t, id, out = new Set()) {
  for (const n of t.get(id)?.needs || []) if (!out.has(n)) { out.add(n); below(t, n, out); }
  return out;
}
/** How far a goal is: the skills below it, and how many of those are done. */
export function progressOf(t, id) {
  const all = [...below(t, id)];
  return { all: all.length, done: all.filter((x) => t.get(x).state === 'done').length };
}
/** A skill with what is below it, without what another branch needs too. It moves as one. */
export function branch(t, id) {
  const all = new Set([id]);
  for (let more = true; more;) {
    more = false;
    for (const x of [...all]) for (const n of t.get(x).needs) if (!all.has(n) && t.get(n).over.every((o) => all.has(o))) { all.add(n); more = true; }
  }
  return all;
}
export function rootOf(t, id) { let s = t.get(id); while (s?.over.length) s = t.get(s.over[0]); return s?.id; }

/**
 * Where everything goes when the tree is in order: a goal on top, its branches side
 * by side below it, and what a branch takes in a list, moved in step by step. So it
 * stays narrow enough to read. The trees stand side by side in the order that their
 * goals have in the logbook, from where the leftmost one is now, and trees without a
 * goal follow. With `only`, just the tree under that skill is put in order, where it
 * stands.
 */
export function tidy(t, only = null, row = ROW) {
  const at = new Map();
  // A skill that several others need hangs below the lowest of them.
  const deep = new Map();
  const depth = (id) => { if (!deep.has(id)) deep.set(id, Math.max(-1, ...t.get(id).over.map(depth)) + 1); return deep.get(id); };
  const kids = new Map([...t.keys()].map((id) => [id, []]));
  for (const s of t.values()) if (s.over.length) kids.get(s.over.reduce((a, b) => (depth(b) > depth(a) ? b : a))).push(s.id);
  // They keep the order that they have on the screen now.
  for (const list of kids.values()) {
    const xs = list.map((id) => t.get(id).x);
    const k = Math.max(...xs) - Math.min(...xs) < BOX.w / 2 ? 'y' : 'x';
    list.sort((a, b) => t.get(a)[k] - t.get(b)[k] || t.get(a).created - t.get(b).created);
  }
  const listed = (id) => kids.get(id).length > (t.get(id).isGoal ? 5 : 1);
  /** How far a list reaches to the right of the left edge of the skill it belongs to. */
  const reach = (id) => Math.max(...kids.get(id).map((n) => IN + Math.max(sizeOf(t.get(n)).w, reach(n))), 0);
  const wide = new Map(); // the room that each branch takes, left and right of its middle
  const measure = (id) => {
    const { w } = sizeOf(t.get(id)); const k = kids.get(id);
    let room = { l: w / 2, r: w / 2, at: [] };
    if (listed(id)) room = { l: w / 2, r: Math.max(w / 2, reach(id) - w / 2), at: [] };
    else if (k.length) {
      let x = 0; const mid = [];
      for (const n of k) { const m = measure(n); mid.push(x + m.l); x += m.l + m.r + GAP; }
      const c = Math.round((mid[0] + mid.at(-1)) / 20) * 10;
      room = { l: Math.max(w / 2, c), r: Math.max(w / 2, x - GAP - c), at: mid.map((m) => m - c) };
    }
    wide.set(id, room);
    return room;
  };
  /** Place what `id` takes in a list from `low` down, and say where that ends. */
  const list = (id, left, low, room) => {
    let end = low;
    for (const n of kids.get(id)) {
      const own = sizeOf(t.get(n)); const x = left + IN;
      at.set(n, { x: x + own.w / 2, y: end + (end === low ? room : BETWEEN) + own.h / 2 });
      end = list(n, x, at.get(n).y + own.h / 2, BETWEEN);
    }
    return end;
  };
  const put = (id, x, y) => {
    at.set(id, { x, y });
    const { w, h } = sizeOf(t.get(id)); const low = y + h / 2;
    if (listed(id)) list(id, x - w / 2, low, FIRST);
    else kids.get(id).forEach((n, i) => put(n, x + wide.get(id).at[i], low + row + sizeOf(t.get(n)).h / 2));
  };
  if (only) { measure(only); const { x, y } = t.get(only); put(only, x, y); return at; }

  const roots = [...t.values()].filter((s) => !s.over.length).sort((a, b) => a.x - b.x || a.y - b.y || a.created - b.created);
  const trees = roots.filter((s) => s.needs.length || s.isGoal); const loose = roots.filter((s) => !s.needs.length && !s.isGoal);
  const first = trees[0] || loose[0]; // the leftmost
  if (!first) return at;
  let x = first.x; const top = first.y - sizeOf(first).h / 2;
  const rank = new Map(trees.map((s) => [s.id, Math.min(...[s.id, ...below(t, s.id)].map((id) => t.get(id).rank))]));
  trees.sort((a, b) => (rank.get(a.id) === rank.get(b.id) ? 0 : rank.get(a.id) - rank.get(b.id)));
  trees.forEach((s, i) => { const { l, r } = measure(s.id); if (i) x += l; put(s.id, x, top + sizeOf(s).h / 2); x += r + APART; });
  // Skills without any line stand in columns after the trees.
  if (trees.length) x += BOX.w / 2;
  let y = top;
  loose.sort((a, b) => a.created - b.created).forEach((s, i) => {
    if (i && i % 6 === 0) { x += BOX.w + GAP; y = top; }
    const { h } = sizeOf(s);
    at.set(s.id, { x, y: y + h / 2 }); y += h + BETWEEN;
  });
  return at;
}
export const inOrder = (t, only = null, row = ROW) => [...tidy(t, only, row)].every(([id, p]) => Math.abs(p.x - t.get(id).x) < 1 && Math.abs(p.y - t.get(id).y) < 1);
