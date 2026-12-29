// Connecting Google Calendar, in two ways: signing in, with a guide to the key that Google wants for it (see
// main/google-account.js), or pasting the secret address of one calendar.
import { cmd, h, icon, sheet, toast } from './ui.js';
import { app } from './state.js';
import { connected, googleSheet } from './plans.js';
import { computer } from './words.js';

/** The ways to connect. Somebody who is signed in has all calendars of that account already. */
export function connectSheet() {
  const { account } = app.s.google;
  if (account.on && connected()) { pasteSheet(); return; }
  if (account.on) { signInSheet(); return; }
  sheet('Connect Google Calendar', (me) => {
    const way = (name, text, go) => h('button', { class: 'row', onclick: () => { me.close(); go(); } }, h('span', { class: 'grow' }, h('b', {}, name), h('small', {}, text)), icon('right', 14));
    return [h('p', { class: 'prose' }, 'Ripen can show your plans on the calendar page. It only reads them, and never changes them.'),
      h('div', { class: 'group ways' },
        way('Sign In with Google', account.key ? 'All your calendars at once. Your key is still here, so this takes a moment.' : 'All your calendars at once. You set it up once, in about five minutes, and Ripen shows you how.', signInSheet),
        way('Paste an Address', 'One calendar at a time, in about a minute each.', pasteSheet))];
  }, { width: 450 });
}
/** The first time, the plans go in front, with the sessions behind them. */
async function welcome(isFirst) {
  if (isFirst) await cmd('settings', { calendarMain: 'plans', calendarOver: true });
  toast('Connected. Your plans are on the calendar page.');
}

// ---- Signing in -----------------------------------------------------------
// What the guide says about Google's pages is from Google's help on Personal mode, December 2026.
const typed = { step: 0, id: '', secret: '' }; // kept while Ripen runs, so that somebody can close the guide and go on later
/** The way to a key of one's own, and the sign-in. With a key it starts at the sign-in. */
export function signInSheet() {
  const first = app.s.google.account; const isFirst = !connected();
  let step = first.on && first.trouble === 'off' ? 4 : first.key ? 3 : typed.step;
  let error = ''; let busy = false;
  const me = sheet('Sign In with Google', () => {
    const go = (to) => { step = to; error = ''; typed.step = Math.min(to, 2); me.redraw(); [...document.querySelectorAll('.sheet [autofocus]')].at(-1)?.focus(); };
    /** Run something that takes a moment. What goes wrong is said in the sheet. */
    const run = async (name, arg, then) => {
      if (busy) return;
      busy = true; error = ''; me.redraw();
      const r = await window.ripen.cmd(name, arg);
      busy = false;
      if (me.closed) return;
      if (r.error) { error = r.error; me.redraw(); } else { me.redraw(); await then(r.value); }
    };
    const open = (what, text = 'Open') => h('button', { class: 'btn', onclick: () => cmd('openGoogle', what) }, text);
    const footer = (back, ...rest) => h('footer', {}, back === null ? null : h('button', { class: 'btn push', onclick: () => go(back) }, 'Back'), ...rest);
    const next = (text, onclick) => h('button', { class: 'btn primary', autofocus: true, disabled: busy, onclick }, text);
    const oops = error && h('p', { class: 'error', role: 'alert' }, error);

    const field = (key, name) => {
      const box = h('input', { type: 'text', value: typed[key], autocomplete: 'off', spellcheck: 'false', disabled: busy, oninput: () => { typed[key] = box.value; }, onkeydown: (e) => { if (e.key === 'Enter') useTyped(); } });
      return h('label', { class: 'field' }, h('span', {}, name), box);
    };
    const gotKey = (yes) => { if (yes) go(3); };
    const useTyped = () => run('googleKey', { id: typed.id, secret: typed.secret }, gotKey);
    const signedIn = async (how) => {
      if (how === 'off') { if (step === 4) { error = 'Google says it is still off. It can take a few minutes, so try again soon.'; me.redraw(); } else go(4); return; }
      if (how === 'out') { go(3); error = 'Google has signed Ripen out. Sign in again.'; me.redraw(); return; }
      if (how === 'cancelled') return;
      Object.assign(typed, { step: 0, id: '', secret: '' });
      me.close(); await welcome(isFirst); googleSheet();
    };

    const pages = [
      () => [h('p', { class: 'prose' }, 'Google wants to know every app that reads a calendar. In its ', h('b', {}, 'Personal mode'), ' you register your own copy of Ripen and get a key for it. It is free, you do it once, and the key works for nobody but you.'),
        h('ol', { class: 'steps' },
          h('li', {}, 'Open Google’s page in your browser. ', open('setup')),
          h('li', {}, 'Sign in there with the account that has your calendar. Only this account can connect later.'),
          h('li', {}, 'If you are new there, Google asks you to accept its terms first.')),
        footer(null, h('button', { class: 'btn', onclick: () => me.close() }, 'Cancel'), next('Next', () => go(1)))],
      () => [h('p', { class: 'prose' }, 'Fill in the page like this. A word may look different, because Google changes its pages now and then.'),
        h('dl', { class: 'fill-in' }, [['Project', 'Create a new project'], ['Application type', 'Desktop app'], ['Name', 'Ripen'], ['AI-powered agent', 'Leave this box empty'], ['User Data Policy', 'Tick the box to agree']].map(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])),
        h('p', { class: 'prose' }, 'Then click ', h('b', {}, 'Continue'), '. Google shows you your key. Leave that window open.'),
        footer(0, open('setup', 'Open the Page Again'), next('Next', () => go(2)))],
      () => [h('p', { class: 'prose' }, 'Click ', h('b', {}, 'Download JSON'), ' in Google’s window and choose that file here, or copy the two lines. Google shows the secret only this one time.'),
        h('button', { class: 'btn key-file', disabled: busy, onclick: () => run('googleKey', undefined, gotKey) }, 'Choose the Downloaded File'),
        field('id', 'Client ID'), field('secret', 'Client secret'), oops,
        h('p', { class: 'empty' }, `Ripen keeps the key on this ${computer()} only, not in iCloud and not in a backup. You can delete the downloaded file afterwards.`),
        footer(1, next('Next', useTyped))],
      () => [busy ? h('p', { class: 'prose' }, 'Google is open in your browser. Ripen goes on by itself when you are done there.')
        : h('p', { class: 'prose' }, 'Ripen has your key. Now sign in with the same account you made it with, and allow Ripen to see your calendars.'),
      busy && h('p', { class: 'label' }, 'If Google says'), busy && h('dl', { class: 'fill-in help' }, [['“Restricted to personal use”', 'That is another account. Choose the one you made the key with.'], ['“Client was not found”', 'The key is wrong or very new. Wait a few minutes, or cancel and enter it again.'], ['“Blocked” by your organization', 'Your work or school does not allow it. Paste an address instead, or use a private account.']].map(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])),
      oops,
      busy ? h('footer', {}, h('button', { class: 'btn', onclick: () => cmd('cancelGoogle') }, 'Cancel'))
        : h('footer', {}, h('button', { class: 'btn push', onclick: () => go(2) }, 'Use Another Key'), next('Sign In with Google', () => run('signInGoogle', undefined, signedIn)))],
      () => [h('p', { class: 'prose' }, 'You are signed in. One switch is missing: Google Calendar is still off in your project at Google.'),
        h('ol', { class: 'steps' }, h('li', {}, 'Open the switch in your browser. ', open('on')), h('li', {}, 'Click ', h('b', {}, 'Enable'), '.'), h('li', {}, 'Come back and try again. Google can take a few minutes.')),
        oops, h('footer', {}, h('button', { class: 'btn', onclick: () => me.close() }, 'Later'), next(busy ? 'Looking…' : 'Try Again', () => run('refreshGoogle', undefined, (trouble) => signedIn(trouble || 'done'))))],
    ];
    return [h('p', { class: 'step-of' }, step < 4 ? `Step ${step + 1} of 4` : 'One more thing'), h('h3', { class: 'step-name' }, ['Open Google’s page', 'Make your key', 'Give Ripen the key', 'Sign in', 'Turn on the calendar'][step]), ...pages[step]()];
  }, { width: 470, onClose: () => { me.closed = true; if (busy) cmd('cancelGoogle'); } });
}

// ---- Pasting an address ---------------------------------------------------
function pasteSheet() {
  let address = ''; let error = ''; let busy = false;
  sheet('Paste an Address', (me) => {
    const box = h('input', { type: 'text', autofocus: true, placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics', 'aria-label': 'Secret address', value: address, autocomplete: 'off', spellcheck: 'false', disabled: busy, oninput: () => { address = box.value; }, onkeydown: (e) => { if (e.key === 'Enter') save(); } });
    const save = async () => {
      if (busy) return;
      busy = true; error = ''; me.redraw();
      const isFirst = !connected();
      const r = await window.ripen.cmd('addGoogle', address);
      busy = false;
      if (r.error) { error = r.error; me.redraw(); return; }
      me.close(); await welcome(isFirst);
    };
    return [h('p', { class: 'prose' }, 'Google has a secret address for each of your calendars. With it, Ripen can read your plans, and never change them.'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Open the settings of Google Calendar in your browser. ', h('button', { class: 'btn', onclick: () => cmd('openGoogle') }, 'Open')),
        h('li', {}, 'On the left, under ', h('b', {}, 'Settings for my calendars'), ', click your calendar.'),
        h('li', {}, 'Scroll down to ', h('b', {}, 'Secret address in iCal format'), ' and copy it.'),
        h('li', {}, 'Paste it here.')),
      box, error && h('p', { class: 'error', role: 'alert' }, error),
      h('p', { class: 'empty' }, `Whoever has this address can read the calendar, so treat it like a password. Ripen keeps it on this ${computer()} only. Accounts from work or school may not offer one.`),
      h('footer', {}, h('button', { class: 'btn', onclick: () => me.close() }, 'Cancel'), h('button', { class: 'btn primary', disabled: busy, onclick: save }, busy ? 'Connecting…' : 'Connect'))];
  }, { width: 470 });
}
