import { cmd, h, icon, roundButton, segmented } from './ui.js';
import { app, tagOf } from './state.js';
import { backdrop } from './theme.js';
import { recordSheet } from './record.js';
import { addDays, dayName, dayStart, fmtDur, fmtHour, fmtTime, lanes, monthName, shortDate, weekNumber, weekStartOf } from '../shared/stats.js';

const HOUR = 90; // points, as in the reference
const SPAN = { day: 1, two: 2, week: 7 };
let first = null; // the first day on screen
let scroll = null;

function firstFor(view, t) {
  if (view === 'week') return weekStartOf(t, app.s.settings.weekStart);
  return addDays(dayStart(t), view === 'two' ? -1 : 0);
}
export function openCalendar() { first = null; scroll = null; }

export function drawCalendar(go) {
  const root = document.getElementById('calendar');
  const st = app.s.settings;
  const view = SPAN[st.calendarView] ? st.calendarView : 'week';
  const today = dayStart(Date.now());
  first ??= firstFor(view, today);
  const n = SPAN[view];
  const days = Array.from({ length: n }, (_, i) => addDays(first, i));
  const end = addDays(first, n);
  const move = (by) => { first = addDays(first, by); drawCalendar(go); };
  const setView = (v) => {
    const shows = today >= first && today < end ? today : first;
    first = firstFor(v, shows);
    if (v === 'two' && shows !== today) first = shows;
    cmd('settings', { calendarView: v });
  };
  const label = view === 'day' ? `${dayName(first)}, ${shortDate(first)}`
    : `${view === 'week' && first === weekStartOf(first, st.weekStart) ? `W${weekNumber(first, st.weekStart)}, ` : ''}${shortDate(first)} - ${shortDate(days.at(-1))}`;
  const month = days[Math.floor(n / 2)];
  const cols = `35px repeat(${n}, minmax(0, 1fr)) 26px`;

  const grid = h('div', { class: 'grid' });
  for (let x = 0; x <= 24; x += 0.5) {
    if (Number.isInteger(x) && x) grid.append(h('span', { class: 'hour', style: { top: `${x * HOUR}px` } }, fmtHour(x, st.hour24)));
    grid.append(h('i', { class: 'rule', style: { top: `${x * HOUR}px` } }));
  }
  let earliest = 24;
  const top = (t, day) => { const d = new Date(t); return t <= day ? 0 : (d.getHours() + d.getMinutes() / 60) * HOUR; };
  const columns = days.map((day, i) => {
    const next = addDays(day, 1);
    const blocks = lanes(app.s.sessions.filter((s) => s.start < next && s.end > day).map((s) => {
      const a = top(s.start, day);
      const b = s.end >= next ? 24 * HOUR : top(s.end, day);
      return { s, top: a, bottom: Math.max(a + 15, b) };
    }));
    if (blocks.length) earliest = Math.min(earliest, blocks[0].top / HOUR);
    const col = h('div', { class: 'col', style: { 'grid-column': String(i + 2) }, title: '', onclick: (e) => {
      if (e.target !== col) return;
      const y = e.clientY - col.getBoundingClientRect().top;
      const slot = Math.floor((y / HOUR) * 4) * 15;
      const d = new Date(day);
      recordSheet({ start: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, slot).getTime() });
    } }, blocks.map(({ s, top: a, bottom, lane, of }) => {
      const t = tagOf(s.tagId);
      const height = bottom - a - 1;
      const size = height < 27 ? 'tight' : height < 42 ? 'short' : '';
      const lines = Math.floor((height - 44) / 13);
      return h('button', {
        class: `block ${size} ${s.status === 'done' ? '' : 'sad'}`, onclick: () => recordSheet(s),
        title: `${t.name}, ${fmtTime(s.start, st.hour24)} to ${fmtTime(s.end, st.hour24)}${s.status === 'done' ? '' : ', given up'}`,
        style: { '--c': t.color, top: `${a}px`, height: `${height}px`, left: `calc(${(lane / of) * 100}% + ${lane ? 1 : 0}px)`, width: `calc(${100 / of}% - ${lane ? 1 : 0}px)` },
      }, h('b', {}, t.name), h('span', {}, fmtDur(s.focusSec)), s.note && lines > 0 ? h('p', { style: { '-webkit-line-clamp': String(lines) } }, s.note) : null);
    }), day === today && h('i', { class: 'nowline', style: { top: `${top(Date.now(), day)}px` } }));
    return col;
  });
  grid.append(h('div', { class: 'cols', style: { 'grid-template-columns': cols } }, columns));
  const area = h('div', { class: 'grid-scroll', onscroll: () => { scroll = area.scrollTop; } }, grid);

  root.replaceChildren(backdrop('calendar'), h('div', { class: 'cal' }, area,
    h('div', { class: 'days', style: { 'grid-template-columns': cols } },
      h('button', { 'aria-label': 'One day back', title: 'One day back', style: { width: '27px' }, onclick: () => move(-1) }, '◂'),
      days.map((d) => h('button', { class: d === today ? 'today' : '', title: 'Show this day', onclick: () => { first = d; cmd('settings', { calendarView: 'day' }); } }, `${dayName(d)} ${new Date(d).getDate()}`)),
      h('button', { 'aria-label': 'One day forward', title: 'One day forward', onclick: () => move(1) }, '▸')),
    h('div', { class: 'bar', style: { background: 'var(--bar)' } },
      roundButton('left', 'Back to timer', () => go('home')), h('h1', {}, `${monthName(month)} `, h('small', {}, new Date(month).getFullYear())),
      h('div', { class: 'mid' }, h('div', { class: 'stepper' },
        h('button', { 'aria-label': 'Earlier', onclick: () => move(-n) }, icon('left', 13)),
        h('button', { class: 'text', title: 'Go to today', onclick: () => { first = firstFor(view, today); drawCalendar(go); } }, label),
        h('button', { 'aria-label': 'Later', onclick: () => move(n) }, icon('right', 13))),
      segmented([['day', '1D'], ['two', '2D'], ['week', 'Week']], view, setView, 'Days shown')),
      h('div', { class: 'end' }, roundButton('plus', 'Add focus record', () => recordSheet({ start: Math.floor((Date.now() - 1500e3) / 60000) * 60000 }))))));
  scroll ??= Math.max(0, Math.min(earliest, Math.max(0, new Date().getHours() - 3)) * HOUR - 24);
  area.scrollTop = scroll;
}
