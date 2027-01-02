// The one screen of the phone app: the session at the top, today's habits and tasks below, as in the Mac's task list.
import { db, portable, reset, save, solo } from './db.js';
import { confirm, filler, h, icon, sheet, toast, toggle } from './ui.js';
import { act, breakKind, elapsed, limit, onClock, phase, state, tick, tooShort, working } from './clock.js';
import { begin, big, chosen, minutes, rowEnd, start, swatch, timeSheet, typePill } from './begin.js';
import { fujiMotion } from './ripen/fuji.js';
import { Journey } from './ripen/trail/journey.js';
import { hangUp, line, listen, onNews, put, sync } from './talk.js';
import * as bell from './bell.js';
import { connect } from './connect.js';
import { android, installed, ios } from './platform.js';
import { drawHabits, habits } from './habits.js';
import { later } from './ripen/phone-link.js';
import { tomato } from './ripen/tomato.js';
import { agate } from './ripen/agate.js';
import { knot } from './ripen/knot.js';
import { enso } from './ripen/enso.js';
import { THEMES, themeOf } from './ripen/look.js';

const app = document.getElementById('app');
const timer = h('section', { id: 'timer', 'aria-label': 'Session' });
const list = h('ul', { id: 'list', class: 'lines' });
const add = h('input', { id: 'add', type: 'text', placeholder: 'Add a task', 'aria-label': 'Add a task', enterkeyhint: 'done', autocomplete: 'off', maxlength: 500 });
const hint = h('div', { id: 'hint' });
const day = h('section', { class: 'card', 'aria-label': 'Today' });
const journal = h('section', { class: 'part journal', 'aria-label': 'Today’s sessions' });
const showDay = h('button', { class: 'show-day', onclick: () => day.scrollIntoView({ block: 'start' }) }, 'Today', icon('down', 16));

// A browser can offer installation after the page has been open for a while.
let added = installed();
const install = h('button', { class: 'small', hidden: true }, 'Install Ripen');
if (android && !added) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    install.hidden = false;
    install.onclick = () => { install.hidden = true; install.onclick = null; e.prompt(); };
  });
  window.addEventListener('appinstalled', () => { added = true; install.hidden = true; again?.(); });
}

// ---- Session types ----
const typeOf = (id) => db.tags.find((t) => t.id === id);

// ---- The clock ----
const two = (n) => String(n).padStart(2, '0');
function clockText(sec) {
  const s = Math.max(0, Math.floor(sec)); const hours = Math.floor(s / 3600);
  return hours ? `${hours}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}
const timeOf = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', ...(db.settings ? { hour12: !db.settings.hour24 } : {}) });
/** Each digit has its own place, so that nothing jumps when they change. */
function digits(el, text) {
  if (el.dataset.text === text) return;
  el.dataset.text = text; el.setAttribute('aria-label', text);
  el.classList.toggle('long', text.length > 5);
  el.replaceChildren(...[...text].map((c) => h('span', { class: c === ':' ? 'colon' : '', 'aria-hidden': 'true' }, c)));
}
function reward() {
  const { style } = themeOf(db.theme);
  if (!style) return h('span', { class: 'souvenir', 'aria-hidden': 'true' });
  const size = 96;
  const cv = h('canvas', { width: size * 2, height: size * 2, style: { width: size + 'px', height: size + 'px' }, 'aria-hidden': 'true' });
  const c = cv.getContext('2d'); c.translate(size, size);
  const painter = { tomato, agate, knot, enso }[style.draw];
  painter.draw(c, size * .74, style, 'done', { seed: state().startedAt | 0, face: 0, progress: 1, minutes: elapsed() / 60, at: state().startedAt });
  return cv;
}
const round = (name, label, run) => h('button', { class: 'round', 'aria-label': label, onclick: run }, icon(name));
const face = () => h('time', { id: 'clock', role: 'timer' });

function stop() {
  const s = state();
  if (s.mode === 'stopwatch' || s.extending) {
    if (tooShort() && !s.extending) confirm('Stop now?', 'Sessions under five minutes are not saved.', 'Stop', () => act('giveUp'));
    else act('finish');
    return;
  }
  confirm('Give up this session?', tooShort() ? 'Sessions under five minutes are not saved.' : 'Your focus time will be saved as an unfinished session.', 'Give Up', () => act('giveUp'));
}

function stepper() {
  const step = (n) => { db.minutes = Math.min(180, Math.max(5, Math.round((minutes() + n) / 5) * 5)); save(); drawClock(); };
  const hold = (n) => { // a finger that stays keeps counting
    let t; const off = () => { clearTimeout(t); };
    const go = (ms) => { t = setTimeout(() => { step(n); go(90); }, ms); };
    return { onpointerdown: () => { step(n); go(450); }, onpointerup: off, onpointerleave: off, onpointercancel: off, onclick: (e) => { if (e.detail === 0) step(n); } }; // detail 0 is VoiceOver or a keyboard
  };
  return [h('button', { class: 'round', 'aria-label': 'Five minutes less', ...hold(-5) }, icon('minus')), h('button', { class: 'round', 'aria-label': 'Five minutes more', ...hold(5) }, icon('plus'))];
}

let journey;
function startHike({ text, tagId, minutes, mode }) {
  let taskId = text && waiting().find(t => t.text === text)?.id;
  if (text && !taskId) {
    taskId = crypto.randomUUID();
    const now = Date.now();
    put('task', { id: taskId, text, created: now, done: null, updatedAt: now });
  }
  Object.assign(db, { tagId, minutes, mode }); save();
  start({ taskId: taskId || null });
}

function drawTimer() {
  const s = state(); const now = phase(); const type = typeOf(s.tagId);
  const on = s.taskId && [...db.tasks, ...db.habits].find((r) => r.id === s.taskId); const task = on && (on.text ?? on.name);
  const views = {
    idle() {
      const [less, more] = stepper(); const watch = db.mode === 'stopwatch';
      const modes = [['countdown', 'Timer'], ['stopwatch', 'Stopwatch']].map(([id, name]) => h('button', { class: id === db.mode ? 'on' : '', 'aria-pressed': String(id === db.mode), onclick: () => { db.mode = id; save(); drawTimer(); } }, name));
      return [
        typePill(),
        h('div', { class: 'dial' }, !watch && less, h('button', { class: 'plain', 'aria-label': 'Choose your time', disabled: watch, onclick: () => timeSheet() }, face()), !watch && more),
        h('div', { class: 'modes', role: 'group', 'aria-label': 'Timer or stopwatch' }, modes),
        big('Start Focus', () => start()),
      ];
    },
    focus() {
      return [
        h('span', { class: 'pill' }, swatch(type), type?.name || 'Focus'),
        task && h('p', { class: 'task-name' }, task),
        h('div', { class: 'dial' }, face()), h('p', { id: 'sub' }),
        s.askedAt ? h('div', { class: 'ask' }, h('p', {}, 'Are you still working on this?'), h('div', { class: 'row' }, big('Yes', () => act('answer', true)), big('No, Stop', () => act('answer', false), 'quiet')))
          : h('div', { class: 'row' }, big(s.pausedAt ? 'Resume' : 'Pause', () => { bell.warmUp(); act(s.pausedAt ? 'resume' : 'pause'); }), round(s.mode === 'stopwatch' || s.extending ? 'stop' : 'flag', s.mode === 'stopwatch' || s.extending ? 'Finish' : 'Give up', stop)),
      ];
    },
    done() {
      return [
        reward(), h('h1', {}, themeOf(db.theme).title),
        h('p', { id: 'sub' }, `${Math.round(elapsed() / 60)} minutes of ${type?.name || 'focus'}`), task && h('p', { class: 'task-name' }, task),
        big(breakKind() === 'long' ? 'Start Long Break' : 'Start Break', () => begin('startBreak')),
        h('div', { class: 'row' }, big('Keep Going', () => act('extend'), 'quiet'), big('Skip Break', () => act('skipBreak'), 'quiet')),
      ];
    },
    break() {
      return [
        h('span', { class: 'pill' }, h('i', { class: 'swatch', style: { background: 'var(--calm)' } }), s.breakKind === 'long' ? 'Long Break' : 'Short Break'),
        h('div', { class: 'dial' }, face()), h('p', { id: 'sub' }),
        h('div', { class: 'row' }, big('Skip Break', () => act('skipBreak')), round(s.pausedAt ? 'play' : 'pause', s.pausedAt ? 'Resume break' : 'Pause break', () => act(s.pausedAt ? 'resume' : 'pause'))),
      ];
    },
  };
  timer.className = `${now}${s.pausedAt && now !== 'done' && now !== 'idle' ? ' paused' : ''}`;
  document.documentElement.dataset.theme = db.theme;
  if (db.theme === 'field-traveler' && !s.askedAt) {
    journey ??= new Journey(h);
    const pause = () => { bell.warmUp(); act(s.pausedAt ? 'resume' : 'pause'); };
    const free = s.mode === 'stopwatch' || s.extending;
    const rest = now === 'break';
    timer.classList.add('hiking');
    timer.replaceChildren(journey.draw({
      state: now === 'idle' ? { phase: 'idle' } : s, time: '', elapsed: elapsed(),
      minutes: minutes(), mode: db.mode, tagId: chosen()?.id, tags: db.tags.filter(t => !t.deleted && !t.archived),
      tasks: waiting(), tag: now === 'idle' ? chosen()?.name : rest ? (s.breakKind === 'long' ? 'Long break' : 'Short break') : task || type?.name,
      start: startHike, label: rest ? 'Skip Break' : s.pausedAt ? 'Resume' : 'Pause',
      done: now === 'done' && h('div', { class: 'trail-end' },
        h('h2', {}, 'Hike complete'), h('p', {}, Math.round(elapsed() / 60) + ' minutes of ' + (type?.name || 'focus')),
        h('div', { class: 'row' }, big('Keep Going', () => act('extend')), big('Skip Break', () => act('skipBreak'))),
        h('button', { class: 'trail-action', onclick: () => begin('startBreak') }, breakKind() === 'long' ? 'Start Long Break' : 'Start Break')),
      primary: rest ? () => act('skipBreak') : pause,
      finish: now === 'focus' && round(free ? 'stop' : 'flag', free ? 'Finish' : 'Give up', stop),
      pauseBreak: rest && round(s.pausedAt ? 'play' : 'pause', s.pausedAt ? 'Resume break' : 'Pause break', pause),
    }), showDay);
  } else {
    journey?.destroy(); journey = null;
    timer.replaceChildren(...views[now]().flat().filter(Boolean));
    if (db.theme === 'red-fuji') timer.append(fujiMotion());
    if (db.theme !== 'regular' && !s.askedAt) timer.append(showDay);
  }
  drawClock(); drawHint();
}

let beat;
function drawClock() {
  clearTimeout(beat);
  const el = document.getElementById('clock'); if (!el && !journey) return;
  const s = state(); const now = phase();
  const display = (text) => journey ? journey.tick(text, elapsed()) : digits(el, text);
  if (now === 'done') return;
  if (now === 'idle') { display(db.mode === 'stopwatch' ? '00:00' : clockText(minutes() * 60)); return; }
  const sec = elapsed(); const up = s.mode === 'stopwatch' && now === 'focus';
  display(clockText(up || s.extending ? sec : Math.ceil(limit() - sec)));
  const sub = document.getElementById('sub');
  const text = s.pausedAt ? 'Paused' : s.extending ? 'Extra time' : up ? `Since ${timeOf(s.startedAt)}` : `Until ${timeOf(s.startedAt + s.pausedMs + limit() * 1000)}`;
  if (sub && sub.textContent !== text) sub.textContent = text;
  if (s.pausedAt || document.hidden) return;
  beat = setTimeout(() => { tick(); drawClock(); }, 1005 - ((sec * 1000) % 1000));
}

// ---- Today's tasks ----
const today = () => new Date().setHours(0, 0, 0, 0);
const waiting = () => db.tasks.filter((t) => !t.deleted && !t.done).sort((a, b) => a.created - b.created);
const finished = () => db.tasks.filter((t) => !t.deleted && t.done >= today()).sort((a, b) => b.done - a.done);
const change = (t, patch) => { put('task', { ...db.tasks.find((x) => x.id === t.id), ...patch, updatedAt: later(db.tasks.find((x) => x.id === t.id)) }); drawTasks(); };
function remove(t) {
  put('task', { id: t.id, deleted: true, updatedAt: later(t) }); drawTasks();
  toast('Task deleted', () => { const { deleted, ...old } = t; put('task', { ...old, updatedAt: later(db.tasks.find((x) => x.id === t.id)) }); drawTasks(); });
}
add.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addTask(); } });
add.addEventListener('blur', addTask);
function addTask() {
  const text = add.value.trim(); if (!text) return;
  add.value = '';
  const now = Date.now(); put('task', { id: crypto.randomUUID(), text, created: now, done: null, updatedAt: now }); drawTasks();
}

let editing = null;
function row(t) {
  const li = h('li', { class: t.done ? 'done' : '' },
    h('button', { class: 'tick', role: 'checkbox', 'aria-checked': String(!!t.done), 'aria-label': t.text, onclick: () => change(t, { done: t.done ? null : Date.now() }) }, icon('check', 16)));
  if (editing !== t.id) { li.append(h('button', { class: 'words', 'aria-label': `Change: ${t.text}`, onclick: () => { editing = t.id; drawTasks(); } }, t.text)); if (!t.done || working(t.id)) li.append(rowEnd(t.id, t.text)); return li; }
  let gone = false;
  const end = () => { if (gone) return; gone = true; editing = null; const text = field.value.trim(); if (text && text !== t.text) change(t, { text }); else if (!text) remove(t); else drawTasks(); };
  const field = h('input', { type: 'text', value: t.text, 'aria-label': 'Task', enterkeyhint: 'done', autocomplete: 'off', maxlength: 500, onblur: end, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) field.blur(); if (e.key === 'Escape') { field.value = t.text; field.blur(); } } });
  li.append(field, h('button', { class: 'round small', 'aria-label': 'Delete task', onpointerdown: (e) => { e.preventDefault(); gone = true; editing = null; remove(t); } }, icon('trash', 18)));
  return li;
}
const fillTasks = filler(list);
function drawTasks() {
  if (journey) journey.options.tasks = waiting();
  fillTasks([...waiting(), ...finished()], (t) => (editing === t.id ? 'editing' : `${t.updatedAt}|${working(t.id)}`), row); // the words stay while somebody writes in them
  const field = editing && list.querySelector('input'); if (field && document.activeElement !== field) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); }
}
let night;
function drawJournal() {
  if (!solo) return;
  const runs = db.sessions.filter(s => s.end >= today()).sort((a, b) => b.end - a.end);
  const minutes = Math.round(runs.reduce((total, s) => total + s.focusSec, 0) / 60);
  journal.replaceChildren(h('header', {}, h('h2', {}, db.theme === 'field-traveler' ? 'Today’s hikes' : 'Today’s sessions'), h('strong', {}, minutes + ' min')),
    ...runs.map(s => h('div', { class: 'entry' }, h('time', {}, timeOf(s.start)),
      h('span', {}, db.tasks.find(t => t.id === s.taskId)?.text || typeOf(s.tagId)?.name || 'Focus', s.status === 'abandoned' && ' (unfinished)'),
      h('strong', {}, Math.round(s.focusSec / 60) + ' min'))));
  journal.hidden = !runs.length;
}
/** Everything that belongs to the day, and once more when the next one begins. */
function drawDay() {
  drawTasks(); drawHabits(); drawJournal();
  clearTimeout(night); night = setTimeout(drawDay, new Date().setHours(24, 0, 1, 0) - Date.now());
}

// ---- What needs a word ----
function drawHint() {
  const about = phase() === 'idle' && db.key && bell.permission() === 'ask' ? { text: 'Hear when a session is over, also with the phone locked, and be reminded to rate your day.', button: 'Turn On', run: turnOn } : null;
  hint.replaceChildren(...(about ? [h('p', {}, about.text), h('button', { onclick: about.run }, about.button)] : []));
  hint.hidden = !about;
}
async function turnOn() {
  try { if (await bell.askPermission()) toast('A test is on its way'); } catch { toast('That did not work. Try again in a moment.'); }
  drawHint(); again?.();
}

// Keep a running timer or a half-written task intact when the offline cache
// updates. Offer the new version on the user's next visit to Settings.
let updateReady = false;
if (!portable && navigator.serviceWorker?.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    updateReady = true;
    toast('Update ready. Reopen Ripen or refresh from Settings.');
  }, { once: true });
}

// ---- Settings ----
let again = null;
let soon;
/** The person may still be turning the wheel, so the service hears of it a moment later. */
const remindMe = () => { save(); clearTimeout(soon); soon = setTimeout(() => bell.signUp().catch(() => toast('No connection. This is sent later.')), 600); };
function reminder() {
  const shown = () => [Math.floor(db.remind / 60), db.remind % 60].map((n) => String(n).padStart(2, '0')).join(':');
  const field = h('input', { class: 'time', type: 'time', value: shown(), 'aria-label': 'Time of the reminder', oninput: () => { const [hour, minute] = field.value.split(':').map(Number); if (minute >= 0) { db.remind = hour * 60 + minute; remindMe(); } }, onblur: () => { field.value ||= shown(); } }); // the iPhone's wheel can also clear it
  return [db.reminds && field, toggle(db.reminds, 'Remind me to rate the day', (yes) => { db.reminds = yes; remindMe(); again(); })];
}
const since = () => (line === 'off' ? 'No connection. Changes are sent later.' : db.syncedAt ? `Up to date since ${timeOf(db.syncedAt)}` : 'Not synced yet');
const themes = Object.entries(THEMES).map(([id, theme]) => [id, theme.name]);
function themePicker() {
  const choose = (id) => {
    if (db.theme === id) return;
    db.theme = id; save();
    if (phase() === 'focus' || phase() === 'break') bell.warmUp();
    for (const button of options.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.className === id));
    drawTimer(); drawJournal(); drawHabits();
  };
  const options = h('fieldset', { class: 'theme-options' }, h('legend', {}, 'Theme'),
    themes.map(([id, label]) => h('button', { class: id, 'aria-pressed': String(db.theme === id), onclick: () => choose(id) },
      h('span', { 'aria-hidden': 'true' }, icon('check', 17)), label)));
  return options;
}
function settings() {
  const item = (title, text, ...right) => h('div', { class: 'item' }, h('div', {}, h('strong', {}, title), h('small', {}, text)), right);
  again = sheet('Settings', (close) => {
    const p = bell.permission();
    return [
      !portable && android && !added && item('Install Ripen', 'In Chrome, open the three-dot menu and choose Install or Add to Home screen.'),
      updateReady && item('Update ready', 'Reload to use the latest version.', h('button', { class: 'small', onclick: () => location.reload() }, 'Refresh')),
      themePicker(),
      solo && item('On this browser', 'Your sessions, tasks and habits stay here. Leave this tab visible to hear the bell.'),
      solo && !portable && item('Connect to Ripen', 'Open your computer’s separate, synced list. Your browser list stays here.', h('button', { class: 'small', onclick: () => location.assign('?connect') }, 'Connect')),
      !solo && item('Notifications', {
        on: 'When a session or a break you started here ends.' + (ios ? ' For Do Not Disturb, allow Ripen in Settings > Focus.' : ''),
        ask: 'Off',
        no: ios ? 'Allow Ripen in Settings > Notifications > Ripen.' : 'Allow notifications for this site in your browser and for the app in your device settings.',
        never: ios && !installed() ? 'Add Ripen to the Home Screen first.' : 'This browser doesn’t support push notifications.',
      }[p],
        p === 'ask' && h('button', { class: 'small', onclick: turnOn }, 'Turn On'), p === 'on' && h('button', { class: 'small', onclick: () => bell.signUp(true).then(bell.test).then(() => toast('A test is on its way'), () => toast('That did not work. Try again in a moment.')) }, 'Test')),
      !solo && item('Rate the Day', p === 'on' ? 'A reminder every day' : 'A reminder every day, once notifications are on', p === 'on' && reminder()),
      ios && item('Ring in Silent Mode', 'With a timer of the iPhone’s Clock', toggle(db.clock, 'Ring in Silent Mode', (on) => { if (on) { clockSheet(); return; } db.clock = false; save(); again(); })),
      !solo && item('Your Computer', since(), h('button', { class: 'small', onclick: () => { sync().then(() => again()); } }, 'Sync')),
      !solo && item('Browser only', 'Open your separate local list without disconnecting.', h('button', { class: 'small', onclick: () => location.assign('?local') }, 'Open')),
      !solo && h('button', { class: 'big quiet', onclick: () => confirm('Disconnect this phone?', 'Your tasks, habits and sessions stay on your computer.', 'Disconnect', async () => { await bell.signOff().catch(() => {}); hangUp(); reset(); location.reload(); }, 'Cancel') }, 'Disconnect'),
    ];
  });
}
const clockSheet = () => sheet('Ring in Silent Mode', (close) => [
  h('p', {}, 'Ripen can start a timer in the iPhone’s Clock, which rings in Silent mode and in every Focus. It needs a small shortcut, which you make once:'),
  h('ol', {}, h('li', {}, 'Open the Shortcuts app and tap +.'), h('li', {}, 'Add the action Start Timer.'), h('li', {}, 'Tap its number, then choose Shortcut Input. Leave it on minutes.'), h('li', {}, 'Name the shortcut ', h('strong', {}, bell.SHORTCUT), '.')),
  h('p', {}, 'The Clock doesn’t know when you pause or give up, so stop its timer there.'),
  big('Turn On', () => { db.clock = true; save(); close(); toast('Your next session rings with the Clock'); }),
]);

// ---- Putting it together ----
function draw() {
  if (!solo && !db.code) {
    hangUp(); app.className = 'connect';
    app.replaceChildren(connect(draw), big('Use in this browser', () => location.assign('?local'), 'quiet'));
    return;
  }
  app.className = '';
  day.replaceChildren(...(solo ? [journal] : []), habits, h('section', { id: 'tasks', class: 'part', 'aria-label': 'Tasks' }, h('header', {}, h('h2', {}, 'Tasks')), h('div', { class: 'adding' }, icon('plus'), add), list));
  app.replaceChildren(
    h('header', { id: 'top' }, install, h('button', { class: 'round', 'aria-label': 'Settings', onclick: settings }, icon('gear'))),
    timer, hint, day);
  tick(); drawTimer(); drawDay(); listen(); sync();
}

onClock((event) => {
  drawTimer(); drawTasks(); drawHabits(); drawJournal(); // a row says when the clock runs for it
  // Not for a session that ended while nobody was looking, and only where it was started.
  const s = state(); const ended = event === 'completed' ? s.completedAt : Date.now();
  if ((event === 'completed' || event === 'breakEnded') && db.running?.device === 'phone' && Date.now() - ended < 3000) bell.ring();
});
let signed = false;
/** The Mac has locked this phone out, or has disconnected it. Nothing of the person stays here. */
async function lockedOut() {
  hangUp(); reset(true);
  await Promise.race([bell.signOff(false).catch(() => {}), new Promise((done) => { setTimeout(done, 2000); })]);
  location.reload(); // so that nothing is left in memory either
}
onNews(({ any, line: to, synced, phones }) => {
  if (!db.code) return;
  if (to === 'code') { lockedOut(); return; }
  if (any) { drawTimer(); drawDay(); }
  if (synced && (!signed || phones === 0 || bell.changed())) { signed = true; drawHint(); bell.signUp(phones === 0).catch(() => {}); }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hangUp(); return; }
  if (!solo && !db.code) return;
  tick(); drawTimer(); drawDay(); listen(); sync();
});
window.addEventListener('online', () => { listen(); sync(); });
draw();
