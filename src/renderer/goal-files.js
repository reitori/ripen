// The files that weekly goals came with, each under its own label: bring one in,
// rename it, export it, put another in its place or delete it. Opened with the
// folder in the task popup. What such a file looks like is in shared/goal-files.js.
import { actions, cmd, confirmSheet, h, icon, sheet, toast } from './ui.js';
import { app, elapsedMs } from './state.js';
import { isWeekly, timeSpent } from '../shared/tasks.js';
import { fmtDur, shortDate } from '../shared/stats.js';
import { dayTime } from '../shared/ratings.js';

let me = null; // the open sheet
export const files = () => app.s.tasks.filter((t) => t.file).sort((a, b) => a.created - b.created);
const many = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const date = (day, other) => { const t = dayTime(day); return `${shortDate(t)}${day.slice(0, 4) === other?.slice(0, 4) ? '' : `, ${day.slice(0, 4)}`}`; };
const weeksOf = (from, to) => (from === to ? `week of ${date(to)}` : `weeks of ${date(from, to)} to ${date(to)}`);
const undo = (step) => () => cmd('undoStep', step);

/** Show what changed, unless someone is typing a label. */
export function refreshFiles() { if (me && !document.activeElement?.matches('.goal-files input')) me.redraw(); }

function about(goals, sumOf) {
  if (!goals.length) return 'No goals left on the list';
  const days = goals.map((t) => t.week).sort(); const done = goals.filter((t) => t.done).length;
  const sec = goals.reduce((n, t) => n + sumOf(t), 0);
  return [many(goals.length, 'goal'), weeksOf(days[0], days.at(-1)), done && `${done} done`, sec >= 60 && fmtDur(sec, ' ')].filter(Boolean).join(' · ');
}

/** Choose a file and take it `into` one that is there, or as a new one. */
async function bringIn(into) {
  const got = await cmd('openGoals', into?.id);
  if (!got) return;
  const left = got.skipped ? ` ${many(got.skipped, 'line')} without a goal or a week ${got.skipped === 1 ? 'is' : 'are'} left out.` : '';
  if (into) { askReplace(into, got, left); return; }
  const span = `${many(got.goals, 'goal')}, for the ${weeksOf(got.from, got.to)}.${left}`;
  const take = async (how) => { const step = await cmd('takeGoals', how); toast(how.into ? `“${got.name}” replaced` : `${many(got.goals, 'goal')} added`, '', undo(step)); };
  const named = (text) => files().find((f) => f.text.toLowerCase() === text.toLowerCase());
  let clash = null;
  sheet('Import Goals', (it) => {
    if (clash) {
      let n = 2; while (named(`${got.name} ${n}`)) n += 1;
      return [h('p', { class: 'prose' }, `You already have a file called “${clash.text}”. Do you want this one to take its place? Goals that are in both keep their time.`),
        h('footer', {}, h('button', { class: 'btn push', onclick: () => it.close() }, 'Cancel'), h('button', { class: 'btn', onclick: () => { it.close(); take({ name: `${got.name} ${n}` }); } }, 'Keep Both'),
          h('button', { class: 'btn danger', onclick: () => { it.close(); take({ into: clash.id }); } }, 'Replace'))];
    }
    const go = () => { got.name = name.value.trim() || got.name; clash = named(got.name); if (clash) it.redraw(); else { it.close(); take({ name: got.name }); } };
    const name = h('input', { type: 'text', maxlength: 60, value: got.name, autofocus: true, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } } }); // or it would press the button that gets the keyboard next
    return [h('p', { class: 'prose' }, span), h('label', { class: 'field' }, h('span', {}, 'Label'), name), h('p', { class: 'empty' }, 'Such as “2027 goals” or “Semester weekly goals”. You can change it later.'),
      h('footer', {}, h('button', { class: 'btn', onclick: () => it.close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: go }, 'Import'))];
  }, { width: 400 });
}
function askReplace(file, got, left) {
  const changes = [`${many(got.goals, 'goal')} from “${got.name}” take the place of the goals in this file.${left}`,
    got.stay && `${got.stay} ${got.stay === 1 ? 'is' : 'are'} in both and ${got.stay === 1 ? 'keeps its' : 'keep their'} time.`,
    got.gone && `${got.gone} ${got.gone === 1 ? 'goes' : 'go'} away, except in your logbook.`].filter(Boolean).join(' ');
  confirmSheet(`Replace “${file.text}”?`, changes, 'Replace', async () => { const step = await cmd('takeGoals', { into: file.id }); toast(`“${file.text}” replaced`, '', undo(step)); });
}
const saved = async (path) => { if (await path) toast('Saved'); };

function row(file, goals, sumOf) {
  const forget = async () => { const step = await cmd('deleteGoals', file.id); toast(`“${file.text}” deleted`, '', undo(step)); };
  const dots = h('button', { class: 'round small', 'aria-label': `More for ${file.text}`, title: 'More', 'aria-haspopup': 'menu', onclick: () => actions(dots, [
    ['share', 'Export', () => saved(cmd('exportGoals', file.id))], file.id && ['swap', 'Replace…', () => bringIn(file)], ['trash', 'Delete', forget]]) }, icon('more'));
  const rename = () => { const now = name.value.trim(); if (now && now !== file.text) cmd('saveTask', { id: file.id, text: now }); else name.value = file.text; };
  const name = file.id ? h('input', { type: 'text', maxlength: 60, value: file.text, 'aria-label': 'Label', title: 'Click to rename', onblur: rename, onkeydown: (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') name.blur();
    if (e.key === 'Escape') { e.stopPropagation(); name.value = file.text; name.blur(); }
  } }) : h('b', {}, file.text);
  return h('div', { class: 'row' }, h('span', { class: 'grow' }, name, h('small', {}, about(goals, sumOf))), dots);
}

export function goalFiles() {
  me = sheet('Goal Files', () => {
    const sumOf = timeSpent(app.s.sessions, app.s.engine, elapsedMs() / 1000);
    const of = new Map([...files().map((f) => [f.id, []]), [null, []]]);
    for (const t of app.s.tasks) if (isWeekly(t) && !t.away) of.get(of.has(t.from) ? t.from : null).push(t);
    const own = of.get(null);
    const rows = [...files().map((f) => row(f, of.get(f.id), sumOf)), own.length > 0 && row({ id: null, text: 'Written in Ripen' }, own, sumOf)].filter(Boolean);
    return [h('p', { class: 'prose' }, 'Bring in weekly goals for a whole semester or year. Save the template, let an AI assistant or a friend fill it in, and import it here.'),
      rows.length > 0 && h('div', { class: 'group' }, rows),
      h('footer', {}, h('button', { class: 'btn push', onclick: () => saved(cmd('saveTemplate')) }, 'Save Template'), h('button', { class: 'btn primary', onclick: () => bringIn() }, 'Import File…'))];
  }, { width: 470, className: 'goal-files', onClose: () => { me = null; } });
}
