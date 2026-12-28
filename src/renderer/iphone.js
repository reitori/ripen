// Ripen on the iPhone: the steps that put the phone app online in the person's own Cloudflare account, and then the
// code that connects the phone. The Mac's part of it is in main/iphone.js.
import { cmd, confirmSheet, h, sheet, svg, toast } from './ui.js';
import { app } from './state.js';
import { fmtTime } from '../shared/stats.js';
import { readCode } from '../shared/phone-link.js';
import { qr } from '../shared/qr.js';

const online = () => !!app.s.phone.url;
/** For the row in Settings. */
export const phoneState = () => (!online() ? 'Off' : { on: 'Connected', off: 'No connection', code: 'Disconnected' }[app.s.phone.line]);

const DOING = { online: 'Putting Ripen online…', address: 'It is online. A new address can take a few minutes to work…', connect: 'Connecting…' };
let live = null; let drawn = '';
/** Keep the open sheet up to date. */
export function refreshPhone() {
  const now = JSON.stringify(app.s.phone);
  if (live && now !== drawn) { drawn = now; live.redraw(); }
}

export function iphoneSheet() {
  let key = ''; let code = ''; let error = ''; let taken = false; let link = null;
  const look = async () => { link = await cmd('phoneLink'); live?.redraw(); };
  const go = async (anew = false) => {
    if (app.s.phone.step) return;
    if (taken && !anew && !readCode(code)) { error = 'A code has 25 letters and numbers. Your iPhone shows it in its settings, under Code.'; live.redraw(); return; }
    error = '';
    const r = await window.ripen.cmd('setUpPhone', { key, code: taken && !anew ? readCode(code) : null, anew });
    if (r.error) error = r.error; else if (r.value === 'taken') taken = true; else { key = ''; code = ''; taken = false; await look(); }
    live?.redraw();
  };
  const field = (label, value, input, more = {}) => {
    const box = h('input', { type: 'text', value, placeholder: label, 'aria-label': label, autocomplete: 'off', spellcheck: 'false', disabled: !!app.s.phone.step, oninput: () => input(box.value), onkeydown: (e) => { if (e.key === 'Enter') go(); }, ...more });
    return box;
  };

  const steps = (me) => {
    const { step } = app.s.phone;
    return [h('p', { class: 'prose' }, 'Start sessions, write your tasks and tick off your habits on your iPhone. It and your Mac stay in step through a small web app that belongs to you, in a free account at Cloudflare.'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Make a free Cloudflare account and confirm your email address. You don’t need a website or a paid plan. ', h('button', { class: 'btn', onclick: () => cmd('openCloudflare', 'account') }, 'Open')),
        h('li', {}, 'Make a key for Ripen. The page is filled in already, so press ', h('b', {}, 'Continue to summary'), ', then ', h('b', {}, 'Create token'), ', and copy the key. ', h('button', { class: 'btn', onclick: () => cmd('openCloudflare', 'key') }, 'Open')),
        h('li', {}, 'Paste the key here.')),
      field('Key from Cloudflare', key, (v) => { key = v; }, { type: 'password', autofocus: !taken }),
      taken && [h('p', { class: 'prose' }, 'Ripen is online in this account already. Enter the code that your iPhone or your other Mac shows. If you no longer have it, start over: your iPhone then has to be connected again, and nothing on this Mac is lost.'),
        field('Code', code, (v) => { code = v; }, { autofocus: true })],
      step ? h('p', { class: 'prose', role: 'status' }, DOING[step]) : error && h('p', { class: 'error', role: 'alert' }, error),
      h('p', { class: 'empty' }, 'What goes over Cloudflare is locked with a code that only your devices have. The key stays on this Mac, and is not in iCloud or in a backup.'),
      h('footer', {}, taken && h('button', { class: 'btn quiet push', disabled: !!step, onclick: () => go(true) }, 'Start Over'), h('button', { class: 'btn', onclick: () => me.close() }, step ? 'Close' : 'Cancel'), h('button', { class: 'btn primary', disabled: !!step, onclick: () => go() }, step ? 'Connecting…' : 'Connect'))];
  };

  const picture = (text) => {
    const m = qr(text); const n = m.length + 8;
    return svg('svg', { class: 'qr', viewBox: `0 0 ${n} ${n}`, role: 'img', 'aria-label': 'Code for the camera of your iPhone', 'shape-rendering': 'crispEdges' }, svg('path', { d: m.flatMap((r, y) => r.map((v, x) => (v ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('') }));
  };
  const connected = (me) => {
    const { line, at, phones, error: wrong } = app.s.phone;
    const copy = (text) => navigator.clipboard.writeText(text).then(() => toast('Copied'));
    return [h('div', { class: 'phone-link' }, link ? picture(link.link) : h('div', { class: 'qr' }),
      h('ol', { class: 'steps' },
        h('li', {}, 'Point the camera of your iPhone at this picture, and open the link.'),
        h('li', {}, 'Tap ', h('b', {}, 'Share'), ', then ', h('b', {}, 'Add to Home Screen'), '.'),
        h('li', {}, 'Open Ripen from the Home Screen. It may ask for this code:', link && h('span', { class: 'phone-code' }, link.code), h('button', { class: 'btn', onclick: () => copy(link.code) }, 'Copy')),
        h('li', {}, 'Tap ', h('b', {}, 'Turn On'), ' there to hear when a session is over.'))),
    app.s.settings.quiet && app.s.quiet && h('p', { class: 'empty' }, 'This Mac turns on Do Not Disturb while you focus. If your iPhone shares it, allow Ripen there, in Settings > Focus > Do Not Disturb > Apps.'),
    h('p', { class: 'empty' }, 'Treat the picture and the code like a password. Whoever has them can read and change your tasks, habits and sessions.'),
    h('p', { class: line === 'on' ? 'prose' : 'error', role: 'status' }, line === 'on' ? `Up to date at ${fmtTime(at, app.s.settings.hour24)}.${phones ? ` ${phones === 1 ? 'One phone gets' : `${phones} phones get`} notifications.` : ''}` : wrong || 'Looking for a connection…'),
    h('footer', {}, h('button', { class: 'btn quiet push', onclick: () => confirmSheet('Disconnect your iPhone?', 'Ripen on the iPhone stops working. Everything stays on this Mac.', 'Disconnect', async () => { await cmd('disconnectPhone'); link = null; me.redraw(); }) }, 'Disconnect'),
      line !== 'on' && line !== 'code' && h('button', { class: 'btn', onclick: () => cmd('syncPhone') }, 'Try Again'), h('button', { class: 'btn primary', autofocus: true, onclick: () => me.close() }, 'Done'))];
  };

  drawn = JSON.stringify(app.s.phone);
  live = sheet('Ripen on Your iPhone', (me) => (online() && !app.s.phone.step ? connected(me) : steps(me)), { width: 520, onClose: () => { live = null; } });
  if (online()) look();
}
