// Talks to the service. Changes go by POST, with `keepalive`, so that they still arrive when the phone is locked right
// after a tap. News from the Mac comes over a WebSocket while the app is on screen.
import { clear, db, save, solo, take, tidy, wasAway } from './db.js';
import { ASK_EVERY_SEC } from './ripen/engine.js';
import { keysOf, open, ringOf, seal } from './ripen/phone-link.js';
import { only } from './ripen/phone-records.js';

const hear = new Set();
export const onNews = (f) => hear.add(f);
const tell = (what) => { for (const f of hear) f(what); };

/** 'on', 'off' (no connection), 'code' (this phone was locked out) or null (not tried yet). */
export let line = null;
const setLine = (to) => { if (line !== to) { line = to; tell({ line: to }); } };

let keys = null; let keysFor = null;
async function ready() {
  if (keysFor !== db.code) { const code = db.code; const made = await keysOf(code); if (db.code === code) { keys = made; keysFor = code; } }
  return keys;
}

export async function call(path, body, { quick = false, token } = {}) {
  const mine = token || (await ready()).token;
  const text = JSON.stringify(body);
  const r = await fetch(`/api/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${mine}` }, body: text, keepalive: quick && text.length < 60000, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (r.status === 401 && (await r.json().catch(() => ({}))).error === 'code') throw new Error('code');
  if (!r.ok) throw new Error(`The service answered ${r.status}.`);
  return r.json();
}

/** Keep a change here and send it. `kind` is task, session or running. */
export function put(kind, record) {
  const r = only(kind, record); if (!r) return;
  take(kind, r);
  if (solo) { tidy(); save(); return; }
  db.out[`${kind}|${r.id}`] = r;
  save();
  sync();
}

async function takeIn(sealed) {
  let any = false;
  for (const s of sealed) { const got = await open(keys, s); if (got && take(...got)) any = true; }
  return any;
}

let again; let wait = 1000;
/** Send what is waiting and fetch what is new. May run more than once at a time: a tap doesn't wait for an answer that is on its way. */
export async function sync() {
  if (!db.code) return false;
  clearTimeout(again);
  const code = db.code; const out = Object.entries(db.out).slice(0, 200);
  try {
    const k = await ready();
    const records = await Promise.all(out.map(async ([name, r]) => {
      const kind = name.split('|')[0]; const sealed = await seal(k, kind, r);
      return kind === 'running' ? { ...sealed, ring: ringOf(r, db.settings?.cycle, ASK_EVERY_SEC) } : sealed;
    }));
    const anew = wasAway();
    const got = await call('sync', { since: anew ? 0 : db.rev, records }, { quick: records.length > 0 });
    if (db.code !== code) return false;
    for (const [name, r] of out) if (db.out[name]?.updatedAt === r.updatedAt) delete db.out[name];
    if (anew && wasAway()) clear();
    const any = await takeIn(got.records) || anew;
    db.rev = Math.max(db.rev, got.rev); db.key = got.key; db.syncedAt = Date.now(); tidy(); save();
    wait = 1000; setLine('on');
    tell({ synced: true, any, phones: got.phones });
    if (got.more || Object.keys(db.out).length) return sync();
    return true;
  } catch (e) {
    if (db.code !== code) return false;
    if (e.message === 'code') { setLine('code'); return false; }
    setLine('off');
    if (!document.hidden) { again = setTimeout(sync, wait); wait = Math.min(wait * 2, 60000); }
    return false;
  }
}

// ---- News ----
let ws = null; let beat; let redial;
export async function listen() {
  clearTimeout(redial);
  if (!db.code || ws || document.hidden || line === 'code') return;
  const k = await ready(); if (ws || !k) return;
  const mine = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/live`, ['ripen', k.token]); ws = mine;
  let heard = Date.now(); let opened = false;
  mine.onopen = () => {
    opened = true;
    sync(); // whatever happened in between
    clearInterval(beat); beat = setInterval(() => { if (Date.now() - heard > 70000) hangUp(true); else if (mine.readyState === 1) mine.send('ping'); }, 30000);
  };
  mine.onmessage = async ({ data }) => {
    heard = Date.now();
    if (data === 'pong') return;
    const news = JSON.parse(data);
    const any = await takeIn(news.records); if (ws !== mine) return;
    if (news.from <= db.rev) { db.rev = Math.max(db.rev, news.rev); save(); } else sync(); // something was missed
    if (any) { save(); tell({ any: true }); }
  };
  mine.onclose = ({ code }) => { if (ws !== mine) return; hangUp(true); if (!opened || code === 4001) sync(); }; // to hear whether this phone was locked out
}
export function hangUp(back = false) {
  clearInterval(beat); clearTimeout(redial);
  const old = ws; ws = null; if (old) { old.onclose = null; old.close(); }
  if (back && !document.hidden) redial = setTimeout(listen, 3000);
}
