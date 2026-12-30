// Marking a kind of piece, in a theme with `marks` in its theme.json. There is a bookmark in the session panel and one
// on each of the two framed plates (see plates.js). Both lead to a list of everything that is marked.
// A theme changes only the style, with this one exception, made on purpose for Field Guide.
import { section } from './about.js';
import { app } from './state.js';
import { theme } from './theme.js';
import { cmd, h, icon, sheet } from './ui.js';
import { entryFor } from '../shared/facts.js';
import { markedIn } from '../shared/marks.js';

export const marked = () => (theme.t.marks ? markedIn(app.s.marks, theme.t.id) : []);
/** Everything that can be marked: the theme's kinds, and the rare finds that have a picture of their own. */
function kindOf(name) {
  const { pieces, facts } = theme.t;
  const i = (pieces.names || []).findIndex((n) => n[0] === name);
  if (i >= 0) return { name, second: pieces.names[i][1], image: pieces.done.images[i], about: entryFor(facts, 0, name) };
  const rare = pieces.rare.find((r) => r.images && r.name === name);
  return rare ? { name, second: rare.second, image: rare.images[0], about: rare.fact } : null;
}
export const flip = (name) => cmd('mark', { theme: theme.t.id, name, on: !marked().includes(name) });
export const markLabel = (name) => (marked().includes(name) ? `Take the mark off ${name}` : `Mark ${name}`);

/** The bookmark for the session panel, with the way to the list. */
export function markRow(name) {
  if (!theme.t.marks || !kindOf(name)) return null;
  const on = marked().includes(name); const n = marked().length;
  return h('div', { class: 'mark-row' },
    h('button', { class: `mark${on ? ' on' : ''}`, 'aria-pressed': String(on), title: markLabel(name), onclick: () => flip(name) }, icon('bookmark', 14), on ? 'Marked' : 'Mark'),
    n > 0 && h('button', { class: 'btn quiet', onclick: showMarked }, `Show All (${n})`));
}

// ---- The list ------------------------------------------------------------
let list = null; // { me, names, unfolded }
/** Show what changed. A name whose mark is taken off stays until the list is closed, so that a slip can be put right. */
export function refreshMarked() {
  if (!list) return;
  if (!theme.t.marks) { list.me.close(); return; }
  list.names = [...marked().filter((n) => !list.names.includes(n)), ...list.names];
  list.me.redraw();
}
function row(name) {
  const kind = kindOf(name);
  if (!kind) return null; // from a newer version on another Mac
  const on = marked().includes(name); const open = list.unfolded === name && !!kind.about;
  const says = kind.about?.rows.find(([k]) => k === theme.t.marks.row);
  return h('li', { class: open ? 'open' : '' },
    h('button', { class: 'kind', 'aria-expanded': String(open), onclick: () => { list.unfolded = open ? null : name; list.me.redraw(); } },
      h('img', { src: kind.image, alt: '', draggable: false }),
      h('span', {}, h('b', {}, name), h('i', {}, kind.second), says && h('small', {}, h('em', {}, says[0]), says[1]))),
    h('button', { class: `mark${on ? ' on' : ''}`, 'aria-pressed': String(on), 'aria-label': markLabel(name), title: markLabel(name), onclick: () => flip(name) }, icon('bookmark', 15)),
    open && section({ ...kind.about, rows: kind.about.rows.filter((r) => r !== says) }, {}));
}
export function showMarked() {
  if (list || !theme.t.marks) return;
  list = { me: null, names: marked(), unfolded: null };
  list.me = sheet(theme.t.marks.title, () => {
    const rows = list.names.map(row).filter(Boolean);
    return rows.length ? [h('ul', { class: 'marked' }, rows), theme.t.facts?.note && h('small', { class: 'always' }, theme.t.facts.note)]
      : h('p', { class: 'prose' }, 'Nothing is marked yet. Click the bookmark on one of the framed plates, or the one in the panel of a session.');
  }, { width: 520, onClose: () => { list = null; } });
}
