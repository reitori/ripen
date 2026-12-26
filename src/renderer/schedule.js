// The person's own timetable for themes: any number of times, each with a theme.
import { cmd, h, icon, menu, roundButton, sheet, toggle } from './ui.js';
import { app } from './state.js';
import { preview } from './theme-picker.js';
import { fmtTime } from '../shared/stats.js';
import { slotAt } from '../shared/rotation.js';

const START = [['zen', 7], ['regular', 12], ['field-guide', 17], ['agate', 21]]; // what the list holds the first time
const clock = (at) => `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
export const said = (t) => fmtTime(t, app.s.settings.hour24);

/** For the row in Settings. */
export function rotationLabel() {
  const { rotate, rotation } = app.s.settings;
  return rotate && rotation.length ? `${rotation.length} a day` : 'off';
}

export async function scheduleSheet() {
  const { themes } = await cmd('themes');
  const named = (id) => themes.find((t) => t.id === id);
  let list = app.s.settings.rotation.map((e) => ({ ...e }));
  let waiting;
  const save = async () => { clearTimeout(waiting); waiting = null; await cmd('settings', { rotation: list }); };
  sheet('Theme Schedule', (me) => {
    const on = app.s.settings.rotate;
    const now = on ? slotAt(list, Date.now()) : null;
    const keep = async () => { list.sort((a, b) => a.at - b.at); await save(); me.redraw(); };
    const row = (e) => {
      const time = h('input', { type: 'time', value: clock(e.at), 'aria-label': 'Time', required: true,
        // Typing changes the hour before the minutes, so give it a moment.
        onchange: () => { if (!time.value) return; const [hh, mm] = time.value.split(':').map(Number); e.at = hh * 60 + mm; clearTimeout(waiting); waiting = setTimeout(save, 1200); },
        onblur: () => { if (waiting) keep(); time.value = clock(e.at); }, onkeydown: (x) => { if (x.key === 'Enter') time.blur(); } });
      const t = named(e.theme);
      const pick = h('button', { class: 'pick', 'aria-label': `Theme from ${clock(e.at)}: ${t?.name || 'missing'}`, onclick: () => menu(pick, () => themes.map((x) => ({ id: x.id, label: x.name })), { selected: (id) => id === e.theme, pick: (id) => { e.theme = id; keep(); } }) },
        t ? preview(t) : h('span', { class: 'theme-shot' }), h('b', {}, t?.name || 'This theme is gone'), icon('right', 13));
      return h('div', { class: `slot${now?.since === slotAt([e], Date.now()).since && now.theme === e.theme ? ' now' : ''}` }, time, pick,
        roundButton('close', 'Remove', () => { list = list.filter((x) => x !== e); keep(); }, 'small'));
    };
    const add = () => {
      const last = list.at(-1);
      const unused = themes.find((t) => !list.some((e) => e.theme === t.id)) || themes.find((t) => t.id !== last?.theme) || themes[0];
      list.push({ at: last ? Math.min(1439, last.at + 120) : 480, theme: unused.id });
      keep();
    };
    const held = now && now.theme !== app.s.settings.theme;
    return [
      h('div', { class: 'group' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, h('b', {}, 'Change Themes by Time'), h('small', {}, 'Ripen changes at the times you choose, every day.')),
        toggle(on, 'Change Themes by Time', async (v) => {
          if (v && !list.length) list = START.filter(([id]) => named(id)).map(([theme, hour]) => ({ at: hour * 60, theme }));
          await cmd('settings', { rotate: v, rotation: list }); me.redraw();
        }))),
      on && [h('div', { class: 'slots' }, list.map(row)), !list.length && h('p', { class: 'empty' }, 'Add a time to begin.'),
        h('button', { class: 'btn quiet add', onclick: add }, icon('plus', 14), 'Add a Time'),
        h('p', { class: 'empty' }, held ? `${app.s.engine.phase === 'idle' || app.s.engine.phase === 'break' ? 'You picked another theme yourself. It stays' : 'The change waits for your session. The one after it comes'} ${app.s.engine.phase === 'idle' || app.s.engine.phase === 'break' ? 'until' : 'at'} ${said(now.until)}.`
          : 'A change waits until your session is over. A theme you pick yourself stays until the next time on the list.')],
      h('footer', {}, h('button', { class: 'btn primary', onclick: () => me.close() }, 'Done')),
    ];
  }, { width: 460, onClose: () => { if (waiting) { list.sort((a, b) => a.at - b.at); save(); } } });
}
