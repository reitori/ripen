// Sends a notification to a web app: RFC 8291 (the message is locked for one phone) and RFC 8292 (who is sending).
import { fromBase64, toBase64 } from '../../src/shared/base64.js';

const text = new TextEncoder();
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0)); let at = 0; for (const p of parts) { out.set(new Uint8Array(p), at); at += p.byteLength; } return out; };
const EC = { name: 'ECDSA', namedCurve: 'P-256' };
const DH = { name: 'ECDH', namedCurve: 'P-256' };

/** The keys with which this service signs. Made once and kept, because a phone that has signed up knows the public one. */
export async function newKeys() {
  const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  return { secret: await crypto.subtle.exportKey('jwk', pair.privateKey), open: toBase64(await crypto.subtle.exportKey('raw', pair.publicKey)) };
}

async function derive(salt, secret, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8);
}

export async function lock(message, { p256dh, auth }) {
  const theirs = fromBase64(p256dh);
  const pair = await crypto.subtle.generateKey(DH, true, ['deriveBits']);
  const mine = await crypto.subtle.exportKey('raw', pair.publicKey);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, DH, false, []) }, pair.privateKey, 256);
  const secret = await derive(fromBase64(auth), shared, join(text.encode('WebPush: info\0'), theirs, mine), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await derive(salt, secret, text.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await derive(salt, secret, text.encode('Content-Encoding: nonce\0'), 12);
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(text.encode(message), new Uint8Array([2])));
  const size = new Uint8Array(4); new DataView(size.buffer).setUint32(0, 4096);
  return join(salt, size, new Uint8Array([65]), mine, body);
}

/** Proves to one push server, for twelve hours, that this service is the one the phone has signed up with. `sender` is an address that says whose it is. */
export async function signature(keys, server, sender) {
  const part = (o) => toBase64(text.encode(JSON.stringify(o)));
  const what = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: server, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sender })}`;
  const key = await crypto.subtle.importKey('jwk', keys.secret, EC, false, ['sign']);
  return `vapid t=${what}.${toBase64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text.encode(what)))}, k=${keys.open}`;
}

/** Returns the answer's status: 201 is good, 404 and 410 mean that the phone has signed off. One that waits because the
 * phone is off is given up after `keep` seconds, and a newer one with the same `topic` takes its place. */
export async function push(signed, phone, message, { topic, keep }) {
  const r = await fetch(phone.endpoint, {
    method: 'POST', redirect: 'manual', body: await lock(JSON.stringify(message), phone), signal: AbortSignal.timeout(10000),
    headers: { Authorization: signed, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(keep), Urgency: 'high', Topic: topic },
  });
  return r.status;
}
