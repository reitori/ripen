import { cmd, h, icon, menu, roundButton, segmented, sheet, toast, toggle } from './ui.js';
import { app } from './state.js';
import { BELL_NAMES, alarmVolume, ring, silence } from './audio.js';
import { fmtTime } from '../shared/stats.js';
import { Many, backdrop, many, one, quotes, theme } from './theme.js';
import { themeSheet } from './theme-picker.js';
import { rotationLabel, scheduleSheet } from './schedule.js';
import { galleryCount, gallerySheet } from './gallery.js';
import { browserCount, browserSheet, linkMode, linkSheet } from './links.js';
import { challengeRow, challengeSheet } from './challenge.js';
import { startTour } from './tour.js';
import { googleSheet } from './plans.js';
import { phoneSheet, phoneState } from './iphone.js';
import { command, computer, here } from './words.js';

let quote = null;
export function openSettings() { quote = quotes()[Math.floor(Math.random() * quotes().length)]; }
const set = (patch) => cmd('settings', patch);
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function link(title, sub, value, act) {
  const b = h('button', { class: 'row', onclick: () => act(b) }, h('span', { class: 'grow' }, h('b', {}, title), sub && h('small', {}, sub)), h('span', { class: 'val' }, value, icon('right', 14)));
  return b;
}
const choice = (title, sub, options, current, pick) => link(title, sub, options.find(([v]) => v === current)?.[1] ?? String(current),
  (b) => menu(b, () => options.map(([id, label]) => ({ id, label })), { selected: (id) => id === current, pick }));
const flip = (title, sub, on, change, bad) => h('div', { class: 'row' }, h('span', { class: 'grow' }, h('b', {}, title), sub && h('small', { class: bad ? 'bad' : '' }, sub)), toggle(on, title, change));
/** Letting go plays the alarm once, to hear how loud it is. */
function volumeRow(st) {
  const at = Math.round(st.alarmVolume * 100);
  const vol = h('input', { type: 'range', min: 0, max: 100, value: at, 'aria-label': 'Alarm Volume', style: { '--fill': `${at}%` }, oninput: () => vol.style.setProperty('--fill', `${vol.value}%`),
    onchange: () => { const v = vol.value / 100; alarmVolume(v); ring(st.reminderSound); set({ alarmVolume: v }); } });
  return h('label', { class: 'row volume' }, h('span', { class: 'grow' }, h('b', {}, 'Alarm Volume'), h('small', {}, 'For the alarm of every theme. White noise has its own.')), vol);
}
const hotkeys = () => here([['Control+Alt+Command+R', '⌃⌥⌘R'], ['Alt+Control+R', '⌃⌥R'], ['Alt+Command+P', '⌥⌘P'], ['', 'Off']],
  [['Control+Alt+Shift+R', 'Ctrl+Alt+Shift+R'], ['Alt+Control+R', 'Ctrl+Alt+R'], ['Alt+Shift+P', 'Alt+Shift+P'], ['', 'Off']]);
export const keysOf = (hotkey) => (app.s.isWin ? hotkeys().find(([keys]) => keys === hotkey)?.[1] || hotkey : hotkey.split('+').map((k) => ({ Alt: 'Option' }[k] || k)).join(', ').replace(/, (?=[^,]*$)/, ' and '));
const EVENING = Array.from({ length: 14 }, (_, i) => 17 * 60 + i * 30); // from 5 PM to 11:30 PM
const mins = (list) => list.map((m) => [m, `${m}min`]);
const plansOn = () => { const { length } = app.s.google.calendars; return length ? (length === 1 ? 'Connected' : `${length} calendars`) : 'Off'; };
const synced = (at) => (at ? `Synced at ${fmtTime(at, app.s.settings.hour24)}` : 'Not synced yet');

export function drawSettings(go) {
  const root = document.getElementById('settings');
  const st = app.s.settings;
  const { sync, isWin, quiet } = app.s;
  const at = root.querySelector('.set')?.scrollTop || 0;
  quote ??= quotes()[0];
  const blocked = { off: 'off', block: `${st.blockList.length} blocked`, allow: `${st.allowList.length} allowed` }[st.blockMode];
  root.replaceChildren(backdrop('settings'), h('div', { class: 'set-bar' }, roundButton('right', 'Back to timer', () => go('home'))), h('div', { class: 'set' },
    h('h1', {}, 'Settings'), h('p', { class: 'sub' }, quote),
    h('h3', {}, 'Help'),
    h('div', { class: 'group' }, link('Questions and Answers', 'How everything in Ripen works', null, helpSheet),
      link('Take the Tour', 'A quick look around the home screen', null, () => { go('home'); setTimeout(startTour, 480); })),
    h('div', { class: 'group' }, link('Extras', 'A floating timer, and a search box for tags', null, labSheet), link('Bring In Your History', 'From Forest, Toggl Track or any CSV file', null, importSheet)),
    h('h3', {}, 'Appearance'),
    h('div', { class: 'group' },
      flip('Hiking Timer', 'Walk Cedar Pass during focus sessions. Turn off to see your collection on the home screen.', st.trail, (trail) => set({ trail })),
      link('Theme', 'Colors, background and the things you grow', theme.t.name, themeSheet),
      link('Gallery', `The ${many()} you have collected so far, and what is still to find`, galleryCount(), gallerySheet),
      link('Theme Schedule', 'A different theme for each part of the day', rotationLabel(), scheduleSheet),
      theme.t.light && choice('Light or Dark', null, [['auto', here('Same as macOS', 'Same as Windows')], ['light', 'Light'], ['dark', 'Dark']], st.appearance, (v) => set({ appearance: v }))),
    h('h3', {}, 'Alarm and Notifications'),
    h('div', { class: 'group' }, flip('Mute Alarms', st.mute ? 'No theme makes a sound when time is up. White noise still plays.' : 'Turn this on for silence when time is up, in every theme.', st.mute, (v) => { if (v) silence(); return set({ mute: v }); }),
      !st.mute && choice('Alarm Sound', 'Plays once. The first one comes with your theme.', [['theme', theme.t.sound?.name || 'Theme'], ...BELL_NAMES], st.reminderSound, (v) => { ring(v); return set({ reminderSound: v }); }),
      !st.mute && volumeRow(st),
      flip('Bring Ripen Forward', 'Ripen comes to the front when time is up.', st.alarm, (v) => set({ alarm: v }))),
    h('div', { class: 'group' }, flip('Notify Me When Time Is Up', here('A silent macOS notification at the end of a session or a break. If none appears, allow Ripen in System Settings > Notifications.', 'A silent Windows notification at the end of a session or a break. If none appears, allow Ripen in Windows Settings > System > Notifications.'), st.reminder, (v) => set({ reminder: v }))),
    h('div', { class: 'group' }, flip('Evening Reminder', 'Ripen asks you to rate your day, unless you already have.', st.rateReminder, (v) => set({ rateReminder: v })),
      st.rateReminder && choice('Remind Me At', null, EVENING.map((m) => [m, fmtTime(new Date(2026, 0, 1, 0, m), st.hour24)]), st.rateAt, (v) => set({ rateAt: v }))),
    h('h3', {}, 'Sync ', h('button', { class: 'info', 'aria-label': 'About sync', onclick: syncInfo }, 'i')),
    h('div', { class: 'group' },
      flip('Sync with iCloud', !st.icloud ? 'Off' : sync.icloud || synced(sync.icloudAt), st.icloud, (v) => set({ icloud: v }), st.icloud && sync.icloud),
      !isWin && flip('Add Sessions to Calendar', !st.calendarSync ? 'Finished sessions appear in Apple Calendar' : sync.calendar || synced(sync.calendarAt), st.calendarSync, (v) => set({ calendarSync: v }), st.calendarSync && sync.calendar),
      link('Google Calendar', 'See your plans on the calendar page, next to your sessions. Ripen only reads them.', plansOn(), googleSheet),
      link('Phone', 'Use the timer, tasks and habits on Android or iPhone.', phoneState(), phoneSheet)),
    app.s.canLinks && [h('h3', {}, 'Challenge'), h('div', { class: 'group' }, link(...challengeRow(), challengeSheet))],
    h('h3', {}, 'Focus Mode'),
    h('div', { class: 'group' }, link('Block Distracting Apps', app.s.blockError ? `This could not run: ${app.s.blockError}` : app.s.canBlock ? 'Ripen steps in when you open one of them during a session.' : 'Works on a Mac or on Windows only.', blocked, blockSheet),
      app.s.canLinks && link('Pause Distracting Links', app.s.linkError || 'Experimental. Ripen asks if a page is for work.', linkMode(), linkSheet),
      app.s.canLinks && link('Browsers', 'Choose where Ripen can block websites.', `${browserCount()} added`, browserSheet),
      app.s.canLinks && flip('Morning Block', app.s.morningUntil ? `On until ${fmtTime(app.s.morningUntil, st.hour24)}. Turn it off to end it now.` : `When you first use your ${computer()} after a night’s rest, distracting pages are closed for a while, with no way around it.${st.morning && !st.login ? ' Ripen has to be running, so turn on Open at Login below.' : ''}`, st.morning, (v) => set({ morning: v })),
      app.s.canLinks && st.morning && choice('How Long', 'From the first use of the day', mins([10, 15, 20, 30, 45, 60, 90, 120, 180]), st.morningMinutes, (v) => set({ morningMinutes: v })),
      quiet && flip('Do Not Disturb', !st.quiet ? 'Notifications come through while you focus.' : quiet.error && quiet.looked ? `This could not run: ${quiet.error}` : quiet.ready ? 'On while you focus, off when you finish.' : 'Needs a shortcut that you add once.', st.quiet, (v) => set({ quiet: v }), st.quiet && quiet.error),
      quiet && st.quiet && !quiet.ready && link('Add the Do Not Disturb Shortcut', 'One click in the Shortcuts app', null, () => quietSheet())),
    h('h3', {}, `Your ${computer()}`),
    h('div', { class: 'group' }, app.s.canDesk && flip('Use Ripen as My Desktop', 'Ripen fills your main screen, behind your other windows, and covers the icons there. Your files stay where they are.', st.desktop, (v) => set({ desktop: v })),
      app.s.canWallpaper && st.desktop && flip('Match the Wallpaper', 'A still picture of Ripen is your wallpaper too, so it also shows in Mission Control and while you change desktops. Yours comes back when you turn this off or quit Ripen.', st.wallpaper, (v) => set({ wallpaper: v })),
      choice('Shortcut to Ripen', app.s.hotkeyTaken ? 'Another app has this one. Choose a different one.' : 'Brings Ripen forward from any app. Press it again to go back.', hotkeys(), st.hotkey, (v) => set({ hotkey: v })),
      flip('Open at Login', here('Ripen starts when you log in to your Mac.', 'Ripen starts when you sign in to Windows.'), st.login, (v) => set({ login: v }))),
    h('h3', {}, 'Date & Time'),
    h('div', { class: 'group' }, choice('Week Starts On', null, [0, 1, 6].map((d) => [d, WEEK[d]]), st.weekStart, (v) => set({ weekStart: v })), flip('24-Hour Time', null, st.hour24, (v) => set({ hour24: v }))),
    h('h3', {}, 'Sessions and Breaks'),
    h('div', { class: 'group' },
      choice('Sessions Before a Long Break', 'Four is usual.', [2, 3, 4, 5, 6, 7, 8].map((n) => [n, String(n)]), st.cycle, (v) => set({ cycle: v })),
      choice('Short Break', 'After each session', mins([1, 2, 3, 5, 8, 10, 15, 20, 30]), st.shortBreak, (v) => set({ shortBreak: v })),
      choice('Long Break', 'After a full round of sessions', mins([10, 15, 20, 25, 30, 45, 60]), st.longBreak, (v) => set({ longBreak: v }))),
    h('h3', {}, 'On the Home Screen'),
    h('div', { class: 'group' },
      flip('Keep a Whole Month', `Your ${many()} stay until the month ends. Turn it off to start again every week.`, st.monthTomatoes, (v) => set({ monthTomatoes: v })),
      flip(`Show ${Many()} You Gave Up On`, 'Sessions that you stopped after five minutes or more', st.showAbandoned, (v) => set({ showAbandoned: v }))),
    // OPEN QUESTION: this version replaces the ordinary Ripen and uses the same sessions and settings. Would you rather have it as a second app beside it?
    h('p', { class: 'sub', style: { 'margin-top': '22px' } }, `Ripen ${app.s.version} with Challenge`)));
  root.querySelector('.set').scrollTop = at;
}

const lines = (list) => list.filter(Boolean).map(([q, a]) => h('div', { class: 'qa' }, h('b', {}, q), h('p', { class: 'prose' }, a)));
function helpSheet() {
  sheet('Questions and Answers', () => lines([
    ['How do I start?', 'Click the time to set how long, and the name under it to choose a tag. Then press Start Focus. The space bar starts, pauses and resumes.'],
    ['How do I move around?', 'Swipe with two fingers on the trackpad. Settings is on the left, the calendar is on the right, the summary is below and your logbook is above. The arrow keys do the same. Buttons also appear at the edges when you move the pointer.'],
    [`Why is one of my ${many()} a different color?`, 'You gave up that session after at least five minutes. Under five minutes, nothing is saved.'],
    ['What is a rare find?', `Now and then a finished session of 15 minutes or more grows something special. Focusing several days in a row makes it more likely, and after 20 sessions without one, the next is sure to be one.`],
    ['Why are they different sizes?', 'Longer sessions grow bigger ones. You can also drag and throw them.'],
    ['How do I look up a session?', `Double-click any ${one()}, on the home screen or in the summary. A panel slides in with its date, how much you finished and your note, which you can change there.`],
    ['Where do I see everything I have collected?', `Open Settings and choose Gallery, under Appearance. It shows the ${many()} you have collected in this theme, and how many are still to find. Click one to read about it and to see every session that grew it. Each theme has a gallery of its own, filled by all your finished sessions.`],
    ['Where can I write down tasks?', `Press the button in the bottom left corner of the home screen, or ${command('T')}. Click the circle when a task is done, and click its text to change it. Clear takes finished tasks off the list. They stay in your logbook, on the day you finished them.`],
    ['How do I start a session from a task?', 'Press the three dots next to it, then Start Session. A stopwatch starts, and the time you spend is added up beside the task. After each hour Ripen asks if you are still working on it. Without an answer for five minutes, the session stops.'],
    ['Why are my habits in the task list?', 'So that you can tick them off there too. Every habit stands under Today, above your tasks, and each morning none of them is ticked off. A tick there is the same as one on the Habits page, in the logbook or on your phone. If you miss a day, nothing is carried over. The three dots start a session for a habit.'],
    ['Where do my weekly goals go?', 'Open the tasks and choose Week. The arrows lead to the weeks before and after. For a whole semester or year at once, press the folder and save the template. An AI assistant or a friend can fill it in, and Import File brings it back. Each file has its own label, and its three dots export, replace or delete it.'],
    ['Where do I keep my big goals?', 'At the top of the logbook, above the timer. They stay in sight while you scroll through the days. Click the heading to rename it, such as 2027 Goals.'],
    ['How do I use the skill tree?', `Go up from the timer and choose Skill Tree, or press ${command('5')}. Put a big goal at the top and add the skills it takes with the plus below it. Drag from a plus to another skill to connect the two. Click the circle on a skill when you start learning it, and again when you are done. An outline marks the skills that are ready to learn. Tidy Up lines everything up in the order of your big goals, and Center brings it all back into view.`],
    ['Can I see my Google Calendar?', 'Yes. Open the calendar and choose Plans at the bottom. The first time, Ripen shows you how to connect. The button next to it shows both at once, with the one you chose in front.'],
    ['Can I use Ripen on Android or iPhone?', 'Yes. Open Settings and choose Phone, under Sync. Ripen leads you through the steps, and it costs nothing. The phone has the timer, today’s tasks and your habits, and what you do on one device shows on the other within a second or two. A session rings on the device where you started it.'],
    ['What does Ripen share with my phone?', 'What goes between your devices is locked, and only they can open it. The phone never gets your statistics, ratings, notes, weekly goals or earlier sessions, and nothing on it can change your settings or delete your history. If you lose it, open Settings, choose Phone, then Lock Out. Ripen clears its data on the phone when it reconnects. Turn on two-factor sign-in at Cloudflare, because whoever gets into that account can change the phone app.'],
    ['Can I delete a session?', 'Yes. Double-click it and press Delete, or click it in the calendar. Undo brings it back for ten seconds.'],
    ['How do I rate my day?', 'Go up from the timer to the logbook. Give each kind of session a score from 1 to 10, and write why the day was good or not if you like. Earlier days are below. To get back to the timer from there, swipe beside the page, over the background or your goals.'],
    ['Where are the charts of my ratings?', 'In the summary, under the Ratings tab. A week, a month or a year is the average of its days, and days without a rating are left out. The thick line is the average of everything you rated on each day, or in each month of a year. Click a name under a chart to hide its line, and again to bring it back.'],
    ['How do I keep track of a habit?', `Go up from the timer and choose Habits, next to the logbook, or press ${command('6')}. Each habit has a row and each day a square: click it on every day that you keep the habit, also later if you forgot. Below it you see each habit on a calendar or as a line, for a month or a year. You can tick off today in the logbook and in the task list too.`],
    ['Can I go past the end?', 'Yes. Press Keep Going when the bell rings. The time since the bell counts too.'],
    ['I forgot to start the timer.', 'Open the calendar and press the plus button, or click an empty spot. Click a record to change it.'],
    ['Does closing the window stop the timer?', here('No. It keeps running in the menu bar.', 'No. It keeps running, with its icon next to the clock in the taskbar, maybe behind the small arrow. Right-click the icon to quit.') + ' If you quit during a session, the session carries on from its start time when you open Ripen again.'],
    ['How do I get to Ripen quickly?', `${app.s.settings.hotkey ? `Press ${keysOf(app.s.settings.hotkey)} in any app. Press them again to go back.` : 'Choose a shortcut that works in any app.'} You can change this under Your ${computer()} in Settings.`],
    app.s.canDesk && ['How do I get my desktop back?', 'Turn off Use Ripen as My Desktop, here in Settings, in the View menu or under the Ripen icon in the menu bar. Your files were never moved. They are also in the Desktop folder in Finder all along. Your own wallpaper comes back too, on each desktop when you go there while Ripen is open, or on all of them when you quit Ripen.'],
    ['Can Ripen keep me off distracting pages?', `Yes, with Pause Distracting Links under Focus Mode in Settings. Add browsers under Settings > Focus Mode > Browsers, or when Ripen asks. It works in ${here('Arc, Dia, Safari, Chrome, Brave, Edge, Vivaldi and Opera, but not in Firefox', 'Chrome, Edge, Brave, Opera and Firefox, but not in Vivaldi')}. On YouTube and Reddit it asks about everything that doesn’t look like learning, work or music, so now and then it asks about a good video. Say that it’s for work and it stays open. During a Workout session it never asks.`],
    ['What does the morning block do?', `For the first 30 minutes, or as long as you like, it closes distracting pages, and YouTube and Reddit as a whole. It starts when you first use your ${computer()} between 4 AM and 2 PM, if it had at least four hours of rest before. After an all-nighter it doesn’t start. During a focus session, lessons on YouTube open as usual, and during a Workout session all of YouTube does. To end it early, turn it off in Settings.`],
    ['What is a challenge?', 'For as many days as you choose, Ripen closes every YouTube video and all of Reddit, whether a session runs or not. Educational videos stay open, and so do workouts to follow along with. Ripen only closes the tab and doesn’t come forward. It also hides YouTube’s home feed, suggestions, Shorts and comments if your browser allows it, and Challenge in Settings says so if it doesn’t. If it closes the wrong video, open Challenge in Settings and press Closed by Mistake. Ending a challenge early takes a wait of 24 hours, and you can change your mind until then.'],
    ['Where is my data?', app.s.dataFile],
  ]), { width: 520 });
}
function labSheet() {
  const me = sheet('Extras', (m) => {
    const st = app.s.settings;
    const f = (k) => async (v) => { await set({ [k]: v }); m.redraw(); };
    return h('div', { class: 'group' }, flip('Floating Timer', 'A small clock that stays above other windows.', st.floatingTimer, f('floatingTimer')), flip('Tag Search', 'A search box in the list of tags.', st.tagSearch, f('tagSearch')));
  }, { width: 460 });
  return me;
}
function importSheet() {
  sheet('Bring In Your History', (me) => [
    h('p', { class: 'prose' }, 'Export your history from the other app as a CSV file, then choose it here. Ripen looks for a start time, an end time or duration, and a tag or project. Records that you already have are skipped.'),
    h('footer', {}, h('button', { class: 'btn push', onclick: async () => { const r = await cmd('restore'); if (r) { me.close(); toast(`Restored. ${r.added} new record${r.added === 1 ? '' : 's'}.`); } } }, 'Restore a Backup'),
      h('button', { class: 'btn primary', onclick: async () => { const r = await cmd('importCSV'); if (r) { me.close(); toast(`Added ${r.added}. Skipped ${r.duplicates} already here and ${r.skipped} unreadable.`); } } }, 'Choose CSV File'))], { width: 470 });
}
/** Ask once for the shortcut that switches Do Not Disturb. */
let asking = null;
export function quietSheet() {
  if (asking) return;
  asking = sheet('Do Not Disturb While You Focus', (me) => [
    h('p', { class: 'prose' }, 'Ripen can turn Do Not Disturb on when you start and off when you finish. macOS only allows that through a small shortcut, so you need to add it once.'),
    h('p', { class: 'prose' }, 'Press Add. The Shortcuts app opens, and you press Add Shortcut there.'),
    h('p', { class: 'empty' }, 'If your iPhone shares its Focus with this Mac, it goes quiet too.'),
    h('footer', {}, h('button', { class: 'btn quiet', onclick: () => { me.close(); byHandSheet(); } }, 'By Hand'),
      h('button', { class: 'btn push', onclick: () => me.close() }, 'Not Now'), h('button', { class: 'btn primary', autofocus: true, onclick: () => cmd('addQuietShortcut') }, 'Add'))],
  { width: 430, onClose: () => { asking = null; if (!app.s.settings.quietAsked) set({ quietAsked: true }); } });
}
function byHandSheet() {
  sheet('Add It by Hand', () => lines([
    ['Ripen On', 'In the Shortcuts app, make a new shortcut with this name. Add the action Set Focus, and set it to turn Do Not Disturb on until turned off.'],
    ['Ripen Off', 'Make a second one with this name. Add the same action, and set it to turn Do Not Disturb off.'],
    ['Then', 'Start a session. Ripen looks for the two names and uses them.'],
  ]), { width: 460 });
}
/** Show the question the first time, and put it away once the shortcut is there. */
export function askQuiet() {
  const { quiet, settings: st, engine: e } = app.s;
  if (asking && quiet?.ready) asking.close();
  else if (quiet?.looked && !quiet.ready && !quiet.error && st.quiet && !st.quietAsked && e.phase === 'idle') quietSheet();
}
function syncInfo() {
  sheet('Sync', () => lines([
    ['iCloud', here('Ripen keeps a copy of your records and tags in the Ripen folder of your iCloud Drive. Another Mac with Ripen and the same Apple Account joins in when you turn this on there.', 'Ripen keeps a copy of your records and tags in the Ripen folder of your iCloud Drive. A Mac with Ripen and the same Apple Account joins in when you turn this on there. This PC needs Apple’s iCloud app from the Microsoft Store, with iCloud Drive turned on.')],
    !app.s.isWin && ['Calendar', 'Completed sessions are added to a calendar called Ripen in the Calendar app. Changes you make in Ripen are carried over. Changes you make in Calendar are not. macOS asks for permission the first time.'],
    ['Google Calendar', `Ripen reads your plans and shows them on the calendar page. It never changes them. You sign in with a key of your own that you make at Google, or paste the secret address of a calendar. The key, the addresses and the plans stay on this ${computer()}, and are not in iCloud or in a backup.`],
    ['Phone', 'Your timer, today’s tasks and your habits go to Ripen on your phone and back, through a small service in your own free Cloudflare account. They are locked, and only your devices can open them. Statistics, ratings, notes, weekly goals and earlier sessions are not sent, and of your habits only the last seven days.'],
  ]), { width: 460 });
}
function blockSheet() {
  let apps = null; let q = '';
  const me = sheet('Block Distracting Apps', (m) => {
    const st = app.s.settings;
    const k = st.blockMode === 'allow' ? 'allowList' : 'blockList';
    const box = h('input', { type: 'search', placeholder: 'Search apps', 'aria-label': 'Search apps', value: q, oninput: () => { q = box.value; m.redraw(); const b = document.querySelector('.sheet input[type=search]'); b.focus(); b.setSelectionRange(q.length, q.length); } });
    return [segmented([['off', 'Off'], ['block', 'Block chosen'], ['allow', 'Allow only chosen']], st.blockMode, async (v) => { await set({ blockMode: v }); m.redraw(); }, 'Blocking'),
      h('p', { class: 'empty' }, { off: 'Every app stays available.', block: 'Opening a chosen app during a session brings Ripen back to the front.', allow: 'Opening any app that is not chosen brings Ripen back to the front.' }[st.blockMode]),
      st.blockMode !== 'off' && [box, h('div', { class: 'app-list', 'data-scroll': '' }, !apps ? h('p', { class: 'empty' }, 'Looking for apps…') : apps.length === 0 ? h('p', { class: 'empty' }, 'No apps found.')
        : apps.filter((a) => a.name.toLowerCase().includes(q.toLowerCase())).map((a) => h('label', {}, h('input', { type: 'checkbox', checked: st[k].includes(a.path), onchange: (e) => { const s = new Set(app.s.settings[k]); if (e.target.checked) s.add(a.path); else s.delete(a.path); set({ [k]: [...s] }); } }), a.name)))]];
  }, { width: 460 });
  cmd('apps').then((x) => { apps = x; me.redraw(); });
}
