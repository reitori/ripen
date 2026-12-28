import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { phoneApp } from '../phone/files.mjs';
import { Phone } from '../src/main/phone.js';
import { qr } from '../src/shared/qr.js';

const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-phone-')), 'phone.json');
class Line { close() {} send() {} }
/** A Mac with a service that gives these answers to `claim`, one after the other, and nothing new to `sync`. */
function mac(claims, over = {}) {
  const steps = []; const asked = [];
  const fetch = async (url) => {
    asked.push(url); if (!url.endsWith('/claim')) return Response.json({ records: [], rev: 0, phones: 0 });
    const a = claims.length > 1 ? claims.shift() : claims[0]; if (a === 'line') throw new TypeError('fetch failed'); return Response.json(a.body || {}, { status: a.status || 200 });
  };
  const phone = new Phone({ file: file(), records: () => [], take() {}, fetch, WebSocket: Line, wait: async () => {}, online: { putOnline: async () => ({ url: 'https://ripen.t.workers.dev', version: 'old' }), known: async () => true }, changed: () => { const { step } = phone.state(); if (steps.at(-1) !== step) steps.push(step); }, ...over });
  return { phone, steps, asked };
}
const yes = { body: { ok: true } };

test('setting up waits for a new address, then keeps address, code and key where only this person can read them', async () => {
  const { phone, steps } = mac(['line', { status: 404 }, { body: {} }, yes]);
  await phone.setUp(' the-key \n'); phone.stop();
  assert.deepEqual(steps, ['online', 'address', 'connect', null]);
  const { url, line, own, code } = phone.state(); assert.equal(url, 'https://ripen.t.workers.dev'); assert.ok(own); assert.equal(code, undefined); assert.ok(line);
  assert.equal(fs.statSync(phone.file).mode & 0o777, 0o600); const kept = JSON.parse(fs.readFileSync(phone.file, 'utf8')); assert.equal(kept.key, 'the-key'); assert.equal(kept.code, phone.code());
  assert.ok(!JSON.stringify(phone.state()).includes(phone.code()) && !JSON.stringify(phone.state()).includes('the-key'));
});

test('what goes wrong while setting up leaves everything as it was', async () => {
  const taken = mac([{ status: 403 }]); await assert.rejects(taken.phone.setUp('k'), /belongs to another code/); assert.equal(taken.phone.state().url, undefined); assert.equal(taken.phone.state().step, null);
  const never = mac(['line']); await assert.rejects(never.phone.setUp('k'), /could not reach/); assert.equal(never.asked.length, 25); assert.ok(!fs.existsSync(never.phone.file));
});

test('a new Ripen brings its phone app online, once', async () => {
  let n = 0; const { version } = phoneApp(); const { phone } = mac([yes], { online: { putOnline: async () => { n += 1; return { url: 'https://ripen.t.workers.dev', version: n === 1 ? 'old' : version }; }, known: async () => true } });
  await phone.setUp('k'); await phone.refresh(); assert.equal(n, 2); await phone.refresh(); assert.equal(n, 2); phone.stop();
});

test('a QR code', () => { // read back with a decoder (jsQR) when it was written, at every length up to 213
  const m = qr(`https://ripen.tomato-4f7k2q.workers.dev/#${'7K'.repeat(12)}X`);
  assert.equal(m.length, 37); assert.ok(m.every((r) => r.length === 37));
  assert.equal(createHash('sha256').update(m.map((r) => r.map(Number).join('')).join('\n')).digest('hex').slice(0, 16), '8a4e6a6396d2d465');
  assert.throws(() => qr('x'.repeat(214)), /Too long/);
});
