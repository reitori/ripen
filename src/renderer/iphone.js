// Ripen on the phone: the steps that put the phone app online in the person's own Cloudflare account, then a picture
// that lets one phone in, and later the way to lock it out. The Mac's part of it is in main/iphone.js.
import { cmd, confirmSheet, h, sheet, svg, toast } from './ui.js';
import { app } from './state.js';
import { fmtTime, shortDate } from '../shared/stats.js';
import { qr } from '../shared/qr.js';
import { computer } from './words.js';

const online = () => !!app.s.phone.url;
/** For the row in Settings. */
export const phoneState = () => (!online() ? 'Off' : { on: 'Connected', off: 'No connection', code: 'Disconnected', flood: 'Paused' }[app.s.phone.line]);

const DOING = { online: 'Putting Ripen online…', address: 'It is online. A new address can take a few minutes to work…', connect: 'Connecting…' };
let live = null; let drawn = '';
/** Keep the open sheet up to date. */
export function refreshPhone() {
  const now = JSON.stringify(app.s.phone);
  if (live && now !== drawn) { drawn = now; live.redraw(); }
}

export function phoneSheet() {
  let key = ''; let error = ''; let taken = false;
  let ticket = null; let asking = false; let over; // the picture and the code for one phone: null before, false if there was no connection
  const joined = () => app.s.phone.joined;
  /** Ask for a new picture. It works for one phone and for ten minutes. */
  const invite = async () => {
    if (asking) return;
    asking = true; clearTimeout(over); const before = joined()?.n || 0;
    const got = await cmd('invitePhone'); asking = false;
    ticket = got ? { ...got, before } : false;
    if (got) over = setTimeout(() => live?.redraw(), got.until - Date.now() + 50);
    live?.redraw();
  };
  const go = async (anew = false) => {
    if (app.s.phone.step) return;
    error = '';
    const r = await window.ripen.cmd('setUpPhone', { key, anew });
    if (r.error) error = r.error; else if (r.value === 'taken') taken = true; else { key = ''; taken = false; ticket = null; }
    live?.redraw();
  };

  const steps = (me) => {
    const { step } = app.s.phone;
    const field = h('input', { type: 'password', value: key, placeholder: 'Key from Cloudflare', 'aria-label': 'Key from Cloudflare', autocomplete: 'off', spellcheck: 'false', autofocus: !taken, disabled: !!step, oninput: () => { key = field.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !taken) go(); } });
    return [h('p', { class: 'prose' }, `Start sessions, write your tasks and tick off your habits on Android or iPhone. Your phone and your ${computer()} stay in step through a small web app that belongs to you, in a free account at Cloudflare.`),
      h('ol', { class: 'steps' },
        h('li', {}, 'Make a free Cloudflare account and confirm your email address. You don’t need a website or a paid plan. ', h('button', { class: 'btn', onclick: () => cmd('openCloudflare', 'account') }, 'Open')),
        h('li', {}, 'Make a key for Ripen. The page is filled in already, so press ', h('b', {}, 'Continue to summary'), ', then ', h('b', {}, 'Create token'), ', and copy the key. ', h('button', { class: 'btn', onclick: () => cmd('openCloudflare', 'key') }, 'Open')),
        h('li', {}, 'Paste the key here.')),
      field,
      step ? h('p', { class: 'prose', role: 'status' }, DOING[step])
        : error ? h('p', { class: 'error', role: 'alert' }, error)
          : taken && h('p', { class: 'prose', role: 'alert' }, `Ripen is online in this account already, for another computer or from an earlier time. You can use it here instead. Phones that were connected to it are then locked out, and nothing on either computer is lost.`),
      h('p', { class: 'empty' }, `What goes over Cloudflare is locked, and only your devices can open it. The key stays on this ${computer()}, and is not in iCloud or in a backup. Turn on two-factor sign-in at Cloudflare, because whoever gets into that account can change the phone app.`),
      h('footer', {}, h('button', { class: 'btn', onclick: () => me.close() }, step ? 'Close' : 'Cancel'), h('button', { class: 'btn primary', disabled: !!step, onclick: () => go(taken) }, step ? 'Connecting…' : taken ? 'Use It Here' : 'Connect'))];
  };

  const picture = (text) => {
    const m = qr(text); const n = m.length + 8;
    return svg('svg', { class: 'qr', viewBox: `0 0 ${n} ${n}`, role: 'img', 'aria-label': 'QR code to connect your phone', 'shape-rendering': 'crispEdges' }, svg('path', { d: m.flatMap((r, y) => r.map((v, x) => (v ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('') }));
  };
  /** The way in for one phone. */
  const letIn = () => {
    const old = ticket && ticket.until <= Date.now(); const copy = (text) => navigator.clipboard.writeText(text).then(() => toast('Copied'));
    return h('div', { class: 'phone-link' },
      ticket && !old ? picture(ticket.link) : h('div', { class: 'qr' }, ticket !== null && h('button', { class: 'btn', onclick: invite }, old ? 'New Picture' : 'Try Again')),
      h('ol', { class: 'steps' },
        h('li', {}, 'Scan with your phone. The link works once for ten minutes.'),
        h('li', {}, h('b', {}, 'Android'), ' — Open in Chrome. Once connected, choose Install from the browser menu.'),
        h('li', {}, h('b', {}, 'iPhone'), ' — Copy the code, tap Share, then Add to Home Screen. Open Ripen from there.'),
        h('li', {}, 'Enter this code if asked.', ticket && !old && [h('span', { class: 'phone-code' }, ticket.code), h('button', { class: 'btn', onclick: () => copy(ticket.code) }, 'Copy')]),
        h('li', {}, 'Tap ', h('b', {}, 'Turn On'), ' for notifications when a session ends.')));
  };
  const row = (text, action, run) => h('div', { class: 'phone-row' }, h('p', { class: 'prose' }, text), h('button', { class: 'btn', onclick: run }, action));
  const lockOut = () => confirmSheet('Lock out every phone?', 'Phones that were connected so far can’t read or change anything any more, and Ripen on them clears itself the next time it is opened with a connection. After that you connect yours again.', 'Lock Out', async () => {
    ticket = null; const told = await cmd('lockOutPhones'); toast(told ? 'Every phone is locked out' : 'Ripen locks them out as soon as there is a connection'); live?.redraw();
  });
  const leave = async (me) => {
    const done = () => { ticket = null; me.redraw(); };
    if (await cmd('disconnectPhone') !== false) { done(); return; }
    confirmSheet('There is no connection.', `The service doesn’t know yet, so your phone keeps what it has. Try again later, or disconnect only this ${computer()}.`, `Disconnect This ${computer()}`, async () => { await cmd('disconnectPhone', true); done(); });
  };
  const connected = (me) => {
    const { line, at, phones, error: wrong, locking } = app.s.phone; const since = joined(); const { hour24 } = app.s.settings;
    if (ticket && (since?.n || 0) > ticket.before) { ticket = null; clearTimeout(over); }
    if (!since && !locking && ticket === null && line === 'on') invite();
    return [
      locking ? h('p', { class: 'prose', role: 'status' }, 'Your phones are being locked out. Until the service knows, Ripen takes nothing from them.')
        : ticket !== null || !since ? letIn()
          : row(`${since.n > 1 ? `${since.n} phones were connected, the last one on` : 'Your phone has been connected since'} ${shortDate(since.at)}, ${fmtTime(since.at, hour24)}.`, 'Connect Another…', invite),
      since && row('Lost your phone, or is there a phone that isn’t yours?', 'Lock Out…', lockOut),
      !locking && app.s.settings.quiet && app.s.quiet && h('p', { class: 'empty' }, `This ${computer()} turns on Do Not Disturb while you focus. If your iPhone shares it, allow Ripen there, in Settings > Focus > Do Not Disturb > Apps.`),
      h('p', { class: line === 'on' ? 'prose' : 'error', role: 'status' }, line === 'on' ? `Up to date at ${fmtTime(at, hour24)}.${phones ? ` ${phones === 1 ? 'One phone gets' : `${phones} phones get`} notifications.` : ''}` : wrong || 'Looking for a connection…'),
      h('footer', {}, h('button', { class: 'btn quiet push', onclick: () => confirmSheet('Disconnect your phones?', `Ripen stops syncing and clears its data on all connected phones. Everything stays on this ${computer()}.`, 'Disconnect', () => leave(me)) }, 'Disconnect'),
        line !== 'on' && line !== 'code' && h('button', { class: 'btn', onclick: () => cmd('syncPhone') }, 'Try Again'), h('button', { class: 'btn primary', autofocus: true, onclick: () => me.close() }, 'Done'))];
  };

  drawn = JSON.stringify(app.s.phone);
  live = sheet('Ripen on Your Phone', (me) => (online() && !app.s.phone.step ? connected(me) : steps(me)), { width: 520, onClose: () => { live = null; clearTimeout(over); } });
}
