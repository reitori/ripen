// The form for adding or changing one focus record.
import { cmd, h, segmented, sheet, toast } from './ui.js';
import { activeTags, app, tagOf } from './state.js';
import { One } from './theme.js';

const pad = (n) => String(n).padStart(2, '0');
const local = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export async function deleteSession(id) {
  if (await cmd('deleteSession', id)) toast('Session deleted', '', () => cmd('restoreSession', id));
}

export function recordSheet(record) {
  const isNew = !record.id;
  const s = { tagId: app.s.settings.lastTagId, status: 'done', note: '', focusSec: 1500, ...record };
  const first = { at: local(s.start), min: Math.round(s.focusSec / 60) };
  const f = { ...first };
  let error = '';
  const options = activeTags();
  if (!options.some((t) => t.id === s.tagId)) options.unshift(tagOf(s.tagId));
  sheet(isNew ? 'Add Focus Record' : 'Edit Focus Record', (me) => {
    const tag = h('select', { onchange: () => { s.tagId = tag.value; } }, options.map((t) => h('option', { value: t.id ?? '' }, t.name)));
    tag.value = s.tagId ?? '';
    const at = h('input', { type: 'datetime-local', value: f.at, oninput: () => { f.at = at.value; } });
    const min = h('input', { type: 'number', min: 1, max: 1440, value: f.min, oninput: () => { f.min = +min.value; } });
    const note = h('textarea', { rows: 5, maxlength: 4000, placeholder: 'What did you work on?', value: s.note, oninput: () => { s.note = note.value; } });
    const save = async () => {
      // Leave the exact times alone when only the tag or note changed.
      const same = !isNew && f.at === first.at && f.min === first.min;
      const start = f.at === first.at ? s.start : new Date(f.at).getTime();
      const paused = isNew ? 0 : Math.max(0, s.end - s.start - s.focusSec * 1000);
      const r = await window.ripen.cmd('saveSession', { ...s, tagId: s.tagId || null, start, focusSec: same ? s.focusSec : f.min * 60, end: same ? s.end : start + f.min * 60000 + (f.min === first.min ? paused : 0) });
      if (r.error) { error = r.error; me.redraw(); return; }
      me.close();
    };
    return [h('label', { class: 'field' }, h('span', {}, 'Tag'), tag),
      h('div', { class: 'two' }, h('label', { class: 'field' }, h('span', {}, 'Start'), at), h('label', { class: 'field' }, h('span', {}, 'Focus time, in minutes'), min)),
      h('div', { class: 'field' }, h('span', {}, One()), h('div', { style: { display: 'flex' } }, segmented([['done', 'Completed'], ['abandoned', 'Given Up']], s.status, (v) => { s.status = v; me.redraw(); }, 'Result'))),
      h('label', { class: 'field' }, h('span', {}, 'Note'), note), error && h('p', { class: 'error', role: 'alert' }, error),
      h('footer', {}, !isNew && h('button', { class: 'btn quiet push', onclick: () => { me.close(); deleteSession(s.id); } }, 'Delete'),
        h('button', { class: 'btn', onclick: () => me.close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: save }, 'Save'))];
  }, { width: 460 });
}
