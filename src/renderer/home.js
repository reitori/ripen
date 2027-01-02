import { cmd, confirmSheet, h, icon, overlay, roundButton, segmented, sheet } from './ui.js';
import { activeTags, app, archivedTags, clock, elapsedMs, tagOf } from './state.js';
import { bigTime, digits } from './digits.js';
import { silence } from './audio.js';
import { NOISES } from '../shared/noises.js';
import { TAG_COLORS } from '../shared/colors.js';
import { fmtClock, fmtDur, fmtTime } from '../shared/stats.js';
import { drawLive, lookOf, nameOf, pieceImg, rareLabel } from './pieces.js';
import { tasksButton } from './tasks.js';
import { clockArt, endings, hiking, one, quotes, tagColor, word } from './theme.js';
import { isDaily, subject } from '../shared/tasks.js';
import { Journey } from '../shared/trail/journey.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const PRESETS = [15, 25, 30, 45, 60, 90, 120, 180];
let quote = { key: null, text: '' };
let draft = { id: null, note: '' };
let shown = '';
let big = ''; let swapAt = 0; // what the large digits show, 'time' or 'timer', and when that changed

export const saveDraft = () => {
  if (draft.id && draft.note !== draft.saved) { draft.saved = draft.note; cmd('note', { id: draft.id, note: draft.note }); }
};

export function primaryAction() {
  const e = app.s.engine;
  silence();
  if (e.phase === 'idle' && journey) return journey.box.querySelector('#main').click();
  if (e.phase === 'idle') return cmd('start', {});
  if (e.phase === 'done') { saveDraft(); return cmd('startBreak'); }
  if (e.phase === 'break') return cmd('skipBreak');
  return cmd(e.pausedAt ? 'resume' : 'pause');
}

export function askGiveUp() {
  const e = app.s.engine;
  const early = elapsedMs() / 1000 < app.s.minSaveSec;
  if (e.mode === 'stopwatch' || e.extending) {
    if (early && !e.extending) confirmSheet('Stop now?', `Sessions under five minutes are not saved.${app.s.tasks.some((t) => t.id === e.taskId) ? ' The time still counts for your task.' : ''}`, 'Stop', () => cmd('giveUp'), { cancel: 'Keep Going' });
    else cmd('finish');
    return;
  }
  confirmSheet('Give up this session?', early
    ? `You are under five minutes in, so nothing will be added to your ${word('heap', 'pile')}.`
    : word('giveUp', `It will be kept as a yellow ${one()}, with the time you focused.`), 'Give Up', () => cmd('giveUp'), { cancel: 'Keep Going' });
}

function dots() {
  const { cyclePos, phase, extending } = app.s.engine;
  const n = app.s.settings.cycle;
  const finished = cyclePos === 0 ? 0 : (phase === 'focus' && !extending ? cyclePos % n : ((cyclePos - 1) % n) + 1);
  return h('div', { class: 'dots', role: 'img', 'aria-label': `${finished} of ${n} in this cycle`, title: `${finished} of ${n} before a long break` },
    Array.from({ length: n }, (_, i) => h('i', { class: i < finished ? 'on' : i === finished && phase === 'focus' && !extending ? 'now' : '' })));
}

function tagPill(id, extra) {
  const t = tagOf(id);
  return h('span', { class: 'pill' }, h('i', { class: 'swatch', style: { background: t.color } }), t.name, extra && h('small', { title: extra }, extra));
}

function doneCard(e, hiking = false) {
  const s = app.s.sessions.find((x) => x.id === e.sessionId);
  if (draft.id !== e.sessionId || (draft.note === draft.saved && s && draft.note !== s.note)) draft = { id: e.sessionId, note: s?.note || '', saved: s?.note || '' };
  if (quote.key !== `done${e.completedAt}`) quote = { key: `done${e.completedAt}`, text: pick(endings()), at: Date.now() };
  const look = s && lookOf(s);
  const [name, second] = (look && nameOf(look)) || [];
  return h('div', { class: hiking ? 'trail-log' : `done-card glass${name ? ' named' : ''}${look?.rare ? ' found' : ''}` },
    !hiking && pieceImg('done', name ? 200 : 78, look), h('h2', {}, hiking ? 'Hike complete' : name || word('doneTitle', 'Focus complete')),
    e.unanswered ? h('p', {}, `Stopped at ${fmtTime(e.completedAt, app.s.settings.hour24)}, because nobody answered. Keep Going counts the time since then.`) : !hiking && h('p', {}, (name && second) || quote.text),
    look?.rare && h('span', { class: 'rare' }, rareLabel(look)),
    tagPill(e.tagId, s ? fmtDur(s.focusSec, ' ') : ''),
    s && h('textarea', { id: 'done-note', placeholder: 'What did you work on?', 'aria-label': 'Focus note', maxlength: 4000, value: draft.note, oninput: (x) => { draft.note = x.target.value; }, onchange: saveDraft }),
    h('div', { class: 'row' },
      h('button', { class: 'btn', title: 'Time since the bell is included', onclick: () => { silence(); saveDraft(); cmd('extend'); } }, 'Keep Going', h('span', { id: 'extra' })),
      h('button', { class: 'btn quiet', onclick: () => { silence(); saveDraft(); cmd('skipBreak'); } }, 'Skip Break')));
}

let journey;
export function showTrail(active) {
  if (!journey || journey.walk.active === active) return;
  journey.walk.active = active;
  journey.walk.paint();
}
const trailTime = () => {
  const c = clock();
  return (c.plus ? '+' : '') + fmtClock(c.sec);
};

function trailHome(e, st, label, tools) {
  journey ??= new Journey(h);
  const tasks = app.s.tasks.filter(t => isDaily(t) && !t.done && !t.deleted);
  const start = async ({ text, ...options }) => {
    const taskId = text ? tasks.find(t => t.text === text)?.id ?? await cmd('saveTask', { text }) : null;
    if (app.s.engine.phase === 'idle') await cmd('start', { ...options, taskId });
  };
  const tag = e.phase === 'idle' ? tagOf(st.lastTagId).name : subject(e.taskId, app.s)?.text || tagOf(e.tagId).name;
  const done = e.phase === 'done' && h('div', { class: 'trail-end' }, doneCard(e, true),
    h('button', { class: 'trail-action', id: 'main', onclick: primaryAction }, label));
  return journey.draw({
    state: e, time: trailTime(), elapsed: elapsedMs() / 1000, minutes: st.lastMinutes, mode: st.lastMode,
    tagId: st.lastTagId, tags: activeTags(), tasks, tag: e.phase !== 'break' && tag, label, start, primary: primaryAction,
    finish: e.phase !== 'idle' && !done && tools.firstElementChild, done,
  });
}

export function drawHome(go) {
  const { engine: e, settings: st, nextBreak } = app.s;
  const ui = document.getElementById('home-ui');
  const had = document.activeElement?.id === 'done-note' ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const run = e.phase === 'focus';
  // Without a session the time of day is large and the length of the next one small. With one, they change places.
  const kind = e.phase === 'idle' ? 'time' : 'timer'; if (big && big !== kind) swapAt = Date.now(); big = kind; const swapped = Date.now() - swapAt < 800;
  const label = { idle: 'Start Focus', done: nextBreak === 'long' ? 'Start Long Break' : 'Start Break', break: 'Skip Break', focus: e.pausedAt ? 'Resume' : 'Pause' }[e.phase];
  if (run && !e.extending && quote.key !== e.sessionId) quote = { key: e.sessionId, text: pick(quotes()), at: Date.now(), fresh: Date.now() - e.startedAt < 4000 };
  const noise = NOISES.find(([id]) => id === st.noise);
  const tools = h('div', { class: 'tools' },
    run && roundButton(e.mode === 'stopwatch' || e.extending ? 'stop' : 'flag', e.mode === 'stopwatch' || e.extending ? 'Finish' : 'Give up', askGiveUp),
    e.phase === 'break' && roundButton(e.pausedAt ? 'play' : 'pause', e.pausedAt ? 'Resume break' : 'Pause break', () => cmd(e.pausedAt ? 'resume' : 'pause')),
    roundButton('noise', `White noise: ${noise[1]}`, noiseSheet, st.noise === 'off' ? '' : 'on'));

  ui.parentElement.classList.toggle('hiking', hiking());
  if (!hiking() && journey) { journey.destroy(); journey = null; }
  const controls = hiking() ? [trailHome(e, st, label, tools), tools] : [
    run && !e.extending && quote.fresh && h('p', { class: 'quote' }, quote.text),
    e.phase === 'done' ? doneCard(e) : [
      h('div', { class: `clock-area${swapped ? ' swapped' : ''}` }, e.phase === 'idle' ? h('button', { class: 'time-now length', id: 'length', title: 'Choose your time', onclick: () => { timeSheet(); } }, icon('alarm', 12), h('span')) : h('time', { class: 'time-now', id: 'now' }), h('button', { id: 'clock', disabled: false, 'aria-label': 'Time', title: e.phase === 'idle' ? 'Choose your time' : null, onclick: () => { timeSheet(); } })),
      h('div', { class: 'under' },
        e.phase === 'idle' && !st.focusTimeSet && h('button', { class: 'bubble', onclick: timeSheet }, 'Choose Your Time'),
        e.phase === 'idle' && st.focusTimeSet && h('button', { class: 'tag-label', title: 'Choose a tag', onclick: tagOverlay }, tagOf(st.lastTagId).name, icon('right', 14)),
        run && tagPill(e.tagId, e.extending ? 'Extra time' : e.pausedAt ? 'Paused' : subject(e.taskId, app.s)?.text),
        e.phase === 'break' && h('span', { class: 'pill' }, h('i', { class: 'swatch', style: { background: 'var(--calm)' } }), e.breakKind === 'long' ? 'Long Break' : 'Short Break'),
        e.phase !== 'idle' && dots(), tools),
    ],
    h('button', { class: 'main-button', id: 'main', onclick: primaryAction }, label),
  ];
  ui.replaceChildren(...[
    ...controls,
    roundButton('gear', 'Settings', () => go('settings'), 'edge w'), roundButton('calendar', 'Calendar', () => go('calendar'), 'edge e'),
    roundButton('book', 'Logbook and skill tree', () => go('rating'), 'edge n'), roundButton('chart', 'Summary', () => go('summary'), 'edge s'), tasksButton(),
  ].flat().filter(Boolean));
  // The page is drawn again whenever something changes. What came in with a movement goes on from where it was, instead of coming in again.
  for (const el of ui.querySelectorAll('.quote, .done-card, .swapped')) for (const a of el.getAnimations({ subtree: true })) a.currentTime = Date.now() - (el.matches('.swapped') ? swapAt : quote.at);
  shown = '';
  tickHome();
  if (had) { const t = document.getElementById('done-note'); t?.focus(); t?.setSelectionRange(...had); }
}

// A theme can ask for its artwork to grow around the clock while you focus.
let liveKey = '';
function tickLive(e) {
  const cv = document.getElementById('live');
  const art = clockArt();
  const show = !!art && e.phase === 'focus';
  cv.hidden = !show;
  if (!show) { liveKey = ''; return; }
  const sec = elapsedMs(e) / 1000;
  const progress = Math.min(1, sec / (e.plannedSec || 1500));
  const size = Math.round(Math.min(innerWidth * 0.62, innerHeight * 0.62) * (art.size || 1));
  const key = `${e.sessionId}|${Math.floor(progress * 300)}|${size}|${devicePixelRatio}`;
  if (key === liveKey) return;
  liveKey = key;
  cv.style.opacity = art.opacity ?? 1;
  drawLive(cv, { id: e.sessionId, at: e.startedAt, progress, minutes: sec / 60 }, size);
}
export const clearLive = () => { liveKey = ''; };

export function tickHome() {
  const e = app.s.engine;
  if (journey) document.getElementById('live').hidden = true;
  else tickLive(e);
  const extra = document.getElementById('extra');
  const since = (Date.now() - e.completedAt) / 1000;
  if (extra) extra.textContent = since >= 60 ? `+${fmtDur(since)}` : '';
  if (journey) { journey.tick(trailTime(), elapsedMs() / 1000); return; }
  const at = document.getElementById('clock');
  if (!at) return;
  const { hour24, lastMode, lastMinutes } = app.s.settings;
  const time = fmtTime(Date.now(), hour24);
  if (e.phase === 'idle') {
    const key = `${time}|${lastMode}|${lastMinutes}`;
    if (key === shown) return;
    shown = key;
    at.replaceChildren(bigTime(Date.now(), hour24));
    document.querySelector('#length span').textContent = lastMode === 'stopwatch' ? 'Stopwatch' : fmtClock(lastMinutes * 60);
    return;
  }
  const now = document.getElementById('now');
  if (now.textContent !== time) now.textContent = time;
  const c = clock();
  const key = `${c.sec}${c.plus}${e.phase}${!!e.pausedAt}`;
  if (key === shown) return;
  shown = key;
  at.replaceChildren(digits(c, `${e.pausedAt ? 'paused' : ''} ${e.phase === 'break' ? 'break' : ''}`));
}

// ---- How long -------------------------------------------------------------
let live = null;
export function timeSheet() {
  if (app.s.engine.phase !== 'idle') return;
  live = sheet('Choose Your Time', (me) => {
    const st = app.s.settings;
    const tag = tagOf(st.lastTagId);
    const big = h('div', { class: 'big-time' });
    const range = h('input', { type: 'range', min: 5, max: 180, step: 5, 'aria-label': 'Minutes' });
    const show = (m) => { big.replaceChildren(String(m), h('small', {}, 'min')); range.style.setProperty('--fill', `${((Math.max(5, m) - 5) / 175) * 100}%`); };
    range.value = st.lastMinutes; show(st.lastMinutes);
    range.addEventListener('input', () => show(+range.value));
    range.addEventListener('change', () => cmd('setMinutes', +range.value));
    return [h('div', { class: 'time-side' },
      segmented([['countdown', 'Timer'], ['stopwatch', 'Stopwatch']], st.lastMode, (m) => cmd('settings', { lastMode: m }), 'Kind of session'),
      st.lastMode === 'countdown' ? [big, range, h('div', { class: 'presets' }, PRESETS.map((m) => h('button', { class: m === st.lastMinutes ? 'on' : '', 'aria-label': `${m} minutes`, onclick: () => cmd('setMinutes', m) }, m))), h('p', { class: 'empty' }, `Saved for ${tag.name}.`)]
        : [h('div', { class: 'big-time' }, '00:00'), h('p', { class: 'empty' }, 'Counts up until you finish, for up to three hours.')]),
    h('footer', {}, h('button', { class: 'btn', onclick: () => me.close() }, 'Done'),
      h('button', { class: 'btn primary', onclick: () => { me.close(); cmd('start', {}); } }, 'Start Focus'))];
  }, { width: 390, onClose: () => { live = null; if (!app.s.settings.focusTimeSet) cmd('settings', { focusTimeSet: true }); } });
}

// ---- What to focus on: a list over the whole window -----------------------
let search = '';
let editing = false;
export function tagOverlay() {
  if (app.s.engine.phase !== 'idle') return;
  search = ''; editing = false;
  live = overlay('Tags', (me) => {
    const st = app.s.settings;
    let dragged = null;
    const match = (t) => !search || t.name.toLowerCase().includes(search.toLowerCase());
    const shown = [...activeTags(), ...(editing ? archivedTags() : [])].filter(match);
    const pill = (t) => h('button', {
      class: `tag-pill${t.id === st.lastTagId && !editing ? ' on' : ''}${t.archived ? ' archived' : ''}${editing ? ' editing' : ''}`, draggable: editing && !search && !t.archived,
      'aria-pressed': editing ? null : String(t.id === st.lastTagId), 'aria-label': editing ? `Edit ${t.name}` : null,
      onclick: () => { if (editing) tagSheet(t); else { cmd('pickTag', t.id); me.close(); } },
      oncontextmenu: () => tagSheet(t),
      ondragstart: (e) => { dragged = t.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.name); },
      ondragover: (e) => { if (dragged && dragged !== t.id && !t.archived) { e.preventDefault(); e.currentTarget.classList.add('over'); } },
      ondragleave: (e) => e.currentTarget.classList.remove('over'),
      ondrop: (e) => { e.preventDefault(); if (!dragged) return; const ids = activeTags().map((x) => x.id).filter((x) => x !== dragged); ids.splice(ids.indexOf(t.id), 0, dragged); cmd('orderTags', ids); },
    }, h('i', { style: { background: t.color } }), h('span', {}, h('b', {}, t.name), h('small', {}, t.archived ? 'Archived' : fmtClock((t.minutes || 25) * 60))), editing && icon(t.archived ? 'pencil' : 'grip', 17));
    const box = st.tagSearch && h('input', { type: 'search', class: 'tag-search', placeholder: 'Search tags', 'aria-label': 'Search tags', value: search, oninput: () => { search = box.value; me.redraw(); const x = document.querySelector('.tag-search'); x.focus(); x.setSelectionRange(search.length, search.length); } });
    return [h('div', { class: 'tag-pills', 'data-scroll': '' }, box, editing && h('p', { class: 'hint' }, 'Click a tag to change it, or drag to sort.'), shown.map(pill), !shown.length && h('p', { class: 'hint' }, 'No tag with that name.')),
      h('div', { class: 'tag-tools' }, h('button', { 'aria-label': 'New tag', title: 'New tag', onclick: () => tagSheet({ name: search }) }, icon('plus', 19)),
        h('button', { class: editing ? 'on' : '', 'aria-label': editing ? 'Done editing' : 'Edit tags', title: editing ? 'Done' : 'Edit tags', onclick: () => { editing = !editing; me.redraw(); } }, icon(editing ? 'check' : 'more', 19)))];
  }, { onClose: () => { live = null; } });
}
/** Draw the open chooser again when something that it shows has changed. The state also comes for other reasons, such as another app in front, many times in a row. */
let chooserSaw = '';
export function refreshChooser() {
  if (live && document.activeElement?.matches('#layer input')) return;
  const now = JSON.stringify([app.s.tags, app.s.settings, app.s.themeStamp]);
  if (live && now !== chooserSaw) live.redraw();
  chooserSaw = now;
}

export function tagSheet(tag) {
  const isNew = !tag.id;
  const raw = isNew ? {} : app.s.tags.find((t) => t.id === tag.id);
  const t = { name: '', minutes: 25, color: TAG_COLORS[app.s.tags.length % TAG_COLORS.length], ...tag, ...raw };
  if (isNew) t.name = tag.name || '';
  let error = '';
  sheet(isNew ? 'New Tag' : 'Edit Tag', (me) => {
    const name = h('input', { type: 'text', maxlength: 40, value: t.name, autofocus: true, placeholder: 'For example, Writing', oninput: () => { t.name = name.value; }, onkeydown: (e) => { if (e.key === 'Enter') save(); } });
    const mins = h('input', { type: 'number', min: 5, max: 180, step: 5, value: t.minutes ?? 25, oninput: () => { t.minutes = +mins.value; } });
    const save = async (extra = {}) => {
      const r = await window.ripen.cmd('saveTag', { id: t.id, name: t.name, color: t.color, minutes: t.minutes, archived: t.archived, ...extra });
      if (r.error) { error = r.error; me.redraw(); return; }
      me.close();
      if (isNew) cmd('pickTag', r.value);
    };
    return [h('label', { class: 'field' }, h('span', {}, 'Name'), name),
      h('div', { class: 'field' }, h('span', {}, 'Color'), h('div', { class: 'colors', role: 'radiogroup', 'aria-label': 'Color' }, TAG_COLORS.map((c, i) => h('button', { class: c === t.color ? 'on' : '', role: 'radio', 'aria-checked': String(c === t.color), 'aria-label': `Color ${i + 1}`, style: { background: tagColor(c) }, onclick: () => { t.color = c; me.redraw(); } })))),
      h('label', { class: 'field' }, h('span', {}, 'Focus time for this tag, in minutes'), mins), error && h('p', { class: 'error', role: 'alert' }, error),
      h('footer', {}, !isNew && h('button', { class: 'btn quiet', onclick: () => { me.close(); confirmSheet(`Delete ${t.name}?`, 'Its past records stay in your calendar and summary.', 'Delete', () => cmd('deleteTag', t.id)); } }, 'Delete'),
        !isNew && h('button', { class: 'btn quiet push', onclick: () => save({ archived: !t.archived }) }, t.archived ? 'Unarchive' : 'Archive'),
        h('button', { class: 'btn primary', onclick: () => save() }, 'Save'))];
  }, { width: 390 });
}
export function noiseSheet() {
  sheet('White Noise', (me) => {
    const st = app.s.settings;
    const vol = h('input', { type: 'range', min: 0, max: 100, value: Math.round(st.noiseVolume * 100), 'aria-label': 'Volume', style: { '--fill': `${st.noiseVolume * 100}%` }, oninput: () => { vol.style.setProperty('--fill', `${vol.value}%`); app.s.settings.noiseVolume = vol.value / 100; preview.change?.(); }, onchange: () => cmd('settings', { noiseVolume: vol.value / 100 }) });
    return [h('div', { class: 'noises' }, NOISES.map(([id, name]) => h('button', { class: st.noise === id ? 'on' : '', 'aria-pressed': String(st.noise === id), onclick: async () => { await cmd('settings', { noise: id }); me.redraw(); } }, name))),
      h('span', { class: 'label' }, 'Volume'), vol, h('p', { class: 'empty' }, app.s.engine.phase === 'focus' ? 'Pauses when you pause.' : 'Plays while you focus. You are hearing a preview.')];
  }, { width: 440, onClose: () => { preview.on = false; preview.change?.(); } });
  preview.on = true; preview.change?.();
}
/** While the noise sheet is open, the chosen sound plays even without a session. */
export const preview = { on: false, change: null };
