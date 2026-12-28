// The one screen of the phone app: the session at the top, today's tasks below.
import { db, reset, save } from './db.js';
import { confirm, h, icon, sheet, toast, toggle } from './ui.js';
import { act, breakKind, elapsed, limit, onClock, phase, state, tick, tooShort } from './clock.js';
import { hangUp, line, listen, onNews, put, sync } from './talk.js';
import * as bell from './bell.js';
import { connect } from './connect.js';
import { later, showCode } from './ripen/phone-link.js';
import { tomato } from './ripen/tomato.js';
import { PIECES, RIPE, TAGS } from './ripen/look.js';

const app = document.getElementById('app');
const timer = h('section', { id: 'timer', 'aria-label': 'Session' });
const list = h('ul', { id: 'list' });
const add = h('input', { id: 'add', type: 'text', placeholder: 'Add a task', 'aria-label': 'Add a task', enterkeyhint: 'done', autocomplete: 'off', maxlength: 500 });
const hint = h('div', { id: 'hint' });

// ---- Session types ----
const types = () => db.tags.filter((t) => !t.deleted && !t.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const typeOf = (id) => db.tags.find((t) => t.id === id);
const color = (t) => TAGS[t?.color?.toLowerCase()] || t?.color || 'var(--dim)';
const swatch = (t) => h('i', { class: 'swatch', style: { background: color(t) } });
const chosen = () => { const all = types(); return all.find((t) => t.id === (db.tagId ?? db.settings?.lastTagId)) || all[0]; };
const minutes = () => db.minutes ?? db.settings?.lastMinutes ?? 25;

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
function picture(kind, size) {
  const cv = h('canvas', { width: size * 3, height: size * 3, style: { width: `${size}px`, height: `${size}px` }, 'aria-hidden': 'true' });
  const c = cv.getContext('2d'); c.translate(size * 1.5, size * 1.6); tomato.draw(c, size * 1.3, PIECES[kind], kind, { face: 0 });
  return cv;
}

const big = (text, run, extra = '') => h('button', { class: `big ${extra}`, onclick: run }, text);
const round = (name, label, run) => h('button', { class: 'round', 'aria-label': label, onclick: run }, icon(name));
const face = () => h('time', { id: 'clock', role: 'timer' });

/** Ring once, and only for a session that this phone started. */
function begin(what, ...args) {
  bell.warmUp();
  act(what, ...args);
  const s = state();
  if (db.clock && s.mode === 'countdown') bell.startClock((s.phase === 'break' ? s.breakSec : s.plannedSec) / 60);
}
function start() {
  const type = chosen();
  begin('start', { tagId: type?.id ?? null, minutes: minutes(), mode: db.mode });
}
function stop() {
  const s = state();
  if (s.mode === 'stopwatch' || s.extending) {
    if (tooShort() && !s.extending) confirm('Stop now?', 'Sessions under five minutes are not saved.', 'Stop', () => act('giveUp'));
    else act('finish');
    return;
  }
  confirm('Give up this session?', tooShort() ? 'You are under five minutes in, so nothing will be added to your pile.' : 'It stays in the pile as a green tomato, with the time you focused.', 'Give Up', () => act('giveUp'));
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
const PRESETS = [15, 25, 30, 45, 60, 90, 120, 180];
const timeSheet = () => sheet('How Long?', (close) => h('div', { class: 'grid' },
  PRESETS.map((m) => h('button', { class: `tile${m === minutes() ? ' on' : ''}`, onclick: () => { db.minutes = m; db.mode = 'countdown'; save(); close(); drawTimer(); } }, `${m} min`))));
const typeSheet = () => sheet('Session Type', (close) => h('div', { class: 'choices' },
  types().map((t) => h('button', { class: t === chosen() ? 'on' : '', onclick: () => { db.tagId = t.id; save(); close(); drawTimer(); } }, swatch(t), h('span', {}, t.name), t === chosen() && icon('check')))));

function drawTimer() {
  const s = state(); const now = phase(); const type = typeOf(s.tagId);
  const task = s.taskId && db.tasks.find((t) => t.id === s.taskId)?.text;
  const views = {
    idle() {
      const [less, more] = stepper(); const t = chosen(); const watch = db.mode === 'stopwatch';
      const modes = [['countdown', 'Timer'], ['stopwatch', 'Stopwatch']].map(([id, name]) => h('button', { class: id === db.mode ? 'on' : '', 'aria-pressed': String(id === db.mode), onclick: () => { db.mode = id; save(); drawTimer(); } }, name));
      return [
        h('button', { class: 'pill', onclick: typeSheet, 'aria-label': `Session type: ${t?.name || 'none'}` }, swatch(t), t?.name || 'Focus', icon('down', 16)),
        h('div', { class: 'dial' }, !watch && less, h('button', { class: 'plain', 'aria-label': 'Choose your time', disabled: watch, onclick: timeSheet }, face()), !watch && more),
        h('div', { class: 'modes', role: 'group', 'aria-label': 'Timer or stopwatch' }, modes),
        big('Start Focus', start),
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
        picture('done', 104), h('h1', {}, RIPE),
        h('p', { id: 'sub' }, `${Math.round(elapsed() / 60)} minutes of ${type?.name || 'focus'}`),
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
  timer.replaceChildren(...views[now]().flat().filter(Boolean));
  drawClock(); drawHint();
}

let beat;
function drawClock() {
  clearTimeout(beat);
  const el = document.getElementById('clock'); if (!el) return;
  const s = state(); const now = phase();
  if (now === 'idle') { digits(el, db.mode === 'stopwatch' ? '00:00' : clockText(minutes() * 60)); return; }
  const sec = elapsed(); const up = s.mode === 'stopwatch' && now === 'focus';
  digits(el, clockText(up || s.extending ? sec : Math.ceil(limit() - sec)));
  const sub = document.getElementById('sub');
  const text = s.pausedAt ? 'Paused' : s.extending ? 'Extra time' : up ? `Since ${timeOf(s.startedAt)}` : `Until ${timeOf(s.startedAt + s.pausedMs + limit() * 1000)}`;
  if (sub && sub.textContent !== text) sub.textContent = text;
  if (s.pausedAt || document.hidden) return;
  beat = setTimeout(() => { tick(); drawClock(); }, 1005 - ((sec * 1000) % 1000));
}

// ---- Today's tasks ----
const today = () => new Date().setHours(0, 0, 0, 0);
/** The Mac's rule for a task of the day: no weekly goal, no big goal and no goal file. */
const isDaily = (t) => !t.deleted && !t.goal && !t.week && !t.file;
const waiting = () => db.tasks.filter((t) => isDaily(t) && !t.done && !t.away).sort((a, b) => a.created - b.created);
const finished = () => db.tasks.filter((t) => isDaily(t) && t.done >= today() && !t.away).sort((a, b) => b.done - a.done);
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
  if (editing !== t.id) { li.append(h('button', { class: 'words', 'aria-label': `Change: ${t.text}`, onclick: () => { editing = t.id; drawTasks(); } }, t.text)); return li; }
  let gone = false;
  const end = () => { if (gone) return; gone = true; editing = null; const text = field.value.trim(); if (text && text !== t.text) change(t, { text }); else if (!text) remove(t); else drawTasks(); };
  const field = h('input', { type: 'text', value: t.text, 'aria-label': 'Task', enterkeyhint: 'done', autocomplete: 'off', maxlength: 500, onblur: end, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) field.blur(); if (e.key === 'Escape') { field.value = t.text; field.blur(); } } });
  li.append(field, h('button', { class: 'round small', 'aria-label': 'Delete task', onpointerdown: (e) => { e.preventDefault(); gone = true; editing = null; remove(t); } }, icon('trash', 18)));
  return li;
}
const rows = new Map(); // kept while nothing about them changes, so that a tap or the keyboard isn't lost in an update
function drawTasks() {
  const all = [...waiting(), ...finished()]; const seen = new Set();
  const lines = all.map((t) => {
    const key = `${t.updatedAt}|${editing === t.id}`; seen.add(t.id);
    const old = rows.get(t.id); // the words are not replaced while somebody writes in them
    if (old && (old.key === key || (editing === t.id && old.li.querySelector('input')))) return old.li;
    const li = row(t); rows.set(t.id, { key, li }); return li;
  });
  for (const id of rows.keys()) if (!seen.has(id)) rows.delete(id);
  // Row by row, because taking the row out in which somebody writes would close the keyboard.
  for (const li of [...list.children]) if (!lines.includes(li)) li.remove();
  lines.forEach((li, i) => { if (list.children[i] !== li) list.insertBefore(li, list.children[i] || null); });
  const field = editing && list.querySelector('input'); if (field && document.activeElement !== field) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); }
}

// ---- What needs a word ----
function drawHint() {
  const quiet = phase() !== 'idle' && line !== 'code';
  const about = line === 'code' ? { text: 'This phone is no longer connected to your Mac.', button: 'Connect Again', run: () => { reset(db.code); draw(); } }
    : !quiet && db.key && bell.permission() === 'ask' ? { text: 'Hear when a session is over, also with the phone locked.', button: 'Turn On', run: turnOn }
      : null;
  hint.replaceChildren(...(about ? [h('p', {}, about.text), h('button', { onclick: about.run }, about.button)] : []));
  hint.hidden = !about;
}
async function turnOn() {
  try { if (await bell.askPermission()) toast('A test is on its way'); } catch { toast('That did not work. Try again in a moment.'); }
  drawHint(); again?.();
}

// ---- Settings ----
let again = null;
const since = () => (line === 'off' ? 'No connection. Changes are sent later.' : db.syncedAt ? `Up to date since ${timeOf(db.syncedAt)}` : 'Not synced yet');
function settings() {
  const item = (title, text, ...right) => h('div', { class: 'item' }, h('div', {}, h('strong', {}, title), h('small', {}, text)), right);
  again = sheet('Settings', (close) => {
    const p = bell.permission();
    return [
      item('Notifications', { on: 'When a session or a break is over that you started here', ask: 'Off', no: 'Turned off. Open the iPhone’s Settings > Notifications > Ripen.', never: 'Add Ripen to the Home Screen first' }[p],
        p === 'ask' && h('button', { class: 'small', onclick: turnOn }, 'Turn On'), p === 'on' && h('button', { class: 'small', onclick: () => bell.signUp(true).then(bell.test).then(() => toast('A test is on its way'), () => toast('That did not work. Try again in a moment.')) }, 'Test')),
      item('Ring in Silent Mode', 'With a timer of the iPhone’s Clock', toggle(db.clock, 'Ring in Silent Mode', (on) => { if (on) { clockSheet(); return; } db.clock = false; save(); again(); })),
      item('Your Mac', since(), h('button', { class: 'small', onclick: () => { sync().then(() => again()); } }, 'Sync')),
      item('Code', 'For another phone or Mac', h('button', { class: 'small', onclick: codeSheet }, 'Show')),
      h('button', { class: 'big quiet', onclick: () => confirm('Disconnect this phone?', 'Your tasks and sessions stay on the Mac.', 'Disconnect', async () => { await bell.signOff().catch(() => {}); hangUp(); reset(db.code); draw(); }, 'Cancel') }, 'Disconnect'),
    ];
  });
}
const codeSheet = () => sheet('Your Code', () => [h('p', {}, 'Whoever has this code can read and change your tasks and sessions.'), h('p', { class: 'code' }, showCode(db.code)), big('Copy', () => navigator.clipboard.writeText(showCode(db.code)).then(() => toast('Copied')))]);
const clockSheet = () => sheet('Ring in Silent Mode', (close) => [
  h('p', {}, 'Ripen can start a timer in the iPhone’s Clock, which rings in Silent mode and in every Focus. It needs a small shortcut, which you make once:'),
  h('ol', {}, h('li', {}, 'Open the Shortcuts app and tap +.'), h('li', {}, 'Add the action Start Timer.'), h('li', {}, 'Tap its number, then choose Shortcut Input. Leave it on minutes.'), h('li', {}, 'Name the shortcut ', h('strong', {}, bell.SHORTCUT), '.')),
  h('p', {}, 'The Clock doesn’t know when you pause or give up, so stop its timer there.'),
  big('Turn On', () => { db.clock = true; save(); close(); toast('Your next session rings with the Clock'); }),
]);

// ---- Putting it together ----
function draw() {
  if (!db.code) { hangUp(); app.className = 'connect'; app.replaceChildren(connect(() => { draw(); })); return; }
  app.className = '';
  app.replaceChildren(
    h('header', { id: 'top' }, h('button', { class: 'round', 'aria-label': 'Settings', onclick: settings }, icon('gear'))),
    timer, hint,
    h('section', { id: 'tasks', 'aria-label': 'Today' }, h('h2', {}, 'Today'), h('div', { class: 'adding' }, icon('plus'), add), list));
  drawTimer(); drawTasks(); listen(); sync();
}

onClock((event) => {
  drawTimer();
  // Not for a session that ended while nobody was looking, and only where it was started.
  const s = state(); const ended = event === 'completed' ? s.completedAt : Date.now();
  if ((event === 'completed' || event === 'breakEnded') && db.running?.device === 'phone' && Date.now() - ended < 3000) bell.ring();
});
let signed = false;
onNews(({ any, line: to, synced, phones }) => {
  if (!db.code) return;
  if (any) { drawTimer(); drawTasks(); }
  if (to) drawHint();
  if (synced && (!signed || phones === 0)) { signed = true; drawHint(); bell.signUp(phones === 0).catch(() => {}); }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hangUp(); return; }
  if (!db.code) return;
  tick(); drawTimer(); drawTasks(); listen(); sync();
});
window.addEventListener('online', () => { listen(); sync(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
draw();
