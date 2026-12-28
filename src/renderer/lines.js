// Lines that can be ticked off, changed and deleted: the tasks on the home
// screen and the goals in the logbook. Both are records in `app.s.tasks`.
import { actions, cmd, h, icon, toast } from './ui.js';

/** `kind` is what one of them is called, or a function that says so. `beside` fills a place at the end of each line. With `sure`, a question that has to be answered with Yes before a line is ticked off. `finished` hears about each one that is, and where its circle was. With `more`, a function that gives a task's actions (see `actions` in ui.js), three dots stand where the cross to delete it would be. */
export function lines(kind, { sure = null, finished = null, beside = null, more = null } = {}) {
  const what = () => (typeof kind === 'function' ? kind() : kind);
  const rows = new Map(); // kept while the list is up, so a click or a half-typed change survives an update

  async function remove(ids) {
    const n = await cmd('deleteTasks', ids);
    if (n) toast(n === 1 ? `${what()} deleted` : `${n} ${what().toLowerCase()}s deleted`, '', () => cmd('restoreTasks', ids));
  }
  function make(id) {
    const row = { task: null };
    const save = () => {
      const now = text.value.trim();
      if (now && now !== row.task.text) cmd('saveTask', { id, text: now });
      if (!now) { text.value = row.task.text; remove([id]); } // for Undo
    };
    const text = h('textarea', { rows: 1, maxlength: 500, 'aria-label': what(), onblur: save, onkeydown: (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); text.blur(); }
      if (e.key === 'Escape') { e.stopPropagation(); text.value = row.task.text; text.blur(); }
    } });
    const flip = async () => {
      const { task } = row; const at = tick.getBoundingClientRect(); // it moves once it is done
      await cmd('saveTask', { id, done: !task.done });
      if (!task.done) finished?.(task, at);
    };
    /** Write the question over the line. It goes away when the person turns to something else. */
    const ask = () => {
      let open = true;
      const shut = () => { if (open) { open = false; over.remove(); } };
      const no = h('button', { onclick: () => { shut(); tick.focus(); } }, 'No');
      const over = h('div', { class: 'sure', role: 'alertdialog', 'aria-label': sure, onfocusout: (e) => { if (!over.contains(e.relatedTarget)) shut(); }, onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); no.click(); } } },
        h('b', {}, sure), h('button', { onclick: () => { shut(); flip(); } }, 'Yes'), no);
      row.box.append(over);
      no.focus({ preventScroll: true });
    };
    const tick = h('button', { class: 'tick-off', role: 'checkbox', onclick: () => (sure && !row.task.done ? ask() : flip()) }, h('i', {}, icon('check', 11)));
    const extra = beside && h('span', { class: 'beside-line' });
    const edit = () => { text.focus(); text.setSelectionRange(text.value.length, text.value.length); };
    const dots = more && h('button', { class: 'more', 'aria-label': 'More', title: 'More', 'aria-haspopup': 'menu', onclick: () => actions(dots, [...more(row.task), ['pencil', 'Edit', edit], ['trash', 'Delete', () => remove([id])]]) }, icon('more', 16));
    const box = h('div', { class: 'task' }, tick, text, extra, dots || h('button', { class: 'away', 'aria-label': 'Delete', title: 'Delete', onclick: () => remove([id]) }, icon('close', 13)));
    return Object.assign(row, { text, tick, box, extra });
  }
  function rowFor(task) {
    if (!rows.has(task.id)) rows.set(task.id, make(task.id));
    const row = rows.get(task.id);
    row.task = task;
    row.box.classList.toggle('done', !!task.done);
    row.tick.setAttribute('aria-checked', String(!!task.done));
    row.tick.setAttribute('aria-label', task.done ? 'Done' : 'Mark as done');
    if (document.activeElement !== row.text && row.text.value !== task.text) row.text.value = task.text;
    beside?.(task, row.extra);
    return row.box;
  }
  return {
    remove,
    clear: () => rows.clear(),
    boxOf: (id) => rows.get(id)?.box,
    /** Fill the place at the end of one line again. */
    touch(id) { const row = rows.get(id); if (row) beside(row.task, row.extra); },
    /** Bring a list up to date, with tasks and other elements in the order given. What is already in the right place is not touched. */
    fill(list, items) {
      const at = document.activeElement;
      const want = items.map((x) => (x instanceof Element ? x : rowFor(x)));
      for (const [id, row] of rows) if (!want.includes(row.box)) rows.delete(id);
      for (const x of [...list.children]) if (!want.includes(x)) x.remove();
      want.forEach((x, i) => { if (list.children[i] !== x) list.insertBefore(x, list.children[i] || null); });
      if (list.contains(at)) at.focus({ preventScroll: true }); // moving a row takes the keyboard away from it
    },
  };
}
