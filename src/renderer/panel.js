// The panel that slides in when a piece is double-clicked: everything about
// one session, and below it whatever the theme has to say about the piece.
import { cmd, h, slideIn } from './ui.js';
import { app, tagOf } from './state.js';
import { deleteSession, recordSheet } from './record.js';
import { lookOf, nameOf, pieceImg, rareLabel } from './pieces.js';
import { many, theme } from './theme.js';
import { fmtDur, fmtSpan, longDate, shareDone } from '../shared/stats.js';
import { entry, entryFor } from '../shared/facts.js';
import { subject } from '../shared/tasks.js';

let open = null; // { id, me, note, saved }

export function savePanel() {
  if (!open || open.note === open.saved) return;
  open.saved = open.note;
  cmd('note', { id: open.id, note: open.note });
}
/** Show what changed, unless someone is typing a note. */
export function refreshPanel() {
  if (!open) return;
  if (!app.s.sessions.some((s) => s.id === open.id)) { open.saved = open.note; open.me.close(); return; }
  if (!open.me.box.querySelector('textarea:focus')) open.me.redraw();
}

const facts = (look, name) => section(entryFor(theme.t.facts, look.seed, name), theme.t.facts || {});
const rareFacts = ({ rare }) => rare && section(rare.fact || entry({ text: `One of your ${many()} that turn up only now and then. Focusing every day brings them more often.` }), { title: rare.name });
function section(e, all) {
  if (!e) return null;
  return h('section', { class: 'facts' }, all.title && h('h3', {}, all.title),
    e.badge && h('span', { class: `badge ${e.badge[1]}` }, e.badge[0]),
    e.quote && h('blockquote', {}, e.quote), e.by && h('cite', {}, e.by), e.title && h('h4', {}, e.title),
    e.rows.length > 0 && h('dl', {}, e.rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    e.text.map((p) => h('p', {}, p)), e.source && h('small', {}, e.source), all.note && h('small', { class: 'always' }, all.note));
}

function contents() {
  const s = app.s.sessions.find((x) => x.id === open.id);
  if (open.note === open.saved) open.note = open.saved = s.note || '';
  const look = lookOf(s);
  const [name, second] = nameOf(look) || [];
  const done = s.status === 'done';
  const share = shareDone(s);
  const tag = tagOf(s.tagId);
  const watch = s.mode === 'stopwatch';
  const task = subject(s.taskId, app.s);
  const over = !watch && done ? s.focusSec - s.plannedSec : 0;
  const paused = (s.end - s.start) / 1000 - s.focusSec;
  const state = done ? 'Completed' : 'Given up';
  const row = (label, ...value) => [h('dt', {}, label), h('dd', {}, value)];
  return [
    h('div', { class: 'who' }, pieceImg(s.status, 150, look), h('h2', {}, name || state), second && h('p', {}, second), look.rare && h('span', { class: 'rare' }, rareLabel(look))),
    h('div', { class: 'share' }, h('div', { class: 'line' }, h('b', {}, share === null ? fmtDur(s.focusSec, ' ') : `${share}%`),
      h('span', {}, share === null ? (watch ? 'on the stopwatch' : 'added by hand') : name ? state : 'of the planned time'),
      share !== null && h('em', {}, over >= 60 ? `${fmtDur(s.plannedSec, ' ')} + ${fmtDur(over, ' ')} extra` : `${fmtDur(s.focusSec, ' ')} of ${fmtDur(s.plannedSec, ' ')}`)),
      share !== null && h('div', { class: 'track', role: 'img', 'aria-label': `${share}% of the planned time` }, h('i', { class: done ? 'full' : '', style: { width: `${share}%` } }))),
    h('dl', {}, row('Date', longDate(s.start)), row('Time', fmtSpan(s.start, s.end, app.s.settings.hour24)),
      row('Tag', h('i', { class: 'swatch', style: { background: tag.color } }), tag.name),
      task && row(task.name ? 'Habit' : 'Task', task.text), paused >= 60 && row('Paused', fmtDur(paused, ' '))),
    h('label', { class: 'field' }, h('span', {}, 'Note'), h('textarea', { rows: 2, maxlength: 4000, placeholder: 'What did you work on?', value: open.note, oninput: (e) => { open.note = e.target.value; }, onchange: savePanel })),
    h('footer', {}, h('button', { class: 'btn quiet', onclick: () => { const now = { ...s, note: open.note }; open.me.close(); recordSheet(now); } }, 'Edit Session'),
      h('button', { class: 'btn quiet bad', onclick: () => { open.me.close(); deleteSession(s.id); } }, 'Delete')),
    rareFacts(look), facts(look, name),
  ];
}

/** `x` is where the piece was, so the panel can come in from the other side and leave it in view. */
export function sessionPanel(id, x = 0) {
  if (!app.s.sessions.some((s) => s.id === id)) return;
  if (open) { if (open.id === id) return; open.me.close(); }
  const mine = { id, note: '', saved: '' };
  open = mine;
  mine.me = {};
  slideIn('Session', contents, { side: x > innerWidth / 2 ? 'left' : 'right', me: mine.me, onClose: () => { savePanel(); open = null; } });
}
