// The challenge in Settings: how long it takes, what stays open, and what was closed.
// The main process does the work (main/challenge.js) and shared/challenge.js decides
// what stays open. The row and the sheet are the only places where it shows.
import { cmd, confirmSheet, h, icon, segmented, sheet, toast, toggle } from './ui.js';
import { app } from './state.js';
import { EARLY_WAIT, FIRST_LENGTH, LENGTHS, MAX_DAYS, MIN_DAYS, canQuit, endOf, readDays, readOpen, timeLeft } from '../shared/challenge.js';
import { addDays, dayName, fmtTime, shortDate } from '../shared/stats.js';

const when = (t) => `${dayName(t)}, ${shortDate(t)}, ${fmtTime(t, app.s.settings.hour24)}`;
const days = (n) => (n === 1 ? '1 day' : `${n} days`);
const running = () => { const { run } = app.s.challenge; return run && endOf(run) > Date.now() ? run : null; };

/** The title, the line under it and the value of the row in Settings. */
export function challengeRow() {
  const run = running(); const { problem } = app.s.challenge;
  return [run ? 'Your Challenge' : 'Start a Challenge',
    run ? app.s.linkError || problem || (run.quits ? `Ends early on ${when(endOf(run))}. You can still keep it going.` : `No YouTube and no Reddit until ${when(run.until)}, except to learn or work out.`) : 'Days or weeks without YouTube and Reddit, except to learn or work out.',
    run ? `${timeLeft(endOf(run), Date.now())} left` : null];
}

const RULES = 'In browsers you add, Ripen closes YouTube videos and Reddit all day, with or without a session. Educational videos and workouts to follow along with stay open. Vlogs, entertainment and Shorts close. Choose browsers in Settings > Focus Mode > Browsers or when Ripen asks.';
const HIDES = 'On YouTube it also hides the home feed, suggestions, Shorts and comments until the challenge is over. There is no switch for that.';
/** Links that stay open besides. */
function openList(me, draft) {
  const { open } = app.s.challenge;
  const add = async () => {
    if (!readOpen(box.value)) { draft.wrong = true; me.redraw(); document.querySelector('.sheet .adder input')?.select(); return; }
    await cmd('leaveOpen', box.value.trim()); Object.assign(draft, { text: '', wrong: false }); me.redraw();
    document.querySelector('.sheet .adder input')?.focus();
  };
  const box = h('input', { type: 'text', maxlength: 500, placeholder: 'A link', 'aria-label': 'Also Leave Open', value: draft.text || '',
    oninput: () => { draft.text = box.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) add(); } });
  return h('div', { class: 'field' }, h('span', {}, 'Also Leave Open'),
    h('p', { class: `empty${draft.wrong ? ' bad' : ''}` }, 'Paste the link of a video, a playlist, a channel with an @, or a community on Reddit, such as youtube.com/@mitocw.'),
    open.length > 0 && h('div', { class: 'chips' }, open.map((rule) => h('span', { class: 'chip' }, h('span', {}, rule),
      h('button', { 'aria-label': `Remove ${rule}`, title: 'Remove', onclick: async () => { await cmd('closeAgain', rule); me.redraw(); } }, icon('close', 11))))),
    h('div', { class: 'adder' }, box, h('button', { class: 'btn', onclick: add }, 'Add')));
}
/** Without it, a restart of the Mac would end the challenge in silence. */
const atLogin = (me) => !app.s.settings.login && h('div', { class: 'group challenge-login' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, h('b', {}, 'Open at Login'), h('small', {}, 'Ripen has to be running to close anything. Its window can be closed.')),
  toggle(false, 'Open at Login', async (v) => { await cmd('settings', { login: v }); me.redraw(); })));

const WHY = { reddit: 'Reddit', short: 'A YouTube Short', search: 'A search on YouTube', page: 'A page on YouTube' };
export function challengeSheet() {
  const draft = {}; const pick = { days: FIRST_LENGTH, typed: '' };
  const before = (me) => {
    const n = pick.typed ? readDays(pick.typed) : pick.days;
    const end = h('p', { class: 'empty' }, '');
    const tell = (m) => { end.textContent = m ? `Until ${when(addDays(Date.now(), m))}.` : `Between ${MIN_DAYS} and ${MAX_DAYS} days.`; go.disabled = !m; };
    const own = h('input', { type: 'number', min: MIN_DAYS, max: MAX_DAYS, placeholder: 'Days', 'aria-label': 'Another number of days', value: pick.typed,
      oninput: () => { pick.typed = own.value; for (const b of own.parentNode.querySelectorAll('.segmented .on')) b.classList.remove('on'); tell(own.value ? readDays(own.value) : null); } });
    const go = h('button', { class: 'btn primary', onclick: async () => {
      const m = pick.typed ? readDays(pick.typed) : pick.days;
      await cmd('startChallenge', { days: m }); me.close(); toast(`Your challenge has started. ${days(m)} to go.`);
    } }, 'Start Challenge');
    tell(n);
    return [
      h('p', { class: 'prose' }, RULES), !app.s.isWin && h('p', { class: 'prose' }, HIDES), h('p', { class: 'prose' }, 'It only closes the tab. Ripen stays where it is. Ending a challenge early takes a wait of 24 hours.'),
      h('div', { class: 'field' }, h('span', {}, 'How Long'), h('div', { class: 'challenge-length' }, segmented(LENGTHS, pick.typed ? null : pick.days, (v) => { Object.assign(pick, { days: v, typed: '' }); me.redraw(); }, 'How long'), own), end),
      atLogin(me), openList(me, draft),
      h('footer', {}, h('button', { class: 'btn', onclick: () => me.close() }, 'Not Now'), go),
    ];
  };
  const during = (me, run) => {
    const { recent, problem, shown } = app.s.challenge; const { linkError } = app.s;
    const done = Math.min(1, (Date.now() - run.start) / (run.until - run.start));
    return [
      h('div', { class: 'challenge-left' }, h('b', {}, `${timeLeft(endOf(run), Date.now())} left`), h('i', { style: { '--p': String(Math.max(0.015, done)) } }),
        h('small', {}, `${run.quits ? 'Ends early on' : 'Until'} ${when(endOf(run))}.${run.closed ? ` ${run.closed === 1 ? 'One page' : `${run.closed} pages`} closed so far.` : ''}`)),
      (linkError || problem) && h('p', { class: 'empty bad' }, linkError || problem),
      run.quits && h('p', { class: 'prose' }, `You asked to end this challenge early. Everything stays closed until then. If you keep it going, it runs until ${when(run.until)}.`),
      h('p', { class: 'prose' }, RULES), !app.s.isWin && h('p', { class: shown ? 'empty bad' : 'prose' }, shown || HIDES),
      atLogin(me),
      recent.length > 0 && h('div', { class: 'field' }, h('span', {}, 'Just Closed'), h('div', { class: 'group' }, recent.map((r) => h('div', { class: 'row' },
        h('span', { class: 'grow' }, h('b', {}, (r.title || WHY[r.why] || 'A video on YouTube').replace(/ - YouTube$/, '')), h('small', {}, r.channel || WHY[r.why] || 'YouTube')),
        r.why === 'video' && r.opens && h('button', { class: 'btn', title: `Opens it again and leaves ${r.channel || 'this video'} open`, onclick: async () => { await cmd('openAgain', r.id); me.redraw(); } }, 'Closed by Mistake')))),
      h('p', { class: 'empty' }, 'Closed by Mistake opens the video again. From then on its channel stays open, or just the video when the browser doesn’t say which channel it is. This list is never saved.')),
      openList(me, draft),
      run.quits
        ? h('footer', {}, h('button', { class: 'btn', onclick: () => me.close() }, 'Close'), h('button', { class: 'btn primary', onclick: async () => { await cmd('keepChallenge'); me.redraw(); if (running()) toast(`Your challenge goes on until ${when(run.until)}.`); } }, 'Keep It Going'))
        : h('footer', {}, canQuit(run, Date.now()) && h('button', { class: 'btn quiet push', onclick: () => giveUp(me, run) }, 'End Early'), h('button', { class: 'btn primary', onclick: () => me.close() }, 'Keep Going')),
    ];
  };
  sheet('Challenge', (me) => { const run = running(); return run ? during(me, run) : before(me); }, { width: 480 });
}
const giveUp = (me, run) => confirmSheet('End your challenge early?', `You are ${timeLeft(run.until, Date.now())} away from finishing ${days(run.days)}. Ending it takes a wait of 24 hours, until ${when(Date.now() + EARLY_WAIT)}. YouTube and Reddit stay closed until then, and you can change your mind.`, 'Start the Wait',
  async () => {
    await cmd('endChallenge'); me.redraw();
    document.querySelector('.sheet-body').scrollTop = 0; // where it says how long the wait is
  }, { cancel: 'Keep Going' });
