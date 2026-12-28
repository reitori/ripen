// Google Calendar on the calendar page: the plans, the switch between them and the focus sessions, and the sheets that connect it.
import { cmd, h, icon, roundButton, segmented, sheet, toast, toggle } from './ui.js';
import { app } from './state.js';
import { tagColor } from './theme.js';
import { TAG_COLORS } from '../shared/colors.js';
import { addDays, fmtTime, lanes, longDate, shortDate } from '../shared/stats.js';

export const connected = () => app.s.google.calendars.length > 0;

// ---- The plans ------------------------------------------------------------
let kept = { stamp: 0, from: 0, to: 0, at: 0, plans: [] };
let asked = null;
const meets = (p, from, to) => p.start < to && Math.max(p.end, p.start + 1) > from;
/** Everything planned between two days, as far as it is here. `again` runs once there is more. */
export function plansIn(from, to, again) {
  if (!connected()) return [];
  const { stamp } = app.s.google;
  const here = kept.stamp === stamp && kept.from <= from && kept.to >= to;
  const key = `${stamp}|${from}|${to}`;
  // Asking now and then while the page is open also makes Ripen look for changes at Google.
  if ((!here || Date.now() - kept.at > 5 * 60000) && asked !== key) {
    asked = key;
    const wide = { from: addDays(from, -21), to: addDays(to, 21) }; // so the next weeks are there at once
    cmd('plans', wide).then((plans) => { if (asked !== key) return; kept = { stamp, ...wide, at: Date.now(), plans }; if (!here) again(); }).finally(() => { if (asked === key) asked = null; });
  }
  return kept.plans.filter((p) => meets(p, from, to));
}
const isLong = (p) => p.allDay || p.end - p.start >= 864e5;
/** The plans that have a place among the hours of a day. */
export const timed = (plans, day, next) => plans.filter((p) => !isLong(p) && meets(p, day, next));

const short = (t) => { const { hour24 } = app.s.settings; return fmtTime(t, hour24).replace(hour24 ? '' : ':00', ''); };
/** From when to when, as short as it can be said: 10 – 11:30 AM. */
function span({ start, end }) {
  const { hour24 } = app.s.settings; const [a, b] = [short(start), short(end)];
  if (end <= start) return a;
  return `${a.slice(-2) === b.slice(-2) && !hour24 ? a.slice(0, -3) : a} – ${b}`;
}
const label = (p) => `${p.title}, ${isLong(p) ? 'all day' : span(p)}${p.place ? `, ${p.place}` : ''}`;
export const planBlock = (p, { size, lines, solo, style }) => h('button', { class: `block plan ${size} ${solo}`, title: label(p), onclick: () => planSheet(p), style: { ...style, '--c': tagColor(p.color), '--lines': String(Math.max(1, lines)) } },
  h('b', {}, p.title), h('span', {}, size === 'tight' ? short(p.start) : span(p)), p.place && lines > 1 ? h('span', {}, p.place) : null);

/** The row for plans that last whole days. Gives its rows and how many there are. */
export function wholeDays(plans, days, open) {
  const list = lanes(plans.filter(isLong).map((p) => {
    const on = days.map((d, i) => (meets(p, d, addDays(d, 1)) ? i : -1)).filter((i) => i >= 0);
    return { p, top: on[0], bottom: on.at(-1) + 1 };
  }).filter((x) => x.top !== undefined));
  const all = Math.max(0, ...list.map((x) => x.lane + 1));
  const most = days.length === 1 ? 6 : 3;
  const fit = all > most ? most - 1 : all;
  const more = all > most ? days.map((d, i) => [d, i, list.filter((x) => x.lane >= fit && x.top <= i && x.bottom > i).length]).filter(([, , n]) => n) : [];
  return { rows: Math.min(all, most), items: [
    ...list.filter((x) => x.lane < fit).map(({ p, top, bottom, lane }) => h('button', { class: 'plan', title: label(p), onclick: () => planSheet(p), style: { '--c': tagColor(p.color), 'grid-area': `${lane + 1} / ${top + 2} / auto / ${bottom + 2}` } }, p.title)),
    ...more.map(([d, i, n]) => h('button', { class: 'more', title: 'Show this day', onclick: () => open(d), style: { 'grid-area': `${fit + 1} / ${i + 2}` } }, `${n} more`))] };
}

function planSheet(p) {
  const last = p.allDay ? addDays(p.end, -1) : p.end;
  const when = p.allDay ? (last > p.start ? `${longDate(p.start)} to ${shortDate(last)}` : longDate(p.start))
    : isLong(p) ? `${shortDate(p.start)}, ${fmtTime(p.start, app.s.settings.hour24)} to ${shortDate(p.end)}, ${fmtTime(p.end, app.s.settings.hour24)}` : `${longDate(p.start)}, ${span(p)}`;
  sheet(p.title, (me) => [
    h('p', { class: 'prose' }, when), p.place && h('p', { class: 'prose' }, p.place), p.note && h('p', { class: 'prose plan-text' }, p.note),
    h('p', { class: 'empty plan-from' }, h('i', { class: 'swatch', style: { background: tagColor(p.color) } }), p.calendar),
    h('footer', {}, h('button', { class: 'btn push', onclick: () => cmd('openGoogle', p.start) }, 'Open Google Calendar'), h('button', { class: 'btn primary', autofocus: true, onclick: () => me.close() }, 'Close'))], { width: 420 });
}

// ---- The switch at the lower edge -----------------------------------------
/** Which calendar is in front, and whether the other one shows through behind it. */
export function layerBar({ main, over }, pick, note) {
  const wrong = main === 'plans' || over ? app.s.google.calendars.find((c) => c.on && c.error) : null;
  return h('div', { class: 'layer-bar' },
    wrong ? h('button', { class: 'plan-note glass', title: wrong.error, onclick: googleSheet }, wrong.at ? `Plans from ${shortDate(wrong.at)}, ${fmtTime(wrong.at, app.s.settings.hour24)}` : 'Your plans could not be read')
      : note && h('p', { class: 'plan-note glass' }, note),
    h('div', { class: 'glass' }, segmented([['focus', 'Focus'], ['plans', 'Plans']], main, (v) => pick({ main: v, over }), 'Calendar in front'),
      connected() && roundButton('layers', over ? 'Hide the other calendar' : 'Show the other calendar behind this one', () => pick({ main, over: !over }), over ? 'on' : '')));
}
/** In place of the plans until a calendar is connected. */
export const noPlans = () => h('div', { class: 'no-plans glass' }, icon('calendar', 26), h('b', {}, 'See your plans here'),
  h('p', { class: 'prose' }, 'Connect Google Calendar to look over your day, next to the sessions you finished.'), h('button', { class: 'btn primary', onclick: connectSheet }, 'Connect Google Calendar'));

// ---- Connecting -----------------------------------------------------------
export function connectSheet() {
  let address = ''; let error = ''; let busy = false;
  sheet('Connect Google Calendar', (me) => {
    const box = h('input', { type: 'text', autofocus: true, placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics', 'aria-label': 'Secret address', value: address, autocomplete: 'off', spellcheck: 'false', disabled: busy, oninput: () => { address = box.value; }, onkeydown: (e) => { if (e.key === 'Enter') save(); } });
    const save = async () => {
      if (busy) return;
      busy = true; error = ''; me.redraw();
      const isFirst = !connected();
      const r = await window.ripen.cmd('addGoogle', address);
      busy = false;
      if (r.error) { error = r.error; me.redraw(); return; }
      if (isFirst) await cmd('settings', { calendarMain: 'plans', calendarOver: true });
      me.close();
      toast('Connected. Your plans are on the calendar page.');
    };
    return [h('p', { class: 'prose' }, 'Google has a secret address for each of your calendars. With it, Ripen can read your plans, and never change them.'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Open the settings of Google Calendar in your browser. ', h('button', { class: 'btn', onclick: () => cmd('openGoogle') }, 'Open')),
        h('li', {}, 'On the left, under ', h('b', {}, 'Settings for my calendars'), ', click your calendar.'),
        h('li', {}, 'Scroll down to ', h('b', {}, 'Secret address in iCal format'), ' and copy it.'),
        h('li', {}, 'Paste it here.')),
      box, error && h('p', { class: 'error', role: 'alert' }, error),
      h('p', { class: 'empty' }, 'Whoever has this address can read the calendar, so treat it like a password. Ripen keeps it on this Mac only. Accounts from work or school may not offer one.'),
      h('footer', {}, h('button', { class: 'btn', onclick: () => me.close() }, 'Cancel'), h('button', { class: 'btn primary', disabled: busy, onclick: save }, busy ? 'Connecting…' : 'Connect'))];
  }, { width: 470 });
}

const read = (c) => (c.error ? c.error : c.at ? `Updated at ${fmtTime(c.at, app.s.settings.hour24)}` : 'Not read yet');
let live = null;
/** Keep the open list of calendars up to date. */
export function refreshGoogle() { if (live) { if (connected()) live.redraw(); else live.close(); } }
/** The connected calendars, or the way to connect the first one. */
export function googleSheet() {
  if (!connected()) { connectSheet(); return; }
  live = sheet('Google Calendar', (me) => {
    const list = app.s.google.calendars;
    return [h('div', { class: 'group' }, list.map((c) => h('div', { class: 'row' },
      h('button', { class: 'grow plan-row', title: 'Change its name or color, or disconnect it', onclick: () => calendarSheet(c) }, h('i', { class: 'swatch', style: { background: tagColor(c.color) } }), h('span', {}, h('b', {}, c.name), h('small', { class: c.error ? 'bad' : '' }, read(c)))),
      toggle(c.on, `Show ${c.name}`, (on) => cmd('editGoogle', { id: c.id, on }))))),
    h('p', { class: 'empty' }, 'While the calendar page is open, Ripen looks for new plans every five minutes.'),
    h('footer', {}, h('button', { class: 'btn push', onclick: () => cmd('refreshGoogle') }, 'Look Now'), h('button', { class: 'btn', onclick: () => { me.close(); connectSheet(); } }, 'Add Another'), h('button', { class: 'btn primary', autofocus: true, onclick: () => me.close() }, 'Done'))];
  }, { width: 440, onClose: () => { live = null; } });
}
function calendarSheet(c) {
  let { name, color } = c;
  sheet('Calendar', (me) => {
    const box = h('input', { type: 'text', maxlength: 60, value: name, 'aria-label': 'Name', oninput: () => { name = box.value; } });
    const done = async (command, arg) => { await cmd(command, arg); me.close(); };
    return [h('label', { class: 'field' }, h('span', {}, 'Name'), box),
      h('div', { class: 'field' }, h('span', {}, 'Color'), h('div', { class: 'colors', role: 'radiogroup', 'aria-label': 'Color' }, TAG_COLORS.map((x, i) => h('button', { class: x === color ? 'on' : '', role: 'radio', 'aria-checked': String(x === color), 'aria-label': `Color ${i + 1}`, style: { background: tagColor(x) }, onclick: () => { color = x; me.redraw(); } })))),
      h('footer', {}, h('button', { class: 'btn quiet bad push', onclick: () => done('removeGoogle', c.id) }, 'Disconnect'), h('button', { class: 'btn', onclick: () => me.close() }, 'Cancel'), h('button', { class: 'btn primary', onclick: () => done('editGoogle', { id: c.id, name, color }) }, 'Save'))];
  });
}
