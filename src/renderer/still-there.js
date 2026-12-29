// The question after each hour on a task: is the person still working on it? The
// main process decides when (`askedAt` in the engine's state) and ends the session
// five minutes later if nobody has answered.
import { cmd, h, sheet } from './ui.js';
import { app, elapsedMs } from './state.js';
import { fmtDur, fmtTime } from '../shared/stats.js';
import { subject } from '../shared/tasks.js';

const ANSWER = 5 * 60000; // as ANSWER_SEC in main/engine.js
let card = null; let shown = null;

/** Open or close the card, to match the state. */
export function askStill() {
  const e = app.s.engine; const at = e.phase === 'focus' ? e.askedAt : null;
  if (at === shown) return;
  shown = at;
  const old = card; card = null;
  old?.close();
  if (!at) return;
  const task = subject(e.taskId, app.s);
  const time = (t) => fmtTime(t, app.s.settings.hour24);
  let me = null;
  const answer = (yes) => { if (card === me) card = null; me.close(); cmd('answerStill', yes); };
  // Putting the card away means that somebody is there. No button has the keyboard at first: the person may still be typing in another app when this comes up.
  me = card = sheet('Still working on this?', () => [
    h('div', { class: 'link-page' }, h('b', {}, task?.text || 'Your session'), h('small', {}, `${fmtDur(elapsedMs(e) / 1000, ' ')} in this session`)),
    h('p', { class: 'prose' }, `Without an answer by ${time(at + ANSWER)}, the session stops and keeps the time up to ${time(at)}.`),
    h('footer', {}, h('button', { class: 'btn', onclick: () => answer(false) }, 'No, Stop'), h('button', { class: 'btn primary', onclick: () => answer(true) }, 'Yes, Keep Going'))],
  { width: 400, className: 'link-card', onClose: () => { if (card === me) { card = null; cmd('answerStill', true); } } });
}
