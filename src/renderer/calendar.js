import { cmd, h, icon, roundButton, segmented } from './ui.js';
import { app, tagOf } from './state.js';
import { backdrop } from './theme.js';
import { recordSheet } from './record.js';
import { connected, layerBar, noPlans, planBlock, plansIn, timed, wholeDays } from './plans.js';
import { addDays, dayName, dayStart, fmtDur, fmtHour, fmtTime, lanes, monthName, shortDate, weekNumber, weekStartOf } from '../shared/stats.js';

const HOUR = 90; // points, as in the reference
const SPAN = { day: 1, two: 2, week: 7 };
let first = null; // the first day on screen
let scroll = null; // from the hours that show below the row of whole days
let touched = false; // whether the person has scrolled by now
let picked = null; // which calendar is in front, until the settings know

function firstFor(view, t) {
  if (view === 'week') return weekStartOf(t, app.s.settings.weekStart);
  return addDays(dayStart(t), view === 'two' ? -1 : 0);
}
export function openCalendar() { first = null; scroll = null; touched = false; }

/** `main` is the calendar in front, 'focus' or 'plans'. With `over`, the other one shows through behind it. */
const layers = () => picked || { main: app.s.settings.calendarMain === 'plans' ? 'plans' : 'focus', over: !!app.s.settings.calendarOver };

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
  const now = layers();
  const plans = plansIn(first, end, () => { if (!touched) scroll = null; drawCalendar(go); });
  const seen = (which) => now.main === which || (now.over && connected());
  const showDay = (d) => { first = d; cmd('settings', { calendarView: 'day' }); };
  let earliest = 24;
  const top = (t, day) => { const d = new Date(t); return t <= day ? 0 : (d.getHours() + d.getMinutes() / 60) * HOUR; };
  const columns = days.map((day, i) => {
    const next = addDays(day, 1);
    const placed = (list) => lanes(list.map((s) => {
      const a = top(s.start, day);
      const b = s.end >= next ? 24 * HOUR : top(s.end, day);
      return { s, top: a, bottom: Math.max(a + 15, b) };
    })).map(({ s, top: a, bottom, lane, of }) => {
      const height = bottom - a - 1;
      return { s, top: a, size: height < 27 ? 'tight' : height < 42 ? 'short' : '', lines: Math.floor((height - 44) / 13), solo: of === 1 ? 'solo' : '',
        style: { top: `${a}px`, height: `${height}px`, left: `calc(${(lane / of) * 100}% + ${lane ? 1 : 0}px)`, width: `calc(${100 / of}% - ${lane ? 1 : 0}px)` } };
    });
    const blocks = placed(app.s.sessions.filter((s) => s.start < next && s.end > day));
    const ahead = placed(timed(plans, day, next));
    for (const [which, list] of [['focus', blocks], ['plans', ahead]]) if (list.length && seen(which)) earliest = Math.min(earliest, list[0].top / HOUR);
    const col = h('div', { class: `col ${blocks.length && ahead.length ? 'both' : ''}`, style: { 'grid-column': String(i + 2) }, title: '', onclick: (e) => {
      if (e.target !== col || layers().main === 'plans') return;
      const y = e.clientY - col.getBoundingClientRect().top;
      const slot = Math.floor((y / HOUR) * 4) * 15;
      const d = new Date(day);
      recordSheet({ start: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, slot).getTime() });
    } }, h('div', { class: 'lay plans' }, ahead.map((b) => planBlock(b.s, b))), h('div', { class: 'lay focus' }, blocks.map(({ s, size, lines, solo, style }) => {
      const t = tagOf(s.tagId);
      return h('button', {
        class: `block ${size} ${solo} ${s.status === 'done' ? '' : 'sad'}`, onclick: () => recordSheet(s),
        title: `${t.name}, ${fmtTime(s.start, st.hour24)} to ${fmtTime(s.end, st.hour24)}${s.status === 'done' ? '' : ', given up'}`,
        style: { ...style, '--c': t.color },
      }, h('b', {}, t.name), h('span', {}, fmtDur(s.focusSec)), s.note && lines > 0 ? h('p', { style: { '-webkit-line-clamp': String(lines) } }, s.note) : null);
    })), day === today && h('i', { class: 'nowline', style: { top: `${top(Date.now(), day)}px` } }));
    return col;
  });
  grid.append(h('div', { class: 'cols', style: { 'grid-template-columns': cols } }, columns));
  const whole = wholeDays(plans, days, showDay);
  let extra = 0; // how much of the page the row of whole days takes
  const area = h('div', { class: 'grid-scroll', onscroll: () => { scroll = area.scrollTop - extra; }, onwheel: () => { touched = true; } }, grid);
  /** Put one calendar in front of the other. What is on the page only changes its place and how clear it is. */
  const arrange = () => {
    const { main, over } = layers(); const both = connected() ? over : main === 'plans';
    cal.dataset.main = main; cal.toggleAttribute('data-over', both);
    for (const lay of cal.querySelectorAll('.lay')) lay.inert = !lay.classList.contains(main); // clicks go through the one behind
    extra = main === 'plans' || both ? whole.rows * 23 : 0;
    cal.style.setProperty('--whole', `${extra}px`);
    if (scroll !== null) area.scrollTop = scroll + extra;
    const none = connected() && plans.length === 0 && main === 'plans' && app.s.google.calendars.some((c) => c.at);
    const bar = layerBar({ main, over }, pick, none && `Nothing planned ${n === 1 ? 'on this day' : 'on these days'}`);
    cal.querySelector('.layer-bar')?.remove();
    cal.append(bar);
    cal.querySelector('.no-plans')?.remove();
    if (main === 'plans' && !connected()) cal.append(noPlans());
  };
  const pick = (next) => {
    picked = next; arrange();
    setTimeout(async () => { if (picked !== next) return; await cmd('settings', { calendarMain: next.main, calendarOver: next.over }); if (picked === next) picked = null; }, 320); // saving draws the page anew, so the fade goes first
  };

  const cal = h('div', { class: 'cal', 'data-view': view }, area,
    h('div', { class: 'days', style: { 'grid-template-columns': cols } },
      h('button', { 'aria-label': 'One day back', title: 'One day back', style: { width: '27px' }, onclick: () => move(-1) }, '◂'),
      days.map((d) => h('button', { class: d === today ? 'today' : '', title: 'Show this day', onclick: () => showDay(d) }, `${dayName(d)} ${new Date(d).getDate()}`)),
      h('button', { 'aria-label': 'One day forward', title: 'One day forward', onclick: () => move(1) }, '▸'),
      whole.rows > 0 && h('div', { class: 'whole-days', style: { 'grid-template-columns': cols } }, whole.items)),
    h('div', { class: 'bar', style: { background: 'var(--bar)' } },
      roundButton('left', 'Back to timer', () => go('home')), h('h1', {}, `${monthName(month)} `, h('small', {}, new Date(month).getFullYear())),
      h('div', { class: 'mid' }, h('div', { class: 'stepper' },
        h('button', { 'aria-label': 'Earlier', onclick: () => move(-n) }, icon('left', 13)),
        h('button', { class: 'text', title: 'Go to today', onclick: () => { first = firstFor(view, today); drawCalendar(go); } }, label),
        h('button', { 'aria-label': 'Later', onclick: () => move(n) }, icon('right', 13))),
      segmented([['day', '1D'], ['two', '2D'], ['week', 'Week']], view, setView, 'Days shown')),
      h('div', { class: 'end' }, roundButton('plus', 'Add focus record', () => recordSheet({ start: Math.floor((Date.now() - 1500e3) / 60000) * 60000 })))));
  root.replaceChildren(backdrop('calendar'), cal);
  scroll ??= Math.max(0, Math.min(earliest, Math.max(0, new Date().getHours() - 3)) * HOUR - 24);
  arrange();
}
