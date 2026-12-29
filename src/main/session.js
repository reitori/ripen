// What goes on around a session: the bell, the notices, the question after an hour, Do Not Disturb, and staying awake for the end.
import { app, powerSaveBlocker, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isFind } from '../shared/finds.js';
import { fmtTime } from '../shared/stats.js';
import { subject } from '../shared/tasks.js';
import { bus, canQuiet, changed, focusing, inState, isMac, isWin, my, send, settings } from './core.js';
import { ANSWER_SEC, Engine, MIN_SAVE_SEC } from './engine.js';
import { ringsHere, savedAt, watchHands } from './iphone.js';
import { letLinksGo } from './links.js';
import { currentTheme, rotate } from './looks.js';
import { shut } from './morning.js';
import { notify } from './notices.js';
import { NAME as QUIET_SHORTCUT } from './quiet.js';
import { queueSync } from './sync.js';
import { frontApp, isHome, returnTo } from './system.js';
import { lower, showMain } from './windows.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let awake = null; // set while the Mac must not let Ripen sleep

export function startEngine() {
  my.engine = new Engine({
    newId: randomUUID, getSettings: settings, saved: my.store.data.engine,
    onSave(s) {
      const live = my.store.data.sessions.filter((x) => !x.deleted);
      // Decided once. Keep Going saves the same session again, and that keeps what it has.
      if (!live.some((x) => x.id === s.id) && isFind(s, live)) s.rare = true;
      my.store.upsertSession(s, savedAt()); queueSync();
    },
    onDrop({ taskId, sec }) {
      const task = my.store.data.tasks.find((t) => t.id === taskId && !t.deleted);
      if (task) my.store.upsertTask({ id: taskId, extraSec: (task.extraSec || 0) + sec });
    },
    onEvent: onEngine,
  });
  watchHands(my.engine);
}
function onEngine(event, info) {
  quietNow();
  if (!focusing() && !shut()) letLinksGo();
  if (event === 'completed') {
    const rare = my.store.data.sessions.find((s) => s.id === my.engine.s.sessionId)?.rare;
    notify(currentTheme().words.doneTitle || 'Focus complete', `${rare ? 'You found something rare. ' : ''}Time for a ${info.kind} break.`);
    if (ringsHere()) send('bell', { kind: 'focus' });
    if (settings().alarm && ringsHere()) showMain();
    else if (isMac) app.dock?.bounce('informational');
    else if (isWin && !my.win?.isFocused()) my.win?.flashFrame(true); // its button in the taskbar lights up
  }
  if (event === 'breakEnded') {
    notify('Break is over', currentTheme().words.breakOver || `Ready for the next ${currentTheme().pieces.one}?`);
    if (ringsHere()) { send('bell', { kind: 'break' }); if (settings().alarm) showMain(); }
  }
  if (event === 'ask') askStill();
  if (event === 'unanswered') notify('Your session has stopped', `No answer for ${ANSWER_SEC / 60} minutes, so it ended at ${fmtTime(my.engine.s.completedAt, settings().hour24)}. Keep Going brings it back.`);
  if (my.raised && event === 'started') lower();
  // Only a countdown has a bell that must ring on time.
  const timed = focusing() && my.engine.s.mode === 'countdown' && !my.engine.s.extending;
  if (timed && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!timed && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
  changed();
  schedule();
  rotate();
}
/** After an hour on a task: is the person still working on it? The card for it is drawn from `askedAt`. */
let askedOver = null; // set while Ripen came forward to ask: { app }, the one that was in front
async function askStill() {
  const task = subject(my.engine.s.taskId, my.store.data);
  // OPEN QUESTION: the question makes no sound. Should the alarm of the theme play once with it? Then send('bell') here.
  notify('Are you still working on this?', `${task ? `${task.text}\n` : ''}Without an answer by ${fmtTime(my.engine.s.askedAt + ANSWER_SEC * 1000, settings().hour24)}, the session stops.`);
  if (my.win?.isFocused() && my.win.isVisible()) { askedOver = null; return; }
  const front = await frontApp().catch(() => null);
  if (!my.engine.s.askedAt) return;
  askedOver = { app: isHome(front) ? null : front };
  showMain();
}
/** The answer to the hourly question. Whoever goes on gets back to the app they were in. */
export function answerStill(yes) {
  const from = askedOver; askedOver = null;
  if (!my.engine.s.askedAt) return;
  my.engine.answer(yes);
  if (!yes || !from) return;
  if (my.desk) lower();
  if (from.app) returnTo(from.app);
}
/** Look at the clock on each second while it runs. When it stands still, nothing needs to wake up. */
let beat;
export function schedule() {
  clearTimeout(beat);
  if (!['focus', 'break'].includes(my.engine.s.phase) || my.engine.s.pausedAt) return;
  beat = setTimeout(() => { my.engine.tick(); bus.emit('tick'); schedule(); }, 1005 - (my.engine.elapsedMs() % 1000));
}

// ---- Do Not Disturb -----------------------------------------------------
export function quietNow() { my.quiet.want(canQuiet && settings().quiet && my.engine.s.phase === 'focus'); }
/** Open the shortcut in Shortcuts, where the person presses Add Shortcut, and wait for it to appear. */
let waiting;
export async function addQuietShortcut() {
  const file = path.join(app.getPath('userData'), `${QUIET_SHORTCUT}.shortcut`);
  fs.writeFileSync(file, fs.readFileSync(path.join(here, 'shortcut/focus.shortcut')));
  const failed = await shell.openPath(file);
  if (failed) throw new Error(failed);
  clearInterval(waiting);
  const until = Date.now() + 5 * 60000;
  waiting = setInterval(async () => {
    const found = await my.quiet.look();
    if (!found && Date.now() < until) return;
    clearInterval(waiting);
    if (found) { send('say', 'Do Not Disturb now turns on when you focus, and off when you finish.'); my.quiet.wanted = false; quietNow(); }
  }, 2000);
}

inState(() => ({ engine: my.engine.s, nextBreak: my.engine.nextBreakKind(), minSaveSec: MIN_SAVE_SEC, quiet: canQuiet ? my.quiet.state : null }));
