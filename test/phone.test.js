import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { phoneApp } from '../phone/files.mjs';
import { Phone } from '../src/main/phone.js';
import { hashOf, keysOf, open, readCode, seal } from '../src/shared/phone-link.js';
import { qr } from '../src/shared/qr.js';

test('the installed phone app opens offline at the root without an invitation in its launch URL', () => {
  const { files } = phoneApp();
  const manifest = JSON.parse(files.get('manifest.webmanifest'));
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  const worker = files.get('sw.js').toString();
  const cached = JSON.parse(worker.match(/const FILES = (\[.*?\]);/)[1]);
  assert.ok(cached.includes(manifest.start_url));
  for (const size of [192, 512]) {
    const { src } = manifest.icons.find((icon) => icon.sizes === `${size}x${size}`);
    assert.ok(files.has(src) && cached.includes(`/${src}`));
  }
});

const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-phone-')), 'phone.json');
const soon = (ms = 20) => new Promise((r) => { setTimeout(r, ms); });
const until = async (f) => { for (let i = 0; i < 200; i += 1) { const got = await f(); if (got) return got; await soon(5); } throw new Error(`not in time: ${f}`); };
class Line { constructor(url, [, secret]) { Line.last = this; this.secret = secret; } close() { this.closed = true; } send() {} }
const URL_ = 'https://ripen.t.workers.dev'; const yes = { body: { ok: true } };
/** A Mac with a service that gives these answers to `open`, one after the other. `c.news` is what the next `sync` brings. */
function mac(opens = [yes], over = {}) {
  const c = { steps: [], asked: [], warned: [], news: [], known: null };
  const fetch = async (url, { body, headers, redirect }) => {
    const what = url.split('/api/')[1]; const got = JSON.parse(body); c.asked.push({ what, body: got, secret: headers.Authorization.replace('Bearer ', ''), redirect });
    if (c.down) throw new TypeError('fetch failed');
    if (c.says) { const r = c.says(what); if (r) return r; }
    if (what === 'open') { const a = opens.length > 1 ? opens.shift() : opens[0]; if (a === 'line') throw new TypeError('fetch failed'); if (a.body?.ok) c.known = got.who; return Response.json(a.body || {}, { status: a.status || 200 }); }
    if (what === 'invite') { c.letter = got; return Response.json({ ends: 600000 }); }
    if (what === 'sync') { const records = c.news; c.news = []; return Response.json({ records, rev: 0, phones: 0, joined: c.joined }); }
    return Response.json({ ok: true });
  };
  c.phone = new Phone({ file: over.file || file(), records: () => [], take: () => true, fetch, WebSocket: Line, wait: async () => {}, warn: (w) => c.warned.push(w), online: { putOnline: async (key, { owner }) => { c.owner = owner; return { url: URL_, version: 'old' }; }, known: async () => true }, changed: () => { const { step } = c.phone.state(); if (c.steps.at(-1) !== step) c.steps.push(step); }, ...over });
  c.did = (what) => c.asked.filter((a) => a.what === what);
  c.kept = () => JSON.parse(fs.readFileSync(c.phone.file, 'utf8'));
  return c;
}

test('setting up waits for a new address, then keeps the secrets where only this person can read them', async () => {
  const c = mac(['line', { status: 404 }, { body: { error: 'code' }, status: 401 }, yes]); const { phone } = c;
  await phone.setUp(' the-key \n'); phone.stop();
  assert.deepEqual(c.steps, ['online', 'address', 'connect', null]); assert.equal(phone.state().url, URL_);
  assert.equal(fs.statSync(phone.file).mode & 0o777, 0o600); const kept = c.kept(); assert.equal(kept.key, 'the-key');
  assert.equal(c.owner, await hashOf(kept.owner)); assert.equal(c.known, await hashOf((await keysOf(kept.code)).token)); // the service gets to know both only by their marks
  const seen = JSON.stringify([phone.state(), c.asked.map((a) => a.body)]); for (const secret of [kept.owner, kept.code, kept.key]) assert.ok(secret.length > 5 && !seen.includes(secret));
  assert.ok(c.asked.every((a) => a.redirect === 'error' && a.secret === kept.owner)); assert.equal(Line.last.secret, kept.owner); // no answer can send it somewhere else
});

test('what goes wrong while setting up leaves everything as it was', async () => {
  const taken = mac([yes], { online: { putOnline: async () => { throw Object.assign(new Error('x'), { why: 'taken' }); } } }); await assert.rejects(taken.phone.setUp('k'), (e) => e.why === 'taken'); assert.equal(taken.phone.state().url, undefined); assert.equal(taken.phone.state().step, null);
  const never = mac(['line']); await assert.rejects(never.phone.setUp('k'), /could not reach/); assert.equal(never.asked.length, 25);
  assert.deepEqual(Object.keys(never.kept()), ['owner']); const { owner } = never.kept(); const again = mac([yes], { file: never.phone.file }); await again.phone.setUp('k'); again.phone.stop(); assert.equal(again.kept().owner, owner); // the service is this Mac's already
});

test('a new Ripen brings its phone app online, once', async () => {
  let n = 0; const { version } = phoneApp(); const { phone } = mac([yes], { online: { putOnline: async () => { n += 1; return { url: URL_, version: n === 1 ? 'old' : version }; }, known: async () => true } });
  await phone.setUp('k'); await phone.refresh(); assert.equal(n, 2); await phone.refresh(); assert.equal(n, 2); phone.stop();
});

test('a phone is let in with a code of its own, and the one that stays is never on the screen', async () => {
  const c = mac(); await c.phone.connect(URL_); await until(() => c.phone.at);
  const { link, code, until: end } = await c.phone.invite(); const { code: stays } = c.kept();
  assert.ok(link.startsWith(`${URL_}/#`)); assert.equal(readCode(link), readCode(code)); assert.notEqual(readCode(code), stays); assert.ok(end - Date.now() <= 600000);
  const keys = await keysOf(readCode(code)); assert.equal(c.letter.who, await hashOf(keys.token)); const [kind, letter] = await open(keys, c.letter.box); assert.equal(kind, 'letter'); assert.equal(letter.code, stays);
  assert.ok(!JSON.stringify(c.letter).includes(stays) && !JSON.stringify(c.letter).includes(readCode(code)));
  assert.deepEqual(c.warned, []); await Line.last.onmessage({ data: JSON.stringify({ from: 0, rev: 0, records: [], joined: { n: 1, at: 5 } }) }); assert.deepEqual(c.warned, ['joined']); assert.deepEqual(c.phone.state().joined, { n: 1, at: 5 }); c.phone.stop();
});

test('locking out ends the old code at once, even before the service knows', async () => {
  const took = []; const c = mac([yes], { take: (k, r) => { took.push(r.id); return true; } }); await c.phone.connect(URL_); await until(() => c.phone.at && !c.phone.busy);
  const old = await keysOf(c.kept().code); const task = (id) => seal(old, 'task', { id, text: 'x', created: 1, updatedAt: Date.now() }); const say = async (r) => Line.last.onmessage({ data: JSON.stringify({ from: 0, rev: 0, records: [r] }) });
  await say(await task('before')); assert.deepEqual(took, ['before']);
  c.down = true; assert.equal(await c.phone.lockOut(), false); assert.equal(c.phone.state().locking, true); assert.equal(await c.phone.invite(), null); await say(await task('after')); assert.deepEqual(took, ['before']); c.phone.stop();
  const later = mac([yes], { file: c.phone.file, take: (k, r) => { took.push(r.id); return true; } }); later.news = [await task('after')]; later.phone.start(); await until(() => later.phone.at && !later.phone.busy); // also after a restart
  assert.deepEqual(later.asked.slice(0, 2).map((a) => a.what), ['open', 'sync']); assert.equal(later.phone.state().locking, false); assert.deepEqual(took, ['before']); assert.equal(later.known, await hashOf((await keysOf(later.kept().code)).token)); assert.notEqual(later.known, await hashOf(old.token)); later.phone.stop();
});

test('disconnecting says so when the service could not be told', async () => {
  const c = mac(); await c.phone.connect(URL_); c.down = true; assert.equal(await c.phone.disconnect(), false); assert.ok(c.phone.state().url); assert.equal(await c.phone.disconnect(true), true); assert.equal(c.phone.state().url, undefined); assert.deepEqual(Object.keys(c.kept()), ['owner']);
  const gone = mac(); await gone.phone.connect(URL_); gone.says = () => Response.json({ error: 'code' }, { status: 401 }); assert.equal(await gone.phone.disconnect(), true);
});

test('what makes no sense is thrown away, and far too much of it cuts the line', async () => {
  const took = []; const c = mac([yes], { take: (k, r) => { took.push(r.id); return true; } }); await c.phone.connect(URL_); await until(() => c.phone.at && !c.phone.busy);
  const keys = await keysOf(c.kept().code); const now = Date.now(); const stranger = await keysOf('1'.repeat(25));
  c.news = [await seal(keys, 'task', { id: 'good', text: 'x', created: 1, updatedAt: now }), await seal(stranger, 'task', { id: 'a', text: 'x', created: 1, updatedAt: now }), await seal(keys, 'rating', { id: 'b', updatedAt: now }), { id: 'c', at: 1, data: 'junk' }];
  await c.phone.sync(); assert.deepEqual(took, ['good']); await until(() => c.did('sync').some((a) => a.body.drop.length)); const drops = c.did('sync').flatMap((a) => a.body.drop); assert.equal(drops.filter((d) => d.id === 'c').length, 1); assert.equal(drops.length, 4); // and the good one, which is on no list here
  for (const odd of ['not json', '{}', '{"records":5}', 'null', JSON.stringify({ records: [], from: 0, rev: 0, joined: { n: 'x' } })]) await Line.last.onmessage({ data: odd }); assert.deepEqual(c.warned, []);
  const line = Line.last; const many = await Promise.all(Array.from({ length: 700 }, (_, i) => seal(keys, 'task', { id: `t${i}`, text: 'x', created: 1, updatedAt: now })));
  await line.onmessage({ data: JSON.stringify({ from: 0, rev: 0, records: many }) }); assert.ok(took.length < 620); assert.deepEqual(c.warned, ['flood']); assert.equal(c.phone.state().line, 'flood'); assert.ok(line.closed);
  await until(() => !c.phone.busy); const asked = c.asked.length; c.phone.queue(); c.phone.wake(); await soon(200); assert.equal(c.asked.length, asked); // until somebody has looked at it
  await c.phone.retry(); assert.equal(c.phone.state().line, 'on'); c.phone.stop();
});

test('an answer that is far too long, or none at all, is only a bad connection', async () => {
  const c = mac(); await c.phone.connect(URL_); await until(() => c.phone.at && !c.phone.busy); let read = 0;
  c.says = () => new Response(new ReadableStream({ pull(s) { read += 1; if (read > 500) s.close(); else s.enqueue(new Uint8Array(65536)); } })); await c.phone.sync(); assert.equal(c.phone.state().line, 'off'); assert.ok(read < 40, `${read}`);
  for (const text of ['<html>', '5', '{"records":[],"rev":"x"}', '{"rev":1}']) { c.says = () => new Response(text); await c.phone.sync(); assert.equal(c.phone.state().line, 'off'); assert.equal(c.phone.s.rev, 0); } c.phone.stop();
});

test('a QR code', () => { // read back with a decoder (jsQR) when it was written, at every length up to 213
  const m = qr(`https://ripen.tomato-4f7k2q.workers.dev/#${'7K'.repeat(12)}X`);
  assert.equal(m.length, 37); assert.ok(m.every((r) => r.length === 37));
  assert.equal(createHash('sha256').update(m.map((r) => r.map(Number).join('')).join('\n')).digest('hex').slice(0, 16), '8a4e6a6396d2d465');
  assert.throws(() => qr('x'.repeat(214)), /Too long/);
});
