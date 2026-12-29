// The first steps: put the app on the Home Screen, then enter the code that Ripen shows on the Mac. That one works once.
// With it comes a letter that only it opens, and in there is the code that stays, which nobody ever sees.
import { db, save } from './db.js';
import { h, icon, toast } from './ui.js';
import { keysOf, open, readCode, showCode } from './ripen/phone-link.js';
import { call } from './talk.js';

const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const phone = () => /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Try a code. Returns what is wrong, or null. */
async function use(code) {
  const ended = 'That code doesn’t work any more. Each one is for one phone, for ten minutes. Get a new one in Ripen on your computer, in Settings > iPhone.';
  try {
    const keys = await keysOf(code); const [kind, letter] = await open(keys, await call('join', {}, { token: keys.token })) || [];
    if (kind !== 'letter' || !readCode(letter.code)) return ended;
    Object.assign(db, { code: letter.code, used: code, lost: false }); save(); return null;
  } catch (e) { return e.message === 'code' ? ended : 'There is no connection right now. Try again in a moment.'; }
}

export function connect(done) {
  const given = readCode(location.hash); // the link that the Mac shows ends with the code
  const says = h('p', { class: 'wrong', role: 'alert' });
  const picture = h('img', { src: 'icon-192.png', alt: '', width: 92, height: 92, class: 'logo' });

  if (phone() && !installed()) {
    return h('div', { class: 'steps' }, picture, h('h1', {}, 'Put Ripen on your Home Screen'),
      h('ol', {}, given && h('li', {}, h('button', { class: 'link', onclick: () => navigator.clipboard.writeText(showCode(given)).then(() => toast('Copied')) }, 'Copy your code'), ', in case Ripen asks for it.'),
        h('li', {}, 'Tap ', h('strong', {}, 'Share'), ' ', icon('share', 18), ' in the browser. It may be behind the three dots.'),
        h('li', {}, 'Choose ', h('strong', {}, 'Add to Home Screen'), ' ', icon('add', 18), '.'),
        h('li', {}, 'Open Ripen from there.')));
  }

  const field = h('input', { type: 'text', class: 'code-field', placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX', 'aria-label': 'Code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', onkeydown: (e) => { if (e.key === 'Enter') go(); } });
  const button = h('button', { class: 'big', onclick: () => go() }, 'Connect');
  async function go(code = readCode(field.value)) {
    if (!code) { says.textContent = 'A code has 25 letters and numbers.'; return; }
    says.textContent = ''; button.disabled = true; button.textContent = 'Connecting…';
    const why = await use(code);
    if (!why) { done(); return; }
    says.textContent = why; button.disabled = false; button.textContent = 'Connect';
  }
  const paste = h('button', { class: 'big quiet', onclick: async () => { try { field.value = await navigator.clipboard.readText(); if (readCode(field.value)) go(); } catch { field.focus(); } } }, 'Paste');
  if (given && given !== db.used) { field.value = showCode(given); queueMicrotask(() => go(given)); }
  return h('div', { class: 'steps' }, picture, h('h1', {}, 'Connect to your computer'),
    db.lost && h('p', { class: 'wrong' }, 'This phone was disconnected from your computer, so your tasks and habits were taken off it.'),
    h('p', {}, 'In Ripen on your computer, open Settings and choose iPhone. Enter the code that it shows.'), field, says, button, paste);
}
