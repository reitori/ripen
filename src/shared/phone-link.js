// What the Mac and the phone share to talk to each other. There is no disk or screen code here.
//
// Both hold one code of 25 letters. Out of it come a token, which proves to the service that a phone belongs here, and
// two keys, which never leave the devices. The service sees scrambled ids, times of change and when to ring.
// The code itself is never shown. A phone gets it in a letter that is locked with a second code, the one on the Mac's
// screen, and the service hands that letter out once. The Mac also has a secret of its own, which no phone ever sees:
// only that one can let a phone in or lock it out.
//
// A record is anything with `id` and `updatedAt`, as everywhere in Ripen: the newest copy wins, and a deleted one
// leaves a mark. phone-records.js says which kinds there are and what may be in them.
import { fromBase64, toBase64 } from './base64.js';

const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, which are easy to misread
const LENGTH = 25; // 125 bits, far too many to guess
const text = new TextEncoder();

export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(LENGTH)), (n) => LETTERS[n % 32]).join('');
/** In groups of five, so that it can be read aloud and typed. */
export const showCode = (code) => code.match(/.{1,5}/g).join('-');
/** The code in what somebody typed or pasted, also when it is part of a link. Null if there is none. */
export function readCode(typed) {
  const s = String(typed || '').split('#').pop().toUpperCase().replace(/[^0-9A-Z]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');
  return s.length === LENGTH && [...s].every((c) => LETTERS.includes(c)) ? s : null;
}

export async function keysOf(code) {
  const base = await crypto.subtle.importKey('raw', text.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const from = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: text.encode('Ripen phone link 1'), info: text.encode(info) });
  return {
    token: toBase64(await crypto.subtle.deriveBits(from('token'), base, 256)),
    seal: await crypto.subtle.deriveKey(from('seal'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    name: await crypto.subtle.deriveKey(from('name'), base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  };
}

/** What the service knows a secret by. */
export const hashOf = async (secret) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', text.encode(secret)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const newSecret = () => toBase64(crypto.getRandomValues(new Uint8Array(32)));

/** What the service calls a record. */
export const nameOf = async (keys, name) => toBase64((await crypto.subtle.sign('HMAC', keys.name, text.encode(name))).slice(0, 16));

const STEP = 256; // filled up with spaces to a multiple of this, so that the length says little about the words
/** Lock a record. Its scrambled id and its time are tied to what is inside, so none of them can be swapped for another. */
export async function seal(keys, kind, record) {
  const id = await nameOf(keys, `${kind}|${record.id}`);
  const iv = crypto.getRandomValues(new Uint8Array(12)); const at = record.updatedAt;
  const plain = text.encode(JSON.stringify([kind, record])); const filled = new Uint8Array(Math.ceil(plain.length / STEP) * STEP).fill(32); filled.set(plain);
  const inside = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(`${id}|${at}`) }, keys.seal, filled);
  return { id, at, data: `${toBase64(iv)}.${toBase64(inside)}` };
}
/** Returns `[kind, record]`, or null for something that was not locked with this code. */
export async function open(keys, { id, at, data }) {
  try {
    const [iv, inside] = data.split('.').map(fromBase64);
    const [kind, record] = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: text.encode(`${id}|${at}`) }, keys.seal, inside)));
    return record?.updatedAt === at && typeof record.id === 'string' ? [kind, record] : null;
  } catch { return null; }
}

/** The time to give a change, so that it is newer than what it replaces even if another device's clock is ahead. */
export const later = (old, now = Date.now()) => Math.max(now, (old?.updatedAt || 0) + 1);

/**
 * When the service has to wake the phone, or null. Only for a session that was started there: a device that started a session is the one that rings.
 * `runs` is the record of the running session, the engine's state with `device`, `id` and `updatedAt`. With `bell: 'clock'`
 * a timer of the iPhone's own Clock rings instead. That one knows nothing of a pause, so after a pause the service rings after all.
 */
export function ringOf(runs, cycle = 4, askEvery = 0) {
  if (runs.device !== 'phone' || runs.pausedAt) return null;
  const at = (sec) => runs.startedAt + runs.pausedMs + sec * 1000;
  // A session on a task or a habit without an end asks now and then whether somebody is there, as in main/engine.js.
  if (askEvery && runs.phase === 'focus' && runs.taskId && (runs.mode === 'stopwatch' || runs.extending)) return { at: at((runs.asked + 1) * askEvery), say: 'still' };
  if (runs.extending || (runs.bell === 'clock' && !runs.pausedMs)) return null;
  if (runs.phase === 'break') return { at: at(runs.breakSec), say: 'break' };
  if (runs.phase !== 'focus' || runs.mode !== 'countdown') return null;
  return { at: at(runs.plannedSec), say: (runs.cyclePos + 1) % cycle === 0 ? 'long' : 'short' };
}

/**
 * The session in `mine` that is cut off when the state `theirs` from another device takes its place, as a record to save, or null.
 * It counts up to that moment, like one that was stopped by hand. Give it the time of `mine`: if the other device did end it properly, its own record is newer and wins.
 */
export function cutOff(Engine, mine, theirs, onDrop = () => {}) {
  if (mine.phase !== 'focus' || mine.sessionId === theirs.sessionId) return null;
  let kept = null;
  new Engine({ now: () => theirs.updatedAt, newId: () => '', getSettings: () => ({}), onSave: (s) => { kept = s; }, onDrop, onEvent() {}, saved: mine }).finish();
  return kept;
}
