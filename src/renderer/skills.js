// The skill tree, the second page above the timer. Boxes stand for skills and for the
// big goals of the logbook, and a line leads from each one down to what it takes.
// The view is moved by scrolling and by dragging the empty space. Scrolling stops at
// the edge of the tree, and from its lower edge the next swipe leads to the timer.
//
// Changes go into `live` first and are drawn from there, so nothing waits for the
// file. `save()` sends them. A tree that nobody has moved by hand puts itself in
// order after each change (`reshape`), and Tidy Up does so for the others.
import { cmd, h, icon, roundButton, segmented, svg, toast } from './ui.js';
import { app } from './state.js';
import { drawings, lookOf, pieceImg } from './pieces.js';
import { cheer, sprout } from './cheer.js';
import { addGoal, goals, SURE } from './goals.js';
import { MOST, branch, inOrder, leadsTo, progressOf, rootOf, sizeOf, tidy, treeOf } from '../shared/skills.js';

const STATE = [['todo', 'Not Started'], ['learning', 'Learning'], ['done', 'Done']];
const WORDS = { ready: 'ready to learn', learning: 'learning', done: 'done', later: 'later' };
const FULL = 8; // lines in a box, as in style.css
const GRID = 20; const SNAP = 10; const EDGE = 40; const LOW = 70; // px
const cam = { x: 0, y: 0, z: 1, set: false };
const live = new Map(); // changes that are not saved yet, by id
const typed = new Map(); // names that are being written or on their way to the file, by id
const counted = new Map(); // how many lines a name takes
const boxes = new Map(); const wires = new Map();
let t = new Map();
let sel = null; // { id } or { from, to }
let editing = null;
let asking = false;
let drag = null;
let last = { on: null, at: 0 }; // the click before, for a double-click
let moved = false; // names that grew have moved something, which is not saved yet
let ruler; let font;
let box; let world; let web; let ghost; let tip; let key; let hint; let chips; let empty; let tools; let tidyUp; let center; let zoomText;

/** How many lines a name takes in its box, measured once in a copy that nobody sees. */
function linesOf(s) {
  const name = typed.get(s.id) ?? s.name; const k = `${s.isGoal}${font}${name}`;
  if (!counted.has(k)) {
    if (!ruler) { ruler = h('div', { 'aria-hidden': 'true' }, h('b')); document.body.append(ruler); }
    ruler.className = `skill-ruler${s.isGoal ? ' goal' : ''}`;
    const b = ruler.firstChild; b.textContent = name;
    counted.set(k, Math.max(1, Math.round(b.offsetHeight / parseFloat(getComputedStyle(b).lineHeight))));
  }
  return counted.get(k);
}
function read() {
  const was = t; font = getComputedStyle(document.body).fontFamily;
  const list = app.s.skills.map((s) => (live.has(s.id) ? { ...s, ...live.get(s.id) } : s));
  const known = new Set(list.map((s) => s.id));
  for (const [id, p] of live) if (!known.has(id) && p.created) list.push({ id, state: 'todo', needs: [], ...p });
  const now = list.filter((s) => !s.deleted);
  t = treeOf(now, app.s.tasks, linesOf);
  if (!was.size) closeUp(treeOf(now, app.s.tasks));
  if ([...t.values()].some((s) => was.has(s.id) && sizeOf(was.get(s.id)).h !== sizeOf(s).h) && !inOrder(t)) makeRoom(was);
}
const change = (id, part) => { live.set(id, { ...live.get(id), ...part }); };
async function save() {
  const sent = [...live].filter(([, p]) => !p.deleted); moved = false;
  draw();
  try { if (sent.length) await cmd('saveSkills', sent.map(([id, p]) => ({ id, ...p }))); } finally { for (const [id, p] of sent) if (live.get(id) === p) live.delete(id); draw(); }
}

// ---- Order ------------------------------------------------------------------
function place(at) {
  for (const [id, p] of at) { const s = t.get(id); if (s.x !== p.x || s.y !== p.y) change(id, p); }
  read();
}
/** Ripen 1.11 kept the rows further apart. The trees that it had put in order get the new distance, once. */
function closeUp(was) {
  const own = [...t.values()].filter((s) => !s.over.length && inOrder(was, s.id, 62) && !inOrder(t, s.id)).map((s) => s.id);
  if (!own.length) return;
  moved = true;
  if (inOrder(was, null, 62)) place(tidy(t)); else for (const id of own) place(tidy(t, id));
}
/** Boxes have grown or shrunk with their names. They keep their upper edge, and what was in order is put in order again. */
function makeRoom(was) {
  const all = inOrder(was); const own = [...t.values()].filter((s) => !s.over.length && was.has(s.id) && inOrder(was, s.id)).map((s) => s.id);
  for (const s of t.values()) { const by = was.has(s.id) ? (sizeOf(s).h - sizeOf(was.get(s.id)).h) / 2 : 0; if (by) change(s.id, { y: s.y + by }); }
  moved = true; read();
  if (all) place(tidy(t)); else for (const id of own) place(tidy(t, id));
}
/** Make a change, and put things in order again if they were before: all of them, or else the tree that `near` is in. */
function reshape(run, near = null) {
  const all = inOrder(t); const root = near && rootOf(t, near); const own = root && inOrder(t, root);
  run(); read();
  if (all) place(tidy(t)); else if (own && t.has(root)) place(tidy(t, rootOf(t, root)));
}
/** What it takes to go back to how the tree is now. */
function memory() {
  const was = [...t.values()].map(({ id, x, y, needs }) => ({ id, x, y, needs }));
  return () => { for (const { id, ...s } of was) if (t.has(id)) change(id, s); read(); return save(); };
}
function tidyNow() {
  endEdit();
  const back = memory();
  place(tidy(t)); fit(true); save();
  toast('Tidied up', '', back);
}

// ---- Adding, connecting, taking away -------------------------------------------
function freeSpot(x, y) {
  while ([...t.values()].some((s) => Math.abs(s.x - x) < (sizeOf(s).w + 180) / 2 && Math.abs(s.y - y) < (sizeOf(s).h + 48) / 2)) y += 60;
  return { x: Math.round(x / SNAP) * SNAP, y: Math.round(y / SNAP) * SNAP };
}
const middle = () => [(box.clientWidth / 2 - cam.x) / cam.z, (box.clientHeight / 2 - cam.y) / cam.z];
/** A place for one more skill that `over` takes: after the last one, or below. */
function spotBelow(over) {
  const s = t.get(over); const others = s.needs.map((id) => t.get(id)); const end = others.at(-1);
  if (!end) return freeSpot(s.x, s.y + sizeOf(s).h / 2 + 60);
  return s.isGoal ? freeSpot(end.x + 210, end.y) : freeSpot(end.x, end.y + sizeOf(end).h / 2 + 36);
}
/** A new box to write in: below `over`, at a point, or on its own. `star` makes it a big goal. */
function add({ over = null, at = null, star = false } = {}) {
  endEdit();
  if (over && !t.has(over)) return;
  const id = crypto.randomUUID(); const from = sel;
  const make = () => {
    const spot = at ? { x: Math.round(at[0] / SNAP) * SNAP, y: Math.round(at[1] / SNAP) * SNAP } : over ? spotBelow(over) : freeSpot(...middle());
    change(id, { name: '', created: Date.now(), ...spot });
    if (over) change(over, { needs: [...t.get(over).needs, id] });
  };
  if (at) { make(); read(); } else reshape(make, over);
  edit(id, { fresh: true, star, from });
}
function connect(from, to) {
  if (t.get(from).needs.includes(to)) return;
  if (leadsTo(t, to, from)) { toast(`“${t.get(to).name}” already needs “${t.get(from).name}”.`); return; }
  reshape(() => change(from, { needs: [...t.get(from).needs, to] }), from);
  save();
}
function cut({ from, to }) {
  const back = memory();
  reshape(() => change(from, { needs: t.get(from).needs.filter((id) => id !== to) }), from);
  sel = null; save();
  toast('Line removed', '', back);
}
async function remove(id) {
  const back = memory(); const { isGoal, over } = t.get(id);
  reshape(() => change(id, { deleted: true }), over[0]);
  sel = null; draw();
  await cmd('deleteSkills', [id]);
  live.delete(id); await save();
  toast(isGoal ? 'Taken off the tree. The goal is still in your logbook.' : 'Skill deleted', '', async () => { await cmd('restoreSkills', [id]); read(); await back(); });
}
const removeSelected = () => (sel?.id ? remove(sel.id) : sel && cut(sel));

// ---- How far along -----------------------------------------------------------
function setState(id, state) {
  if (t.get(id).state === state) return;
  if (state === 'done') sprout(boxes.get(id).mark.getBoundingClientRect());
  change(id, { state }); read(); save();
}
async function finishGoal(id, done) {
  asking = false;
  const task = app.s.tasks.find((x) => x.id === t.get(id).goal);
  await cmd('saveTask', { id: task.id, done });
  if (done) cheer(task);
}
async function makeGoal(id) {
  const goal = await addGoal(t.get(id).name);
  reshape(() => change(id, { goal }), id);
  await save();
}
/** Bring a goal from the logbook into view, and put it into the tree first if it isn't there. */
export function showGoal(task) {
  endEdit();
  let id = [...t.values()].find((s) => s.goal === task)?.id;
  if (!id) {
    id = crypto.randomUUID();
    reshape(() => change(id, { name: app.s.tasks.find((x) => x.id === task).text, goal: task, created: Date.now(), ...freeSpot(...middle()) }));
    save();
  }
  select({ id }); reveal(id);
}

// ---- Writing a name ------------------------------------------------------------
function edit(id, more = {}) {
  sel = { id }; asking = false;
  const s = t.get(id);
  const area = h('textarea', { rows: 2, maxlength: s.isGoal ? 500 : MOST, 'aria-label': 'Name', placeholder: more.star ? 'Your big goal' : 'Name a skill', value: s.name, onblur: () => endEdit(), oninput: () => { typed.set(id, area.value); draw(); } });
  editing = { id, area, ...more };
  draw();
  boxes.get(id).el.append(area);
  area.focus({ preventScroll: true }); area.select();
  reveal(id);
}
function endEdit(keep = true) {
  if (!editing) return;
  const { id, area, fresh, star, from } = editing;
  editing = null; area.remove();
  const s = t.get(id); const name = keep ? area.value.trim().replace(/\s+/g, ' ') : '';
  if (name && name !== s.name) typed.set(id, name); else typed.delete(id);
  if (fresh && !name) { live.clear(); moved = false; sel = from && (from.id ? t.has(from.id) : true) ? from : null; draw(); return; }
  if (typed.has(id) && !s.isGoal) change(id, { name });
  read();
  const saved = Promise.all([save(), typed.has(id) && s.isGoal && cmd('saveTask', { id: s.goal, text: name })]).finally(() => { if (editing?.id !== id && typed.delete(id)) draw(); });
  if (star) saved.then(() => makeGoal(id));
}
/** Keep what is being typed. */
export function saveSkills() { endEdit(); if (sel) { sel = null; asking = false; draw(); } }

// ---- The view -------------------------------------------------------------------
function bounds() {
  const all = [...t.values()]; if (!all.length) return null;
  const of = (f, pick) => pick(...all.map(f));
  return { l: of((s) => s.x - sizeOf(s).w / 2, Math.min), r: of((s) => s.x + sizeOf(s).w / 2, Math.max), t: of((s) => s.y - sizeOf(s).h / 2, Math.min), b: of((s) => s.y + sizeOf(s).h / 2, Math.max) };
}
function look(glide = false) {
  if (glide) { box.classList.add('glide'); clearTimeout(look.timer); look.timer = setTimeout(() => box.classList.remove('glide'), 320); }
  world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`;
  const g = GRID * cam.z * (cam.z < 0.6 ? 2 : 1);
  box.style.backgroundSize = `${g}px ${g}px`;
  box.style.backgroundPosition = `${cam.x - g / 2}px ${cam.y - g / 2}px`;
  zoomText.textContent = `${Math.round(cam.z * 100)}%`;
  putTip();
}
function fit(glide = false) {
  const b = bounds(); const [w, t2] = [box.clientWidth, box.clientHeight];
  if (!b || !w) return;
  cam.z = Math.max(0.4, Math.min(1, (w - 2 * EDGE) / (b.r - b.l), (t2 - LOW - 90) / (b.b - b.t)));
  cam.x = Math.round(w / 2 - ((b.l + b.r) / 2) * cam.z);
  cam.y = Math.round((t2 - LOW + 50) / 2 - ((b.t + b.b) / 2) * cam.z);
  cam.set = true;
  look(glide);
}
/** Scrolling reaches as far as the tree does. */
function scroll(dx, dy) {
  const b = bounds(); if (!b) return;
  const { x, y, z } = cam;
  const far = (d, start, end, size) => (d < 0 ? Math.max(d, Math.min(0, size - end)) : Math.min(d, Math.max(0, -start)));
  cam.x += far(dx, x + b.l * z - EDGE, x + b.r * z + EDGE, box.clientWidth);
  cam.y += far(dy, y + b.t * z - EDGE, y + b.b * z + LOW, box.clientHeight);
  look();
}
export const scrollSkills = (by) => scroll(0, -by);
export function skillsAtEnd() { const b = bounds(); return !b || cam.y + b.b * cam.z + LOW <= box.clientHeight + 24; }
/** Nothing is left to scroll to on the left, so a swipe that way may turn the page. */
export function skillsAtLeft() { const b = bounds(); return !drag && (!b || cam.x + b.l * cam.z - EDGE >= -24); }
function zoom(to, px = box.clientWidth / 2, py = box.clientHeight / 2, glide = false) {
  const z = Math.max(0.3, Math.min(1.8, to)); const k = z / cam.z;
  Object.assign(cam, { x: px - (px - cam.x) * k, y: py - (py - cam.y) * k, z });
  look(glide);
}
function reveal(id) {
  const s = t.get(id); const { w, h: tall } = sizeOf(s); const { x, y, z } = cam;
  const by = (from, to, low, high) => (from < low ? low - from : to > high ? Math.max(high - to, low - from) : 0);
  cam.x += by(x + (s.x - w / 2) * z, x + (s.x + w / 2) * z, 24, box.clientWidth - 24);
  cam.y += by(y + (s.y - tall / 2) * z, y + (s.y + tall / 2) * z, 70, box.clientHeight - LOW - 80); // clear of the panel
  look(true);
}

// ---- Drawing ----------------------------------------------------------------------
/** From the lower edge of a skill to the upper edge of what it takes, or along a list to its side. */
function route(a, b) {
  const [p, q] = [sizeOf(a), sizeOf(b)];
  const low = a.y + p.h / 2; const left = a.x - p.w / 2; const side = b.x - q.w / 2;
  if (Math.abs(a.x - b.x) > 3 && side - left >= 24 && side - left <= 80 && b.y - 12 > low) { const x = left + 16; return `M${x} ${low}V${b.y - 9}Q${x} ${b.y} ${x + 9} ${b.y}H${side}`; }
  return curve(a.x, low, b.x, b.y - q.h / 2);
}
const curve = (x1, y1, x2, y2) => { const k = Math.max(32, Math.abs(y2 - y1) * 0.55); return `M${x1} ${y1}C${x1} ${y1 + k} ${x2} ${y2 - k} ${x2} ${y2}`; };

function boxFor(id) {
  if (!boxes.has(id)) {
    const mark = h('i', { class: 'mark' }); const name = h('b'); const more = h('small'); const bar = h('u');
    const el = h('div', { class: 'skill', role: 'button', tabindex: '0', 'data-id': id }, mark, h('span', {}, name, more), bar,
      h('button', { class: 'plug', tabindex: '-1', 'aria-label': 'Add a skill below', title: 'Click to add a skill below. Drag to another skill to connect them.' }, icon('plus', 12)));
    boxes.set(id, { el, mark, name, more, bar, face: '' });
    world.append(el);
  }
  return boxes.get(id);
}
function drawBox(s) {
  const it = boxFor(s.id); const { w, h: tall } = sizeOf(s);
  const on = sel?.id === s.id;
  it.el.className = `skill ${s.standing}${s.isGoal ? ' goal' : ''}${on ? ' on' : ''}${editing?.id === s.id ? ' editing' : ''}${drag?.aim === s.id ? ' aim' : ''}`;
  it.el.style.transform = `translate(${s.x - w / 2}px, ${s.y - tall / 2}px)`;
  it.el.style.height = `${tall}px`;
  it.name.textContent = typed.get(s.id) ?? s.name; it.el.title = s.lines >= FULL ? s.name : '';
  const { all, done } = s.isGoal ? progressOf(t, s.id) : { all: 0, done: 0 };
  it.more.textContent = !s.isGoal ? '' : s.state === 'done' ? 'Reached' : !all ? 'Add what it takes' : done === all ? 'Every skill is done' : `${done} of ${all} skills done`;
  it.bar.style.setProperty('--p', all ? done / all : 0);
  it.el.setAttribute('aria-label', `${s.name}, ${s.isGoal ? `big goal, ${it.more.textContent}` : WORDS[s.standing]}`);
  const face = `${s.standing}${s.isGoal}${drawings}`; // what the mark shows
  if (it.face !== face) {
    it.face = face;
    it.mark.replaceChildren(...(s.standing === 'done' ? [pieceImg('done', s.isGoal ? 25 : 20, lookOf({ id: s.id, status: 'done', start: s.at || s.created, focusSec: 3600, plannedSec: 3600 }))] : s.isGoal ? [icon('star', 23)] : []));
  }
}
function drawWire(a, b) {
  const id = `${a.id}>${b.id}`;
  if (!wires.has(id)) {
    const el = svg('g', { class: 'wire' }, svg('path', { class: 'hit' }), svg('path'));
    Object.assign(el.dataset, { from: a.id, to: b.id });
    wires.set(id, el); web.append(el);
  }
  const el = wires.get(id); const d = route(a, b);
  for (const p of el.children) p.setAttribute('d', d);
  el.setAttribute('class', `wire${b.state === 'done' ? ' done' : ''}${sel?.from === a.id && sel.to === b.id ? ' on' : ''}`);
  return id;
}
/** The small panel for the selected skill, at the lower edge where it covers nothing, or the button on the selected line. */
function drawTip() {
  const s = sel?.id && t.get(sel.id);
  const face = editing || drag?.moved || !sel ? '' : s ? [s.id, s.state, s.isGoal, s.over.length, asking].join() : `${sel.from}>${sel.to}`;
  if (tip.dataset.face === face) { putTip(); return; }
  tip.dataset.face = face;
  const held = tip.contains(document.activeElement);
  const small = (name, label, run) => roundButton(name, label, run, 'small');
  tip.classList.toggle('low', !!s);
  tip.replaceChildren(...(!face ? [] : !s ? [small('trash', 'Remove this line', removeSelected)]
    : asking ? [h('b', {}, SURE), h('button', { class: 'btn primary', onclick: () => finishGoal(s.id, true) }, 'Yes'), h('button', { class: 'btn', onclick: () => { asking = false; draw(); } }, 'No')]
      : [s.isGoal ? h('button', { class: 'btn', onclick: () => { if (s.state === 'done') finishGoal(s.id, false); else { asking = true; draw(); } } }, s.state === 'done' ? 'Not Done Yet' : 'Goal Reached') : segmented(STATE, s.state, (v) => setState(s.id, v), 'How far along'),
        small('pencil', 'Rename', () => edit(s.id)), !s.isGoal && !s.over.length && small('star', 'Make it a big goal, in your logbook too', () => makeGoal(s.id)),
        small('trash', s.isGoal ? 'Take off the tree' : 'Delete', removeSelected), h('small', {}, 'Tab adds a skill below, Return one beside it')].filter(Boolean)));
  tip.hidden = !face;
  putTip();
  if (asking) tip.lastChild.focus({ preventScroll: true }); else if (held) (s ? boxes.get(s.id).el : box).focus({ preventScroll: true }); // the button that was pressed is gone
}
function putTip() {
  const p = !tip.hidden && wires.get(`${sel?.from}>${sel?.to}`)?.lastChild;
  tip.style.left = tip.style.top = '';
  if (!p) return;
  const m = p.getPointAtLength(p.getTotalLength() / 2);
  tip.style.left = `${cam.x + m.x * cam.z + 7}px`;
  tip.style.top = `${cam.y + m.y * cam.z - tip.offsetHeight / 2}px`;
}
function drawAround() {
  const skills = [...t.values()].filter((s) => !s.isGoal);
  key.replaceChildren(...['ready', 'learning', 'done', 'later'].map((k) => [k, skills.filter((s) => s.standing === k).length]).filter(([, n]) => n)
    .map(([k, n]) => h('span', { class: k, title: k === 'later' ? 'Other skills come first' : '' }, k === 'done' ? pieceImg('done', 17, lookOf({ id: 'k', status: 'done', start: 0, focusSec: 3600, plannedSec: 3600 })) : h('i', { class: 'mark' }), `${n} ${WORDS[k]}`)));
  const none = !t.size;
  hint.textContent = none ? '' : sel ? '' : t.size < 6 ? 'Double-click to add a skill. Drag from a plus to connect two.' : '';
  const open = goals().filter((g) => !g.done && ![...t.values()].some((s) => s.goal === g.id));
  const now = open.map((g) => g.id + g.text).join();
  if (chips.dataset.now !== now) { chips.dataset.now = now; chips.replaceChildren(...(open.length ? [h('small', {}, 'Plan a big goal'), ...open.map((g) => h('button', { onclick: () => showGoal(g.id) }, icon('star', 13), h('span', {}, g.text)))] : [])); }
  empty.hidden = !none;
  if (none && !empty.contains(chips)) empty.querySelector('p').after(chips); else if (!none && chips.parentNode !== box) box.append(chips);
  tidyUp.style.display = none || inOrder(t) ? 'none' : ''; center.style.display = none ? 'none' : '';
}
export function draw() {
  read();
  if (moved && !editing && !drag) { save(); return; }
  if (sel && !(sel.id ? t.has(sel.id) : t.get(sel.from)?.needs.includes(sel.to))) { sel = null; asking = false; }
  for (const [id, it] of boxes) if (!t.has(id)) { it.el.remove(); boxes.delete(id); }
  for (const s of t.values()) drawBox(s);
  const used = new Set([...t.values()].flatMap((s) => s.needs.map((id) => drawWire(s, t.get(id)))));
  for (const [id, el] of wires) if (!used.has(id)) { el.remove(); wires.delete(id); }
  drawAround(); drawTip();
  if (!cam.set) fit();
}
function select(what) {
  sel = what; asking = false; draw();
  (what?.id ? boxes.get(what.id).el : box).focus({ preventScroll: true });
}

// ---- Pointer and keyboard ------------------------------------------------------------
const point = (e) => { const r = box.getBoundingClientRect(); return [(e.clientX - r.left - box.clientLeft - cam.x) / cam.z, (e.clientY - r.top - box.clientTop - cam.y) / cam.z]; };
function down(e) {
  if (e.button || e.target.closest('.skill-tip, .skill-zoom, .skill-goals, .skill-empty, textarea')) return;
  const on = e.target.closest('.skill')?.dataset.id; const wire = e.target.closest('.wire')?.dataset;
  endEdit();
  drag = { x: e.clientX, y: e.clientY, on: t.has(on) ? on : null, mark: !!e.target.closest('.skill > .mark'), wire, what: !t.has(on) ? 'view' : e.target.closest('.plug') ? 'plug' : 'skill', cam: { ...cam }, moved: false, aim: null };
  if (drag.what === 'skill') drag.from = [...branch(t, on)].map((id) => [id, t.get(id).x, t.get(id).y]);
  box.setPointerCapture(e.pointerId);
}
function move(e) {
  if (!drag) return;
  const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  if (!drag.moved) { drag.moved = true; box.classList.add('dragging'); drawTip(); }
  if (drag.what === 'view') { cam.x = drag.cam.x + dx; cam.y = drag.cam.y + dy; keepNear(); look(); return; }
  if (drag.what === 'skill') {
    const [, x, y] = drag.from[0]; const snap = (n) => Math.round(n / SNAP) * SNAP;
    const [mx, my] = [snap(x + dx / cam.z) - x, snap(y + dy / cam.z) - y];
    for (const [id, a, b] of drag.from) change(id, { x: a + mx, y: b + my });
    draw(); return;
  }
  const s = t.get(drag.on); const [x, y] = point(e);
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.skill')?.dataset.id;
  drag.aim = over && over !== drag.on ? over : null; drag.to = [x, y];
  const b = drag.aim && t.get(drag.aim);
  ghost.setAttribute('d', b ? route(s, b) : curve(s.x, s.y + sizeOf(s).h / 2, x, y));
  for (const [id, it] of boxes) it.el.classList.toggle('aim', id === drag.aim);
}
/** Dragging the view leaves some of the tree in sight. */
function keepNear() {
  const b = bounds(); if (!b) return;
  cam.x = Math.max(80 - b.r * cam.z, Math.min(box.clientWidth - 80 - b.l * cam.z, cam.x));
  cam.y = Math.max(80 - b.b * cam.z, Math.min(box.clientHeight - 80 - b.t * cam.z, cam.y));
}
function up(e) {
  if (!drag) return;
  const { what, on, mark, wire, moved, aim, to } = drag;
  drag = null; ghost.setAttribute('d', ''); box.classList.remove('dragging');
  if (e.type === 'pointercancel') { live.clear(); draw(); return; }
  if (moved) {
    if (what === 'skill') save(); else if (what === 'plug') { if (aim) { connect(on, aim); draw(); } else add({ over: on, at: [to[0], to[1] + 24] }); }
    return;
  }
  const spot = on || (wire ? `${wire.from}>${wire.to}` : 'view'); const twice = last.on === spot && e.timeStamp - last.at < 420;
  last = { on: twice ? null : spot, at: e.timeStamp };
  if (what === 'plug') add({ over: on });
  else if (mark && !t.get(on).isGoal) { select({ id: on }); setState(on, STATE[(STATE.findIndex(([k]) => k === t.get(on).state) + 1) % 3][0]); }
  else if (on) { if (twice) edit(on); else select({ id: on }); }
  else if (wire) select({ from: wire.from, to: wire.to });
  else if (twice) add({ at: point(e) }); else select(null);
}
const WAYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
/** The nearest skill in one direction. */
function next(id, [dx, dy]) {
  const s = t.get(id); let best = null; let least = Infinity;
  for (const o of t.values()) {
    const along = (o.x - s.x) * dx + (o.y - s.y) * dy; const off = Math.abs((o.x - s.x) * dy) + Math.abs((o.y - s.y) * dx);
    if (o.id !== id && along > 5 && off <= along * 3 + 40 && along + off * 1.5 < least) { least = along + off * 1.5; best = o.id; }
  }
  return best;
}
function keys(e) {
  if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
  const stop = () => { e.preventDefault(); e.stopPropagation(); };
  if (editing) {
    const { id } = editing;
    if (e.key === 'Escape') { stop(); endEdit(false); if (t.has(id)) select({ id }); } else if (e.key === 'Enter' || e.key === 'Tab') { stop(); endEdit(); if (!t.has(id)) return; if (e.key === 'Tab') add({ over: id }); else select({ id }); }
    return;
  }
  const own = e.target.closest?.('.skill')?.dataset.id;
  if (e.key === 'Escape' && sel) { stop(); if (asking) { asking = false; draw(); } else select(null); return; }
  if (own && sel?.id !== own && (e.key === 'Enter' || e.key === ' ')) { stop(); select({ id: own }); return; }
  if (!sel || !(own || e.target === box)) return;
  if (e.key === 'Backspace' || e.key === 'Delete') { stop(); removeSelected(); return; }
  if (!sel.id) return;
  if (e.key === 'Tab' && !e.shiftKey) { stop(); add({ over: sel.id }); } else if (e.key === 'Enter') { stop(); add({ over: t.get(sel.id).over[0] }); } else if (WAYS[e.key]) { stop(); const to = next(sel.id, WAYS[e.key]); if (to) { select({ id: to }); reveal(to); } }
}
function wheel(e) {
  e.preventDefault();
  if (e.ctrlKey) { const r = box.getBoundingClientRect(); zoom(cam.z * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01), e.clientX - r.left, e.clientY - r.top); return; }
  if (!drag && !document.getElementById('stage').classList.contains('gliding')) scroll(-e.deltaX, -e.deltaY);
}

function build() {
  ghost = svg('path', { class: 'ghost' });
  web = svg('svg', { class: 'wires', 'aria-hidden': 'true' }, ghost);
  world = h('div', { class: 'skill-world' }, web);
  tip = h('div', { class: 'skill-tip glass', hidden: true });
  key = h('div', { class: 'skill-key' }); hint = h('div', { class: 'skill-hint' }); chips = h('div', { class: 'skill-goals' });
  zoomText = h('button', { title: 'Show everything', onclick: () => fit(true) });
  empty = h('div', { class: 'skill-empty' }, h('h2', {}, 'Plan how to get there'), h('p', {}, 'Put a big goal at the top and add the skills it takes below it. Then you can see what to learn next.'),
    h('div', {}, h('button', { class: 'btn primary', onclick: () => add({ star: true }) }, 'New Big Goal'), h('button', { class: 'btn', onclick: () => add() }, 'New Skill')));
  box = h('section', { class: 'skills', tabindex: '-1', 'aria-label': 'Skill tree', onpointerdown: down, onpointermove: move, onpointerup: up, onpointercancel: up, onkeydown: keys }, world, key, hint, chips,
    h('div', { class: 'skill-zoom' }, h('button', { 'aria-label': 'Smaller', title: 'Smaller', onclick: () => zoom(cam.z / 1.25, undefined, undefined, true) }, icon('minus', 13)), zoomText, h('button', { 'aria-label': 'Larger', title: 'Larger', onclick: () => zoom(cam.z * 1.25, undefined, undefined, true) }, icon('plus', 13))), empty, tip);
  box.addEventListener('wheel', wheel, { passive: false });
  tidyUp = h('button', { class: 'filter', title: 'Line everything up again', onclick: tidyNow }, 'Tidy Up');
  center = h('button', { class: 'filter', 'aria-label': 'Center', title: 'Bring all skills back into view', onclick: () => fit(true) }, icon('center', 14), h('span', {}, 'Center'));
  tools = h('div', { class: 'end' }, tidyUp, center, h('button', { class: 'filter', 'aria-label': 'Add a skill', onclick: () => add() }, icon('plus', 13), h('span', {}, 'Add Skill')));
  let was = 0;
  new ResizeObserver(([{ contentRect: { width } }]) => { if (cam.set && was && width) { cam.x += (width - was) / 2; look(); } else if (!cam.set && width) draw(); was = width; }).observe(box);
}
/** The same elements each time, so that typing and dragging go on through an update. */
export function skillsPage() { if (!box) build(); return { box, tools }; }
