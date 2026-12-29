// The menu bar: Ripen's icon with its menu, and the menus of the app.
import { app, Menu, nativeImage, Tray } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOISES } from '../shared/noises.js';
import { fmtClock } from '../shared/stats.js';
import { commands } from './commands/index.js';
import { bus, canDesk, isMac, isWin, liveTags, my, send, settings, tagName } from './core.js';
import { notify } from './notices.js';
import { hotkey, hotkeyTaken, showMain } from './windows.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PRESETS = [15, 25, 30, 45, 60, 90];
let tray;
const act = (name, arg) => () => { commands[name](arg); };
function remaining() {
  const s = my.engine.s;
  const sec = my.engine.elapsedMs() / 1000;
  if (s.phase === 'focus' && s.extending) return `+${fmtClock(sec - s.plannedSec)}`;
  if (s.phase === 'focus' && s.mode === 'stopwatch') return fmtClock(sec);
  return fmtClock(Math.ceil(my.engine.limitSec() - sec));
}
function recentTags() {
  const seen = [];
  for (const s of [...my.store.data.sessions].filter((x) => !x.deleted).sort((a, b) => b.start - a.start)) {
    if (!seen.includes(s.tagId)) seen.push(s.tagId);
    if (seen.length >= 5) break;
  }
  const live = liveTags().filter((t) => !t.archived);
  return [...new Set([...seen, ...live.map((t) => t.id)])].map((id) => live.find((t) => t.id === id)).filter(Boolean).slice(0, 5);
}
function trayItems() {
  const { phase, pausedAt, mode, extending, tagId } = my.engine.s;
  const st = settings();
  const noise = { label: 'White Noise', submenu: NOISES.map(([id, label]) => ({ label, type: 'radio', checked: st.noise === id, click: act('settings', { noise: id }) })) };
  const tail = [
    { type: 'separator' }, noise,
    { label: 'Floating Timer', type: 'checkbox', checked: st.floatingTimer, click: act('settings', { floatingTimer: !st.floatingTimer }) },
    ...(canDesk ? [{ label: 'Use Ripen as My Desktop', type: 'checkbox', checked: st.desktop, click: act('settings', { desktop: !st.desktop }) }] : []),
    { type: 'separator' }, { label: 'Open Ripen', click: showMain, ...(hotkey && !hotkeyTaken ? { accelerator: hotkey, registerAccelerator: false } : {}) }, { label: 'Quit Ripen', click: () => app.quit() },
  ];
  if (phase === 'focus') {
    return [
      { label: `${tagName(tagId)}${pausedAt ? ' (paused)' : ''}`, enabled: false },
      pausedAt ? { label: 'Resume', click: act('resume') } : { label: 'Pause', click: act('pause') },
      mode === 'stopwatch' || extending ? { label: 'Finish', click: act('finish') } : { label: 'Give Up', click: act('giveUp') }, ...tail,
    ];
  }
  if (phase === 'break') {
    return [
      { label: my.engine.s.breakKind === 'long' ? 'Long Break' : 'Short Break', enabled: false }, { label: 'Skip Break', click: act('skipBreak') },
      pausedAt ? { label: 'Resume', click: act('resume') } : { label: 'Pause', click: act('pause') }, ...tail,
    ];
  }
  const done = phase === 'done' ? [
    { label: `Start ${my.engine.nextBreakKind() === 'long' ? 'Long' : 'Short'} Break`, click: act('startBreak') },
    { label: 'Skip Break', click: act('skipBreak') }, { label: 'Keep Going', click: act('extend') }, { type: 'separator' }] : [];
  const tag = my.store.data.tags.find((t) => t.id === st.lastTagId && !t.deleted);
  return [
    ...done,
    { label: `Start Focus: ${tag?.name || 'Focus'}, ${st.lastMode === 'stopwatch' ? 'stopwatch' : `${st.lastMinutes} min`}`, click: act('start', {}) },
    { label: 'Duration', submenu: PRESETS.map((m) => ({ label: `${m} min`, type: 'radio', checked: st.lastMode === 'countdown' && st.lastMinutes === m, click: act('setMinutes', m) })) },
    { label: 'Start Stopwatch', click: act('start', { mode: 'stopwatch' }) },
    { type: 'separator' }, { label: 'Recent Tasks', enabled: false },
    ...recentTags().map((t) => ({ label: `${t.name}, ${t.minutes || 25} min`, click: act('start', { tagId: t.id, minutes: t.minutes || 25, mode: 'countdown' }) })), ...tail,
  ];
}
function refreshTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate(trayItems()));
  trayTitle();
}
let shownTitle = '';
function trayTitle() {
  if (!tray || !(isMac || isWin)) return;
  const on = ['focus', 'break'].includes(my.engine.s.phase);
  const title = on ? ` ${remaining()}${my.engine.s.pausedAt ? ' ❙❙' : ''}` : '';
  if (title === shownTitle) return;
  shownTitle = title;
  if (isMac) tray.setTitle(title, { fontType: 'monospacedDigit' });
  else tray.setToolTip(on ? `Ripen: ${my.engine.s.phase === 'focus' ? tagName(my.engine.s.tagId) : 'Break'}${title}` : 'Ripen'); // Windows has no text next to an icon, only when the mouse is on it
}
export function createTray() {
  if (isWin) {
    tray = new Tray(path.join(here, 'tray.ico'));
    tray.on('click', showMain); // the right button opens the menu
  } else {
    const img = nativeImage.createFromPath(path.join(here, 'trayTemplate.png'));
    img.setTemplateImage(true);
    tray = new Tray(img);
  }
  tray.setToolTip('Ripen');
  refreshTray();
}
export function appMenu() {
  const go = (view) => () => { showMain(); send('go', view); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Ripen', submenu: [{ role: 'about' }, { type: 'separator' }, { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: go('settings') }, { type: 'separator' }, ...(isWin ? [] : [{ role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }]), { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Timer', accelerator: 'CmdOrCtrl+1', click: go('home') }, { label: 'Calendar', accelerator: 'CmdOrCtrl+2', click: go('calendar') },
      { label: 'Summary', accelerator: 'CmdOrCtrl+3', click: go('summary') }, { label: 'Logbook', accelerator: 'CmdOrCtrl+4', click: go('rating') },
      { label: 'Skill Tree', accelerator: 'CmdOrCtrl+5', click: go('skills') }, { label: 'Habits', accelerator: 'CmdOrCtrl+6', click: go('habits') },
      { label: 'Tasks', accelerator: 'CmdOrCtrl+T', click: go('tasks') }, { type: 'separator' },
      ...(canDesk ? [{ label: 'Use Ripen as My Desktop', type: 'checkbox', checked: my.desk, click: () => commands.settings({ desktop: !my.desk }) }] : []), ...(my.desk ? [] : [{ role: 'togglefullscreen' }])] },
    { role: 'windowMenu' },
  ]));
}

bus.on('changed', refreshTray);
bus.on('tick', trayTitle);
bus.on('desk', appMenu);
/** Windows hides new icons behind an arrow, so the first time the window is closed Ripen says where it went. */
bus.on('away', () => {
  if (my.store.data.toldAway) return;
  my.store.data.toldAway = true; my.store.save();
  notify('Ripen is still running', 'It is next to the clock in the taskbar, maybe behind the small arrow. Click the icon to open Ripen, or right-click it to quit.', showMain, true);
});
