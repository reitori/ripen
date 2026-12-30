// The Mac's end of the line to the phone. It keeps the address of the small service, its secrets and the key with which
// it was put online in a file of its own that only this person can read: they are in no backup, not in iCloud Drive and
// never sent to a window.
//
// `records()` lists what the phone should have right now, as [kind, record]. What has changed since it was last sent
// goes out, and what is no longer in the list is taken off the service. `take(kind, record)` gets what the phone has
// changed and returns whether that was news, or null if it was refused.
//
// This Mac opens no door: it only ever calls the service. What comes back is not trusted, however well it is locked,
// because a phone can be stolen. There is a limit to its size and its number, and phone-records.js checks its shape.
import fs from 'node:fs';
import { phoneApp } from '../../phone/files.mjs';
import { ASK_EVERY_SEC } from './engine.js';
import { hashOf, keysOf, nameOf, newCode, newSecret, open, ringOf, seal, showCode } from '../shared/phone-link.js';
import { only } from '../shared/phone-records.js';
import * as cloudflare from './online.js';

const PING = 55 * 1000; // Cloudflare ends a line on which nothing is said for 100 seconds
const WAIT = [2, 5, 15, 60, 300]; // seconds until the next try
const BATCH = 200;
const MOST_BYTES = 2 * 1024 * 1024; // in one answer
const FLOOD = { every: 10 * 60 * 1000, any: 600, running: 120 }; // more than a person can tap, or a phone can save up
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** The answer as text, but never more of it than there should be. */
async function read(r) {
  const parts = []; let size = 0;
  for await (const part of r.body || []) { size += part.length; if (size > MOST_BYTES) throw new Error('Too much came back.'); parts.push(part); }
  return Buffer.concat(parts).toString();
}

export class Phone {
  constructor({ file, records, take, changed = () => {}, warn = () => {}, cycle = () => 4, fetch = globalThis.fetch, WebSocket = globalThis.WebSocket, online = cloudflare, wait = pause }) {
    Object.assign(this, { file, records, take, changed, warn, cycle, fetch, WebSocket, online, wait });
    this.step = null; // how far setting up is: 'online', 'address', 'connect'
    this.line = 'off'; this.at = null; this.phones = 0; this.error = null; this.tries = 0; this.ws = null; this.busy = null;
    this.count = { since: 0, any: 0, running: 0 };
    let kept = {}; try { kept = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* no phone yet */ }
    this.owner = kept.owner || null; // stays when the phone goes, so that this Mac can use its service again
    /** `code` is the one that the phones have, and `next` the one that takes its place as soon as the service knows. */
    this.s = kept.url ? kept : null;
  }

  save() { fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.s || { owner: this.owner }), { mode: 0o600 }); fs.renameSync(`${this.file}.tmp`, this.file); }
  /** What Settings shows; `url` is only there when this Mac is connected. No secret is ever in it. */
  state() {
    const { s } = this; if (!s) return { step: this.step };
    return { url: s.url, line: this.line, at: this.at, phones: this.phones, joined: s.joined, locking: !!s.next, error: this.error, step: this.step };
  }
  has(kind, id) { return !!this.s && `${kind}|${id}` in this.s.sent; }
  set(patch) { Object.assign(this, patch); this.changed(); }

  /** Put the service online with the person's key for Cloudflare, and connect to it. With `anew`, also if it belongs to another Mac. */
  async setUp(key, { anew = false } = {}) {
    if (this.step) return;
    try {
      if (!this.owner) { this.owner = newSecret(); this.save(); }
      this.set({ step: 'online' }); const { url, version } = await this.online.putOnline(key, { fetch: this.fetch, owner: await hashOf(this.owner), anew });
      this.set({ step: 'address' }); await this.online.known(url, { fetch: this.fetch });
      this.set({ step: 'connect' }); await this.connect(url, 24); // its lock may take a minute or two more
      Object.assign(this.s, { key: key.replace(/\s/g, ''), version }); this.save();
    } finally { this.set({ step: null }); }
  }
  /** A new Ripen may bring a new phone app. The phone takes it the next time it is opened. */
  async refresh() {
    const { s } = this; if (!s?.key || s.version === phoneApp().version) return;
    try { const { version } = await this.online.putOnline(s.key, { fetch: this.fetch, owner: await hashOf(s.owner) }); if (this.s === s) { s.version = version; this.save(); } } catch { /* the old one still works, and the next start tries again */ }
  }
  async connect(url, tries = 0) {
    const s = { url, owner: this.owner, code: null, next: newCode(), rev: 0, sent: {}, joined: null };
    for (let n = 0; ; n += 1) {
      try { await this.renew(s); break; } catch (e) { if (n >= tries) throw new Error(`Ripen could not reach ${url}. Try again in a few minutes.`); }
      await this.wait(5000);
    }
    this.stop(); this.s = s; this.keys = null; this.save(); this.start();
  }
  /** Give the service a new code. It forgets everything that it had, the phones and what they were sent, and lets nobody in with the old one. */
  async renew(s) {
    await this.ask(s, 'open', { who: await hashOf((await keysOf(s.next)).token) });
    Object.assign(s, { code: s.next, next: null, rev: 0, sent: {}, joined: null });
  }
  /**
   * Lock out every phone that was connected so far. From this moment nothing that they send is taken. Returns whether the
   * service knows too. If there is no connection right now, it gets to know as soon as there is one, also after a restart.
   */
  async lockOut() {
    const { s } = this; if (!s) return false;
    s.next ||= newCode(); this.save(); this.retry();
    await this.busy; if (s.next && this.s === s) await this.sync();
    return !s.next;
  }
  /** A link and a code for one phone, once, for ten minutes. The code that stays goes along in a letter that only this one opens. */
  async invite() {
    const { s } = this; if (!s || s.next) return null;
    const code = newCode(); const keys = await keysOf(code);
    const box = await seal(keys, 'letter', { id: 'letter', code: s.code, updatedAt: Date.now() });
    const { ends } = await this.ask(s, 'invite', { who: await hashOf(keys.token), box });
    return { link: `${s.url}/#${code}`, code: showCode(code), until: Date.now() + (ends > 0 && ends < 36e5 ? ends : 0) };
  }
  /** End it for the phone as well. Everything stays on this Mac. Returns false if the service could not be told, unless it goes `anyway`. */
  async disconnect(anyway = false) {
    const { s } = this; if (!s) return true;
    try { await this.ask(s, 'forget', {}); } catch (e) { if (!anyway && !e.answered) return false; }
    if (this.s !== s) return true;
    this.stop(); this.s = null; this.keys = null; this.save();
    this.set({ line: 'off', at: null, phones: 0, error: null });
    return true;
  }

  async ready() { this.keys ||= await keysOf(this.s.code); return this.keys; }
  async ask(s, what, body) {
    const r = await this.fetch(`${s.url}/api/${what}`, { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${s.owner}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const text = await read(r); let got = null; try { got = JSON.parse(text); } catch { /* not from the service */ }
    if (r.ok && got) return got;
    throw Object.assign(new Error(['code', 'closed'].includes(got?.error) ? got.error : `The service answered ${r.status}.`), { answered: r.status < 500 });
  }

  start() { this.rests = false; if (this.s) { this.tries = 0; this.listen(); this.sync(); } }
  /** Let go of the line until `start`: the Mac goes to sleep, or Ripen quits. */
  stop() { this.rests = true; clearTimeout(this.redial); clearTimeout(this.soon); clearInterval(this.beat); const ws = this.ws; this.ws = null; if (ws) { ws.onclose = null; ws.onerror = null; ws.close(); } }
  /** After the Mac has slept, the old line is dead without knowing it. */
  wake() { if (this.line !== 'flood') { this.stop(); this.start(); } }
  /** A person wants it to go on, also after a flood. */
  retry() { this.line = 'off'; this.wake(); return this.busy; }
  /** Something has changed on this Mac. Several changes in one moment go out together. */
  queue() { if (this.s && !this.rests) { clearTimeout(this.soon); this.soon = setTimeout(() => { if (this.junk || this.waiting().length) this.sync(); }, 150); } }

  /** What has to go out, and what has to go from the service: finished sessions that have arrived here, and days and tasks that are over. */
  waiting() {
    const { sent } = this.s; const all = this.records(); const names = new Set(all.map(([kind, r]) => `${kind}|${r.id}`));
    const out = all.filter(([kind, r]) => (sent[`${kind}|${r.id}`] ?? -1) < r.updatedAt); const over = Object.keys(sent).filter((name) => !names.has(name));
    return { out, over, length: out.length + over.length };
  }

  /** Send what is new and fetch what is new, one round at a time. */
  sync() {
    if (this.busy) { this.more = true; return this.busy; }
    this.busy = this.round().finally(() => { this.busy = null; if (this.more && !this.rests) { this.more = false; this.sync(); } });
    return this.busy;
  }
  async round() {
    const { s } = this; if (!s) return;
    try {
      if (s.next) { await this.renew(s); this.keys = null; this.save(); this.phones = 0; }
      const keys = await this.ready(); const { out: all, over } = this.waiting(); const out = all.slice(0, BATCH);
      const drop = [...await Promise.all(over.slice(0, BATCH).map(async (name) => ({ id: await nameOf(keys, name), at: s.sent[name] }))), ...(this.junk || [])];
      const records = await Promise.all(out.map(async ([kind, r]) => ({ ...await seal(keys, kind, r), ...(kind === 'running' ? { ring: ringOf(r, this.cycle(), ASK_EVERY_SEC) } : {}) })));
      const got = await this.ask(s, 'sync', { since: s.rev, records, drop });
      if (this.s !== s || s.next || this.line === 'flood') return;
      if (!Array.isArray(got.records) || !Number.isSafeInteger(got.rev)) throw new Error('That is not an answer.');
      for (const name of over.slice(0, BATCH)) delete s.sent[name];
      this.junk = null;
      for (const [kind, r] of out) s.sent[`${kind}|${r.id}`] = r.updatedAt;
      await this.takeIn(got.records); if (this.line === 'flood') return;
      s.rev = Math.max(s.rev, got.rev); this.hello(got.joined); this.save(); this.tries = 0;
      this.set({ line: 'on', at: Date.now(), phones: Number(got.phones) || 0, error: null });
      if (got.more || this.waiting().length) this.more = true;
    } catch (e) {
      if (this.s !== s || this.line === 'flood') return;
      const lost = ['code', 'closed'].includes(e.message);
      this.set({ line: lost ? 'code' : 'off', error: lost ? 'The service doesn’t know this computer any more. Disconnect, then connect again.' : 'There is no connection. Changes are sent later.' });
      this.later();
    }
  }
  /** Somebody has used the code from the screen. */
  hello(joined) {
    if (!Number.isSafeInteger(joined?.n) || !Number.isSafeInteger(joined.at) || joined.n === (this.s.joined?.n || 0)) return;
    this.s.joined = { n: joined.n, at: joined.at }; this.save(); this.warn('joined'); this.changed();
  }
  async takeIn(sealed) {
    const { s } = this; const keys = await this.ready();
    for (const x of sealed) {
      const got = await open(keys, x); if (this.s !== s || s.next) return;
      const [kind] = got || []; const r = got && only(kind, got[1]);
      if (!r) { (this.junk ||= []).push({ id: x.id, at: x.at }); if (this.junk.length > BATCH) this.junk.shift(); if (this.flood('junk')) return; continue; } // it makes no sense, so it goes
      const news = this.take(kind, r); const name = `${kind}|${r.id}`;
      if ((s.sent[name] ?? -1) < r.updatedAt) s.sent[name] = r.updatedAt; // it is there already
      if (news !== false && this.flood(kind)) return;
    }
    if (this.waiting().length || this.junk) this.queue();
  }
  /** Whether more comes in than a person can do. Then the line is cut until somebody has looked at it. */
  flood(kind) {
    const c = this.count; const now = Date.now();
    if (now - c.since > FLOOD.every) Object.assign(c, { since: now, any: 0, running: 0 });
    c.any += 1; if (kind === 'running') c.running += 1;
    if (c.any <= FLOOD.any && c.running <= FLOOD.running) return false;
    this.stop(); c.since = 0; this.save(); this.warn('flood');
    this.set({ line: 'flood', error: 'Far more came in from your iPhone than a person can tap, so Ripen has paused the line. If that wasn’t you, lock it out.' });
    return true;
  }
  later() {
    if (!this.s || this.rests || this.line === 'code') return;
    clearTimeout(this.redial);
    this.redial = setTimeout(() => { this.listen(); this.sync(); }, 1000 * WAIT[Math.min(this.tries, WAIT.length - 1)]); this.tries += 1;
  }

  listen() {
    if (this.ws || !this.s || this.rests) return;
    const { s } = this;
    const ws = new this.WebSocket(`${s.url.replace(/^http/, 'ws')}/api/live`, ['ripen', s.owner]); this.ws = ws;
    let heard = Date.now();
    ws.onopen = () => {
      this.sync(); clearInterval(this.beat);
      this.beat = setInterval(() => { if (Date.now() - heard > 2.5 * PING) this.lost(ws); else ws.send('ping'); }, PING);
    };
    ws.onmessage = async ({ data }) => {
      heard = Date.now(); if (data === 'pong' || this.ws !== ws || s.next) return;
      let news; try { news = data.length < MOST_BYTES && JSON.parse(data); } catch { /* not from the service */ }
      if (!Array.isArray(news?.records)) return;
      this.hello(news.joined);
      await this.takeIn(news.records); if (this.ws !== ws) return;
      if (news.from <= s.rev) { s.rev = Math.max(s.rev, news.rev); this.save(); this.set({ at: Date.now() }); } else this.sync();
    };
    ws.onerror = () => {}; ws.onclose = () => this.lost(ws);
  }
  lost(ws) {
    if (this.ws !== ws) return;
    clearInterval(this.beat); this.ws = null; ws.onclose = null; ws.close(); this.later();
  }
}
