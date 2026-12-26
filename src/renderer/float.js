import { cmd, h, icon } from './ui.js';
import { app, clock, elapsedMs, tagOf } from './state.js';
import { digits } from './digits.js';
import { followTheme } from './follow-theme.js';
import { onSystemChange } from './theme.js';

function draw() {
  const e = app.s.engine;
  const on = ['focus', 'break'].includes(e.phase);
  const [name, label, run] = !on ? (e.phase === 'done' ? ['play', 'Start break', 'startBreak'] : ['play', 'Start focus', 'start'])
    : e.pausedAt ? ['play', 'Resume', 'resume'] : ['pause', 'Pause', 'pause'];
  const c = clock();
  document.body.replaceChildren(h('div', { class: 'float-box' },
    h('i', { class: 'swatch', style: { background: e.phase === 'break' ? 'var(--calm)' : tagOf(on ? e.tagId : app.s.settings.lastTagId).color } }),
    digits(c, `${e.pausedAt && on ? 'paused' : ''} ${e.phase === 'break' ? 'break' : ''}`),
    h('button', { class: 'round', 'aria-label': label, title: label, onclick: () => cmd(run, run === 'start' ? {} : undefined) }, icon(name, 14))));
}
let last = '';
let timer;
/** Draw, then wait for the next second, or for the next change when the clock is still. */
function tick() {
  clearTimeout(timer);
  const c = clock(); const k = `${c.sec}${c.plus}`;
  if (k !== last) { last = k; draw(); }
  const e = app.s.engine;
  if (['focus', 'break'].includes(e.phase) && !e.pausedAt) timer = setTimeout(tick, 1008 - (elapsedMs(e) % 1000));
}
const update = async (s) => { app.s = s; await followTheme(); last = ''; tick(); };
window.ripen.on('state', update);
onSystemChange(() => update(app.s));
await update(await window.ripen.get());
