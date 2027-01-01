// Starting a session: from the button under the clock, or for a task or a habit from its row. The Mac then counts the
// time for that one. How much it is so far is only on the Mac.
import { db, save, useClock } from './db.js';
import { h, icon, sheet } from './ui.js';
import { act, phase, say, state, tooShort, working } from './clock.js';
import * as bell from './bell.js';
import { shade } from './ripen/look.js';

const types = () => db.tags.filter((t) => !t.deleted && !t.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
export const swatch = (t) => h('i', { class: 'swatch', style: { background: t ? shade(t.color) : 'var(--dim)' } });
export const chosen = () => { const all = types(); return all.find((t) => t.id === (db.tagId ?? db.settings?.lastTagId)) || all[0]; };
export const minutes = () => db.minutes ?? db.settings?.lastMinutes ?? 25;
export const big = (text, run, extra = '') => h('button', { class: `big ${extra}`, onclick: run }, text);

/** Ring once, and only for a session that this phone started. */
export function begin(what, ...args) {
  bell.warmUp();
  act(what, ...args);
  const s = state();
  if (useClock() && s.mode === 'countdown') bell.startClock((s.phase === 'break' ? s.breakSec : s.plannedSec) / 60);
}
export const start = (over) => begin('start', { tagId: chosen()?.id ?? null, minutes: minutes(), mode: db.mode, ...over });

// ---- What to choose ----
const PRESETS = [15, 25, 30, 45, 60, 90, 120, 180];
/** `then` is what comes after a choice. */
export const timeSheet = (then) => sheet('How Long?', (close) => h('div', { class: 'grid' },
  PRESETS.map((m) => h('button', { class: `tile${m === minutes() ? ' on' : ''}`, onclick: () => { db.minutes = m; if (!then) db.mode = 'countdown'; save(); close(); say('chosen'); then?.(); } }, `${m} min`))));
export const typeSheet = (then) => sheet('Session Type', (close) => h('div', { class: 'choices' },
  types().map((t) => h('button', { class: t === chosen() ? 'on' : '', onclick: () => { db.tagId = t.id; save(); close(); say('chosen'); then?.(); } }, swatch(t), h('span', {}, t.name), t === chosen() && icon('check')))));
export const typePill = (then) => { const t = chosen(); return h('button', { class: 'pill', onclick: () => typeSheet(then), 'aria-label': `Session type: ${t?.name || 'none'}` }, swatch(t), t?.name || 'Focus', icon('down', 16)); };

// ---- For a task or a habit ----
function startSheet(id, name) {
  const again = () => startSheet(id, name);
  sheet(name, (close) => {
    const go = (mode) => () => { close(); if (phase() === 'focus') act('finish'); start({ mode, taskId: id }); scrollTo({ top: 0, behavior: 'smooth' }); };
    const s = state(); const open = s.mode === 'stopwatch' || s.extending;
    return [
      phase() === 'focus' && h('p', {}, `The session that is running ends here${tooShort() && !s.extending ? '. It is under five minutes, so it is not saved.' : open ? ' and is saved.' : ' and is kept as given up.'}`),
      h('div', { class: 'row' }, typePill(again), h('button', { class: 'pill', 'aria-label': `Length of the timer: ${minutes()} minutes`, onclick: () => timeSheet(again) }, `${minutes()} min`, icon('down', 16))),
      big('Start Timer', go('countdown')), big('Start Stopwatch', go('stopwatch'), 'quiet'),
    ];
  });
}
/** At the end of a row: starts a session for it, or says that it is what the clock is running for. */
export const rowEnd = (id, name) => (working(id) ? h('span', { class: 'now' }, 'Now') : h('button', { class: 'round small', 'aria-label': `Start a session for ${name}`, onclick: () => startSheet(id, name) }, icon('play', 17)));
