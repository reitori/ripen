// Runs against a service that is up already: `npx wrangler dev --var TEST_PUSH:http://127.0.0.1:9797`, which this
// test empties. SERVICE names another address.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fromBase64, toBase64 } from '../../src/shared/base64.js';
import { keysOf, newCode, open, seal } from '../../src/shared/phone-link.js';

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

let mine; let other;
before(async () => {
  server = createServer((q, r) => { const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', async () => {
    pushes.push({ at: Date.now(), to: q.url, headers: q.headers, message: await unlock(new Uint8Array(Buffer.concat(parts))) });
    r.writeHead(answer.length > 1 ? answer.shift() : answer[0]).end(); }); });
  await new Promise((up) => { server.listen(9797, '127.0.0.1', up); });
  mine = await keysOf(process.env.CODE || '0'.repeat(25)); other = await keysOf(newCode());
  await ask(mine, 'forget');
});
after(async () => { await ask(mine, 'forget'); server.close(); });

test('one person claims it, and nobody else gets in', async () => {
  assert.equal((await ask(mine, 'sync')).error, 'unclaimed');
  assert.equal((await ask(mine, 'claim')).ok, true);
  assert.equal((await ask(mine, 'claim')).ok, true);
  assert.deepEqual([(await ask(other, 'claim')).status, (await ask(other, 'sync')).status, (await ask(null, 'sync')).status, (await ask(other, 'forget')).status], [403, 401, 401, 401]);
  assert.equal((await ask(mine, 'sync')).rev, 0);
  assert.equal((await ask(mine, 'nothing')).status, 404);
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
  for (let n = 0; n < 3; n++) await ask(mine, 'sync', { since: 0, records: Array.from({ length: 400 }, (_, i) => rec(`m${n}-${i}`, 1)) });
  let since = 3; const got = new Set(); let rounds = 0;
  for (;;) { const r = await ask(mine, 'sync', { since }); r.records.forEach((x) => got.add(x.id)); since = r.rev; rounds += 1; if (!r.more) break; }
  assert.equal(got.size, 1200); assert.equal(rounds, 3);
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
});

test('a phone that has signed off is forgotten, and a busy push server is asked again', async () => {
  const run = (at, ring) => ask(mine, 'sync', { since: 1e6, records: [rec('run', at, { ring })] });
  assert.equal((await ask(mine, 'phone', { ...phone('b'), off: true })).phones, 1);
  pushes.length = 0; answer = [503, 201]; await run(5, { at: Date.now() + 100, say: 'break' }); await wait(3800);
  assert.equal(pushes.length, 2); assert.equal((await ask(mine, 'sync', { since: 1e6 })).phones, 1);
  answer = [410]; await run(6, { at: Date.now() + 100, say: 'break' }); await wait(600);
  assert.equal((await ask(mine, 'sync', { since: 1e6 })).phones, 0); answer = [201];
});

test('starting over leaves nothing behind', async () => {
  const sealed = await seal(mine, 'task', { id: 'x', text: 'secret', updatedAt: 1 }); assert.ok(await open(mine, sealed));
  await ask(mine, 'forget'); assert.equal((await ask(mine, 'sync')).error, 'unclaimed');
  assert.equal((await ask(other, 'claim')).ok, true); assert.deepEqual((await ask(other, 'sync')).records, []); await ask(other, 'forget');
});
