import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Google } from '../src/main/google.js';
import { readClient } from '../src/main/google-account.js';

const KEY = { id: '123456789012-abc123def456.apps.googleusercontent.com', secret: 'GOCSPX-made-up' };
const DAY = 864e5; const noon = new Date().setHours(12, 0, 0, 0);
const iso = (t) => new Date(t).toISOString();
const date = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));

/** A Google with one person, who says yes at the door unless told otherwise. */
function pretend() {
  const g = { labels: {}, off: false, out: false, asked: [], passes: 0, answer: 'yes', pass: null,
    calendars: [{ id: 'ada@example.com', summary: 'ada@example.com', primary: true, backgroundColor: '#9fe1e7' }, { id: 'home@group.calendar.google.com', summary: 'Home', summaryOverride: 'Our home', selected: true, backgroundColor: '#f83a22' }, { id: 'week@group.v.calendar.google.com', summary: 'Week numbers' }],
    events: { 'ada@example.com': [{ id: 'a', summary: 'Lunch', start: { dateTime: iso(noon) }, end: { dateTime: iso(noon + 36e5) } }], 'home@group.calendar.google.com': [{ id: 'b', summary: 'Bins', start: { date: date(noon) }, end: { date: date(noon + DAY) } }] } };
  g.open = async (url) => {
    const q = Object.fromEntries(new URL(url).searchParams); g.door = q;
    if (g.answer === 'never') return;
    const wrong = await fetch(`${q.redirect_uri}/?state=guess&code=evil`); assert.equal(wrong.status, 404); // somebody else at the door
    const odd = await fetch(`${q.redirect_uri}//`); assert.equal(odd.status, 404);
    g.said = fetch(`${q.redirect_uri}/?${new URLSearchParams(g.answer === 'yes' ? { state: q.state, code: 'code-1' } : { state: q.state, error: 'access_denied' })}`).then((r) => r.text()); // the page the person sees
  };
  const json = (status, x) => ({ status, text: JSON.stringify(x) });
  g.get = async (url, { method, headers = {}, body } = {}) => {
    const u = new URL(url); g.asked.push(u.pathname);
    if (u.host === 'oauth2.googleapis.com') {
      const q = Object.fromEntries(new URLSearchParams(body)); assert.equal(method, 'POST');
      if (q.client_secret !== KEY.secret || q.client_id !== KEY.id) return json(401, { error: 'invalid_client', error_description: 'The OAuth client was not found.' });
      if (q.grant_type === 'authorization_code') { assert.deepEqual([q.code, q.redirect_uri, createHash('sha256').update(q.code_verifier).digest('base64url')], ['code-1', g.door.redirect_uri, g.door.code_challenge]); }
      else if (g.out || q.refresh_token !== 'lasting') return json(400, { error: 'invalid_grant' });
      g.pass = `pass-${++g.passes}`;
      return json(200, { access_token: g.pass, expires_in: 3599, ...(q.grant_type === 'authorization_code' ? { refresh_token: 'lasting' } : {}) });
    }
    assert.equal(u.host, 'www.googleapis.com');
    if (headers.authorization !== `Bearer ${g.pass}`) return json(401, { error: { code: 401 } });
    if (g.off) return json(403, { error: { code: 403, status: 'PERMISSION_DENIED', errors: [{ reason: 'accessNotConfigured' }] } });
    if (u.pathname.endsWith('/calendarList')) return json(200, { items: g.calendars });
    if (!u.pathname.endsWith('/events')) { const l = g.labels[decodeURIComponent(u.pathname.split('/').at(-1))]; return l ? json(200, { labelProperties: { eventLabels: l } }) : json(500, {}); }
    const id = decodeURIComponent(u.pathname.split('/').at(-2)); g.span = [u.searchParams.get('timeMin'), u.searchParams.get('timeMax')];
    const all = g.events[id]; if (!all) return json(404, {});
    const at = Number(u.searchParams.get('pageToken') || 0); // one at a time, to try turning pages
    return json(200, { items: all.slice(at, at + 1), ...(at + 1 < all.length ? { nextPageToken: String(at + 1) } : {}) });
  };
  return g;
}
const today = [noon - DAY / 2, noon + DAY / 2];
const titles = (g) => g.between(...today).map((p) => p.title).sort();

test('google account: takes the key from the page or from the file, and says what is wrong with it', () => {
  assert.deepEqual(readClient({ id: ` ${KEY.id} `, secret: `${KEY.secret}\n` }), KEY);
  const file = JSON.stringify({ installed: { client_id: KEY.id, client_secret: KEY.secret, token_uri: 'https://elsewhere.example' } });
  assert.deepEqual(readClient({ text: file }), KEY); assert.deepEqual(readClient({ id: file }), KEY);
  assert.deepEqual(readClient({ id: KEY.id }), { id: KEY.id, secret: '' }); // Google may not ask for one
  assert.throws(() => readClient({ text: JSON.stringify({ web: { client_id: KEY.id } }) }), /Desktop app/);
  assert.throws(() => readClient({ text: '{}' }), /not the file/); assert.throws(() => readClient({ id: 'ada', secret: 'x' }), /Client ID/);
  assert.throws(() => readClient({ id: KEY.id, secret: KEY.id }), /Client secret/);
});

test('google account: signs in, follows the calendars, and keeps the key to itself', async () => {
  const there = pretend(); const dir = tmp(); const g = new Google(dir, there);
  await assert.rejects(g.signIn(), /needs the key/);
  g.account.use(KEY); await g.signIn();
  assert.deepEqual([there.door.scope, there.door.code_challenge_method, new URL(there.door.redirect_uri).hostname], ['https://www.googleapis.com/auth/calendar.readonly', 'S256', '127.0.0.1']);
  assert.match(await there.said, /connected/);
  const { account, calendars } = g.state();
  assert.deepEqual([account.on, account.email, account.trouble], [true, 'ada@example.com', null]);
  assert.deepEqual(calendars.map((c) => [c.name, c.on, c.color]), [['ada@example.com', true, '#039BE5'], ['Our home', true, '#D50000'], ['Week numbers', false, '#4684D4']]);
  assert.deepEqual(titles(g), ['Bins', 'Lunch']);
  const bins = g.between(...today).find((p) => p.title === 'Bins'); assert.deepEqual([bins.allDay, bins.start, bins.end - bins.start > 20 * 36e5], [true, new Date(noon).setHours(0, 0, 0, 0), true]);
  assert.ok(!/GOCSPX|lasting|pass-/.test(JSON.stringify(g.state())));
  for (const f of fs.readdirSync(path.join(dir, 'Google Calendar'))) assert.equal(fs.statSync(path.join(dir, 'Google Calendar', f)).mode & 0o777, 0o600, f);

  // After a restart: no new sign-in, a new pass, and the plans at once.
  const again = new Google(dir, there); assert.deepEqual(titles(again), ['Bins', 'Lunch']);
  there.calendars = there.calendars.slice(0, 2).concat({ id: 'new@group.calendar.google.com', summary: 'New', selected: true }); there.events['new@group.calendar.google.com'] = [];
  again.edit({ id: calendars[1].id, on: false, name: 'House' });
  there.events['ada@example.com'].push({ id: 'c', summary: 'Tea', start: { dateTime: iso(noon + 36e5) }, end: { dateTime: iso(noon + 72e5) } });
  await again.refresh(true);
  assert.deepEqual(again.state().calendars.map((c) => [c.name, c.on]), [['ada@example.com', true], ['House', false], ['New', true]]);
  assert.deepEqual(titles(again), ['Lunch', 'Tea']); // both pages, and not the calendar that is off
  there.pass = 'ended early'; await again.refresh(true); assert.equal(again.state().calendars[0].error, null);

  again.signOut();
  assert.deepEqual([again.state().calendars, again.state().account.on, fs.readdirSync(path.join(dir, 'Google Calendar'))], [[], false, ['account.json', 'calendars.json']]);
  assert.ok(!fs.readFileSync(path.join(dir, 'Google Calendar', 'account.json'), 'utf8').includes('lasting'));
  const back = new Google(dir, there); assert.equal(back.state().account.key, true); await back.signIn(); assert.deepEqual(titles(back), ['Lunch', 'Tea'].concat('Bins').sort()); // the key was still here
});

test('google account: looks further when somebody turns the pages', async () => {
  const there = pretend(); const g = new Google(tmp(), there); g.account.use(KEY); await g.signIn();
  const far = noon + 400 * DAY; there.events['ada@example.com'].push({ id: 'z', summary: 'Next year', start: { dateTime: iso(far) }, end: { dateTime: iso(far + 36e5) } });
  assert.ok(Date.parse(there.span[1]) < far); g.between(far - DAY, far + DAY); await g.refresh();
  assert.ok(Date.parse(there.span[1]) > far); assert.deepEqual(g.between(far - DAY, far + DAY).map((p) => p.title), ['Next year']);
});

test('google account: no, a wrong key, a calendar service that is off, and being signed out', async () => {
  const there = pretend(); const dir = tmp(); const g = new Google(dir, there);
  there.answer = 'no'; g.account.use(KEY); await assert.rejects(g.signIn(), /You said no/); assert.match(await there.said, /Nothing was connected/); assert.equal(g.state().account.on, false);
  there.answer = 'never'; const waiting = g.signIn(); await new Promise((r) => { setTimeout(r, 50); }); assert.equal(g.state().account.waiting, true); g.account.cancel(); await assert.rejects(waiting, (e) => e.cancelled); assert.equal(g.state().account.waiting, false);
  there.answer = 'yes'; g.account.use({ ...KEY, secret: 'cut-off' }); await assert.rejects(g.signIn(), /doesn’t know this key/); assert.equal(new Google(dir, there).state().account.on, false);
  there.off = true; g.account.use(KEY); await assert.rejects(g.signIn(), (e) => e.off); assert.deepEqual([g.state().account.on, g.state().account.trouble], [true, 'off']); assert.match(g.account.switchUrl(), /calendar-json.*project=123456789012$/);
  there.off = false; await g.refresh(true); assert.deepEqual([g.state().account.trouble, titles(g)], [null, ['Bins', 'Lunch']]);
  g.account.access = null; there.out = true; await g.refresh(true); assert.equal(g.state().account.trouble, 'out'); assert.match(g.state().calendars[0].error, /Sign in again/); assert.deepEqual(titles(g), ['Bins', 'Lunch']);
  there.out = false; await g.signIn(); assert.equal(g.state().account.trouble, null); // with the same key
});

test('google account: a calendar with a pasted address is not there twice', async () => {
  const there = pretend(); const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', `DTSTART:${iso(noon).replace(/[-:]|\.000/g, '')}`, 'SUMMARY:Lunch', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const address = 'https://calendar.google.com/calendar/ical/ada%40example.com/private-0123456789abcdef/basic.ics';
  const g = new Google(tmp(), { ...there, get: (url, o) => (url === address ? { status: 200, text: ics } : there.get(url, o)) });
  await g.add(address); g.edit({ id: g.state().calendars[0].id, name: 'Me' }); g.account.use(KEY); await g.signIn();
  assert.deepEqual(titles(g), ['Bins', 'Lunch']); assert.deepEqual(g.state().calendars.map((c) => [c.name, c.account]).slice(0, 2), [['Me', true], ['Our home', true]]);
  await g.add(address); assert.equal(g.state().calendars.length, 3); assert.ok(!JSON.stringify(g.list).includes('private-'));
});

test('google account: leaves out what was turned down, cancelled, or only says where the person works', async () => {
  const there = pretend(); const when = { start: { dateTime: iso(noon) }, end: { dateTime: iso(noon + 1) } };
  there.events['home@group.calendar.google.com'] = [{ id: '1', summary: 'No', ...when, attendees: [{ self: true, responseStatus: 'declined' }] }, { id: '2', status: 'cancelled' }, { id: '3', summary: 'Office', eventType: 'workingLocation', ...when }, { id: '4', ...when, attendees: [{ self: true, responseStatus: 'needsAction' }] }];
  const g = new Google(tmp(), there); g.account.use(KEY); await g.signIn(); assert.deepEqual(titles(g), ['(No title)', 'Lunch']);
});

test('google account: plans have the colors that they have at Google', async () => {
  const there = pretend(); const dir = tmp(); const g = new Google(dir, there); const [ada, home] = ['ada@example.com', 'home@group.calendar.google.com'];
  const at = (id, more) => ({ id, summary: id, start: { dateTime: iso(noon) }, end: { dateTime: iso(noon + 36e5) }, ...more });
  there.events[ada] = [at('plain'), at('basil', { colorId: '10' }), at('labelled', { eventLabelId: 'l1', colorId: '3' }), at('odd', { colorId: '99', eventLabelId: 'gone' })];
  there.labels[ada] = [{ id: 'l1', name: 'Family', backgroundColor: '#ff4fa3' }, { id: 'l2', backgroundColor: 'url(x)' }]; there.events[home] = [at('grape', { colorId: '3', eventLabelId: 'l1' })];
  const colors = (from) => Object.fromEntries(from.between(...today).map((p) => [p.title, p.color]));
  g.account.use(KEY); await g.signIn();
  const right = { plain: '#039BE5', basil: '#0B8043', labelled: '#ff4fa3', odd: '#039BE5', grape: '#8E24AA' }; // the labels of the second calendar can't be read, so the older color counts
  assert.deepEqual(colors(g), right); assert.deepEqual(colors(new Google(dir, there)), right);
  delete there.labels[ada]; await g.refresh(true); assert.deepEqual(colors(g), right); // a moment without an answer changes nothing

  // The calendar's color follows Google, until the person picks one here, and again once they pick Google's.
  const [c] = g.state().calendars; const now = () => { const { color, theirs } = g.state().calendars[0]; return [color, theirs]; };
  there.calendars[0].backgroundColor = '#123456'; await g.refresh(true); assert.deepEqual(now(), ['#123456', '#123456']); assert.equal(colors(g).plain, '#123456');
  g.edit({ id: c.id, color: '#CA6C27' }); there.calendars[0].backgroundColor = '#16a765'; await g.refresh(true); assert.deepEqual(now(), ['#CA6C27', '#0B8043']); assert.deepEqual([colors(g).plain, colors(g).basil], ['#CA6C27', '#0B8043']);
  g.edit({ id: c.id, color: '#0B8043' }); there.calendars[0].backgroundColor = '#9fe1e7'; await g.refresh(true); assert.deepEqual(now(), ['#039BE5', '#039BE5']);
  delete g.list[0].theirs; g.list[0].color = '#9fe1e7'; await g.refresh(true); assert.deepEqual(now(), ['#039BE5', '#039BE5']); // signed in with an earlier Ripen
});
