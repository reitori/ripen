// Runs against a service that is up already, and empties it. OWNER is the mark of the secret below:
// npx wrangler dev --var TEST_PUSH:http://127.0.0.1:9797 --var OWNER:6950df1962704ead20733418df924c40db679667c3d2ab56385a13d6d4f055a5
// SERVICE names another address.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fromBase64, toBase64 } from '../../src/shared/base64.js';
import { hashOf, keysOf, newCode, newSecret, open, seal } from '../../src/shared/phone-link.js';

const SERVICE = process.env.SERVICE || 'http://localhost:8787'; const PUSH = 'http://127.0.0.1:9797';
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const ask = async (keys, what, body = {}, method = 'POST') => {
  const r = await fetch(`${SERVICE}/api/${what}`, { method, headers: { Authorization: `Bearer ${keys?.token || ''}` }, body: method === 'POST' ? JSON.stringify(body) : undefined });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const rec = (id, at, more = {}) => ({ id, at, data: `${id}@${at}`, ...more });

// ---- A pretend push server that opens what it gets, as an iPhone would ----
const pushes = []; let answer = [201]; let server;
const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const p256dh = toBase64(await crypto.subtle.exportKey('raw', pair.publicKey)); const auth = toBase64(crypto.getRandomValues(new Uint8Array(16)));
async function unlock(body) {
  const te = new TextEncoder(); const salt = body.subarray(0, 16); const theirs = body.subarray(21, 86);
  const hk = async (s, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, pair.privateKey, 256);
  const secret = await hk(fromBase64(auth), shared, Buffer.concat([te.encode('WebPush: info\0'), fromBase64(p256dh), theirs]), 32);
  const key = await crypto.subtle.importKey('raw', await hk(salt, secret, te.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
  const text = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hk(salt, secret, te.encode('Content-Encoding: nonce\0'), 12) }, key, body.subarray(86)));
  assert.equal(text.at(-1), 2);
  return JSON.parse(new TextDecoder().decode(text.subarray(0, -1)));
}
const phone = (name) => ({ endpoint: `${PUSH}/${name}`, p256dh, auth });

const mac = { token: 'm'.repeat(43) }; // the secret of the Mac that the service belongs to
let mine; let other;
/** The Mac lets in whoever has these keys, and nobody else any more. */
const letIn = async (keys) => ask(mac, 'open', { who: await hashOf(keys.token) });
before(async () => {
  server = createServer((q, r) => { const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', async () => {
    pushes.push({ at: Date.now(), to: q.url, headers: q.headers, message: await unlock(new Uint8Array(Buffer.concat(parts))) });
    r.writeHead(answer.length > 1 ? answer.shift() : answer[0]).end(); }); });
  await new Promise((up) => { server.listen(9797, '127.0.0.1', up); });
  mine = await keysOf(newCode()); other = await keysOf(newCode());
  await ask(mac, 'forget');
});
after(async () => { await ask(mac, 'forget'); server.close(); });

test('an empty service belongs to the Mac that put it online, and nobody else can claim it', async () => {
  for (const what of ['open', 'claim', 'invite', 'join', 'forget', 'sync', 'phone', 'test', 'nothing', '']) for (const who of [mine, other, null, { token: 'x' }, { token: `${mac.token}x` }]) assert.equal((await ask(who, what, { who: await hashOf(other.token) })).status, 401, what);
  assert.equal((await ask(mac, 'sync')).error, 'closed'); assert.equal((await ask(mac, 'open', { who: 'x' })).status, 400);
  assert.equal((await letIn(mine)).ok, true); assert.equal((await ask(mine, 'sync')).rev, 0); assert.equal((await ask(mac, 'sync')).rev, 0); assert.equal((await ask(other, 'sync')).status, 401);
  assert.equal((await fetch(`${SERVICE}/api/sync`, { headers: { Authorization: `Bearer ${mine.token}` } })).status, 404); // only a POST
  const r = await fetch(`${SERVICE}/api/sync`, { method: 'POST', headers: { Authorization: `Bearer ${mine.token}`, Origin: 'https://example.com' }, body: '{}' }); assert.equal(r.headers.get('access-control-allow-origin'), null); assert.equal(r.headers.get('cache-control'), 'no-store'); // no other page can read it
});

test('a phone can only do what a phone does', async () => {
  for (const [what, body] of [['open', { who: await hashOf(other.token) }], ['invite', { who: await hashOf(other.token), box: rec('x', 1) }], ['forget', {}]]) assert.equal((await ask(mine, what, body)).status, 404, what);
  await ask(mine, 'sync', { records: [rec('keep', 5)] }); assert.equal((await ask(mine, 'sync', { drop: [{ id: 'keep', at: 9 }] })).status, 400); assert.equal((await ask(mine, 'sync')).records.length, 1); assert.equal((await ask(mine, 'sync')).joined, undefined);
  assert.equal((await ask(mac, 'phone', phone('a'))).status, 404); assert.equal((await letIn(mine)).ok, true);
});

test('the code on the screen lets one phone in, once', async () => {
  const [one, two] = [await keysOf(newCode()), await keysOf(newCode())]; const box = await seal(one, 'letter', { id: 'letter', code: 'x', updatedAt: Date.now() }); const invite = async (k) => ask(mac, 'invite', { who: await hashOf(k.token), box });
  assert.equal((await ask(one, 'join')).status, 401); assert.equal((await invite(one)).ends, 600000);
  assert.deepEqual([(await ask(two, 'join')).status, (await ask(one, 'sync')).status, (await ask(one, 'forget')).status], [401, 401, 401]); // it opens nothing but the letter
  const both = await Promise.all([ask(one, 'join'), ask(one, 'join'), ask(one, 'join')]); assert.deepEqual(both.map((r) => r.status).sort(), [200, 401, 401]); assert.equal((await open(one, both.find((r) => r.status === 200)))[1].code, 'x');
  assert.equal((await ask(one, 'join')).status, 401); assert.equal((await ask(mac, 'sync')).joined.n, 1);
  await invite(one); await invite(two); assert.equal((await ask(one, 'join')).status, 401); assert.equal((await ask(two, 'join')).status, 200); assert.equal((await ask(mac, 'sync')).joined.n, 2); // a new picture ends the one before
  await invite(one); await letIn(mine); assert.equal((await ask(one, 'join')).status, 401); // and so does Lock Out
});

test('locking out ends everything for the phones from before', async () => {
  await ask(mine, 'sync', { records: [rec('old', 5)] }); await ask(mine, 'phone', phone('a')); const ws = new WebSocket(`${SERVICE.replace('http', 'ws')}/api/live`, ['ripen', mine.token]); await new Promise((r) => { ws.onopen = r; }); const end = new Promise((r) => { ws.onclose = (e) => r(e.code); });
  await letIn(other); assert.equal(await end, 4001);
  assert.deepEqual([(await ask(mine, 'sync')).status, (await ask(mine, 'phone', phone('a'))).status, (await ask(mine, 'test')).status], [401, 401, 401]);
  const now = await ask(other, 'sync'); assert.deepEqual([now.records, now.phones, now.rev], [[], 0, 0]); await letIn(mine);
});

test('a time from far ahead, or too much of anything, is refused', async () => {
  for (const records of [[rec('a', Date.now() + 2 * 864e5)], [rec('a', Number.MAX_SAFE_INTEGER)], [rec('a', 1, { ring: { at: Date.now() + 9e8, say: 'short' } })], Array.from({ length: 201 }, (_, i) => rec(`m${i}`, 1))]) assert.equal((await ask(mine, 'sync', { records })).status, 400);
  assert.equal((await fetch(`${SERVICE}/api/sync`, { method: 'POST', headers: { Authorization: `Bearer ${mine.token}` }, body: 'x'.repeat(1024 * 1024 + 9) })).status, 413);
  for (const body of ['null', '5', '"x"', '{', '[]']) assert.ok([200, 400].includes((await fetch(`${SERVICE}/api/sync`, { method: 'POST', headers: { Authorization: `Bearer ${mine.token}` }, body })).status), body);
  let full; for (let n = 0; n < 25 && full !== 413; n += 1) full = (await ask(mine, 'sync', { since: 1e6, records: Array.from({ length: 200 }, (_, i) => rec(`f${n}-${i}`, 1)) })).status; assert.equal(full, 413);
  assert.equal((await ask(mac, 'sync', { since: 1e6, records: [rec('mac', 1)] })).status, 200); // the Mac still gets through
  const some = Array.from({ length: 200 }, (_, i) => ({ id: `f0-${i}`, at: 1 })); await ask(mac, 'sync', { drop: some }); assert.ok(!(await ask(mac, 'sync')).records.some((r) => r.id.startsWith('f0-'))); await letIn(mine);
});

test('the Mac takes away what is over, but nothing newer than it knows', async () => {
  await ask(mac, 'sync', { records: [rec('a', 5), rec('b', 5)] }); await ask(mine, 'sync', { records: [rec('b', 6)] });
  assert.deepEqual((await ask(mac, 'sync', { drop: [{ id: 'a', at: 5 }, { id: 'b', at: 5 }] })).records.map((r) => r.data), ['b@6']); await letIn(mine);
});

test('the newest copy wins, and each device gets what it has not seen', async () => {
  const a = await ask(mine, 'sync', { since: 0, records: [rec('a', 10), rec('b', 10)] });
  assert.equal(a.rev, 2); assert.deepEqual(a.records, []); assert.ok(a.key.length === 87);
  assert.deepEqual((await ask(mine, 'sync', { since: 0, records: [rec('a', 9)] })).records.map((r) => r.data), ['a@10', 'b@10']);
  const b = await ask(mine, 'sync', { since: 2, records: [rec('a', 11)] });
  assert.equal(b.rev, 3);
  assert.deepEqual((await ask(mine, 'sync', { since: 2 })).records, [rec('a', 11)]);
  for (const bad of [{ since: 'x' }, { records: {} }, { records: [{ id: 'a' }] }, { records: [rec('c', 1.5)] }, { records: [rec('c', 1, { data: 'x'.repeat(30000) })] }, { records: [rec('c', 1, { ring: { at: 1, say: 'rude' } })] }]) assert.equal((await ask(mine, 'sync', bad)).status, 400);
  assert.equal((await ask(mine, 'sync', { since: 0 })).rev, 3);
});

test('many records come in pages', async () => {
  for (let n = 0; n < 3; n++) await ask(mine, 'sync', { since: 0, records: Array.from({ length: 200 }, (_, i) => rec(`m${n}-${i}`, 1)) });
  let since = 3; const got = new Set(); let rounds = 0;
  for (;;) { const r = await ask(mine, 'sync', { since }); r.records.forEach((x) => got.add(x.id)); since = r.rev; rounds += 1; if (!r.more) break; }
  assert.equal(got.size, 600); assert.equal(rounds, 3);
});

test('news reaches an open line at once', async () => {
  const dial = (k) => new WebSocket(`${SERVICE.replace('http', 'ws')}/api/live`, ['ripen', k.token]);
  const no = dial(other); assert.equal(await new Promise((r) => { no.onopen = () => r('open'); no.onclose = () => r('closed'); no.onerror = () => r('closed'); }), 'closed');
  const ws = dial(mine); await new Promise((r) => { ws.onopen = r; }); const heard = []; ws.onmessage = (e) => heard.push(e.data);
  ws.send('ping'); const { rev } = await ask(mine, 'sync', { since: 0 }); // the first page
  await ask(mine, 'sync', { since: rev, records: [rec('live', 20)] }); await wait(150);
  assert.equal(heard[0], 'pong'); const news = JSON.parse(heard[1]);
  assert.deepEqual(news.records, [rec('live', 20)]); assert.equal(news.rev, news.from + 1);
  ws.close();
});

test('the phone is told when a session ends, once, and not after a pause', async () => {
  assert.equal((await ask(mine, 'phone', { ...phone('a'), endpoint: 'https://example.com/x' })).status, 400);
  assert.equal((await ask(mine, 'phone', { ...phone('a'), endpoint: 'https://push.apple.com.evil.com/x' })).status, 400);
  for (const endpoint of ['https://storage.googleapis.com/x', 'http://web.push.apple.com/x', 'https://web.push.apple.com:8443/x', 'https://a@example.com/', 7, null]) assert.equal((await ask(mine, 'phone', { ...phone('a'), endpoint })).status, 400);
  assert.equal((await ask(mine, 'phone', phone('a'))).phones, 1);
  assert.equal((await ask(mine, 'phone', phone('b'))).phones, 2);
  assert.equal((await ask(mine, 'test')).sent, 2);
  const [first] = pushes; assert.equal(first.message.web_push, 8030); assert.equal(first.message.notification.navigate, `${SERVICE}/`);
  assert.equal(first.headers.urgency, 'high'); assert.equal(first.headers.authorization, pushes[1].headers.authorization);
  const [head, claims, sig] = first.headers.authorization.match(/t=([^,]+)/)[1].split('.'); const { key } = await ask(mine, 'sync', { since: 1e6 });
  const c = JSON.parse(Buffer.from(claims, 'base64url')); assert.equal(c.aud, PUSH); assert.equal(c.sub, SERVICE); assert.ok(c.exp * 1000 - Date.now() < 864e5);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', fromBase64(key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), fromBase64(sig), new TextEncoder().encode(`${head}.${claims}`)));

  const run = (at, ring) => ask(mine, 'sync', { since: 1e6, records: [rec('run', at, { ring })] });
  pushes.length = 0; const end = Date.now() + 900;
  await run(1, { at: end, say: 'short' });
  await run(1, { at: end - 800, say: 'break' }); // an older copy changes nothing
  await wait(1500);
  assert.deepEqual(pushes.map((p) => p.message.notification.body), ['Time for a short break.', 'Time for a short break.']);
  assert.ok(Math.abs(pushes[0].at - end) < 400, `${pushes[0].at - end} ms off`);
  pushes.length = 0; await run(2, { at: Date.now() + 500, say: 'long' }); await run(3, null); await wait(900); assert.equal(pushes.length, 0);
  await run(4, { at: Date.now() - 3600e3, say: 'long' }); await wait(300); assert.equal(pushes.length, 0); // long over
  await run(5, { at: Date.now() + 200, say: 'still' }); await wait(700); assert.match(pushes[0].message.notification.title, /still working/); assert.equal((await run(6, { at: Date.now() + 200, say: 'whatever' })).status, 400);
});

test('a phone that has signed off is forgotten, and a busy push server is asked again', async () => {
  const run = (at, ring) => ask(mine, 'sync', { since: 1e6, records: [rec('run', at, { ring })] });
  assert.equal((await ask(mine, 'phone', { ...phone('b'), off: true })).phones, 1);
  pushes.length = 0; answer = [503, 201]; await run(7, { at: Date.now() + 100, say: 'break' }); await wait(3800);
  assert.equal(pushes.length, 2); assert.equal((await ask(mine, 'sync', { since: 1e6 })).phones, 1);
  answer = [410]; await run(8, { at: Date.now() + 100, say: 'break' }); await wait(600);
  assert.equal((await ask(mine, 'sync', { since: 1e6 })).phones, 0); answer = [201];
});

test('a phone is reminded once a day at its own time, and hears nothing after it has turned that off', async () => {
  const day = (t) => new Date(t).getUTCHours() * 60 + new Date(t).getUTCMinutes();
  for (const daily of [7, 'x', {}, { minute: -1, zone: 'UTC' }, { minute: 1440, zone: 'UTC' }, { minute: 1.5, zone: 'UTC' }, { minute: 5 }, { minute: 5, zone: 'x'.repeat(65) }]) assert.equal((await ask(mine, 'phone', { ...phone('a'), daily })).status, 400, JSON.stringify(daily));
  assert.equal((await ask(mine, 'phone', { ...phone('a'), daily: { minute: 5, zone: 'Mars/Base' } })).phones, 1); // still signed up for the rest
  if (Date.now() % 60e3 > 50e3) await wait(11e3); // so that the minute doesn't end while this is set up
  pushes.length = 0; answer = [201]; const soon = Math.floor(Date.now() / 60e3) * 60e3 + 60e3; const daily = { minute: day(soon), zone: 'UTC' };
  await ask(mine, 'phone', { ...phone('a'), daily }); await ask(mine, 'phone', { ...phone('b'), daily: { minute: day(soon), zone: 'Asia/Tokyo' } }); await ask(mine, 'phone', { ...phone('c'), daily }); await ask(mine, 'phone', { ...phone('c'), daily: null });
  const end = Date.now() + 1500; await ask(mine, 'sync', { since: 1e6, records: [rec('run', 20, { ring: { at: end, say: 'break' } })] }); await wait(2200); // a session ends before that, and rings as ever
  assert.deepEqual(pushes.map((p) => p.message.notification.tag), ['ripen', 'ripen', 'ripen']); pushes.length = 0; answer = [503, 201];
  await wait(soon - Date.now() + 1500); assert.deepEqual(pushes.map((p) => p.to), ['/a']); assert.ok(Math.abs(pushes[0].at - soon) < 700, `${pushes[0].at - soon} ms off`);
  await ask(mine, 'phone', phone('a')); await ask(mine, 'phone', { ...phone('a'), daily }); // signing up again changes nothing
  await wait(61e3); assert.deepEqual(pushes.map((p) => p.to), ['/a', '/a']); assert.match(pushes[1].message.notification.title, /your day/); assert.equal(pushes[1].headers.topic, 'rate'); // the push server was busy, so once more
  for (const n of ['a', 'b', 'c']) await ask(mine, 'phone', { ...phone(n), off: true }); answer = [201];
});

test('starting over leaves nothing behind', async () => {
  const sealed = await seal(mine, 'task', { id: 'x', text: 'secret', updatedAt: 1 }); assert.ok(await open(mine, sealed));
  await ask(mine, 'sync', { records: [sealed] }); await ask(mac, 'forget'); assert.equal((await ask(mine, 'sync')).error, 'code'); assert.equal((await ask(mac, 'sync')).error, 'closed');
  await letIn(other); assert.deepEqual((await ask(other, 'sync')).records, []);
});
