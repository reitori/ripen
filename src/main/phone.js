// The Mac's end of the line to the phone. It keeps the address and the code of the small service, and the key with which
// it was put online, in a file of its own that only this person can read: they are in no backup, not in iCloud Drive
// and never sent to a window unasked.
//
// `records()` lists what the phone should have right now, as [kind, record]. What has changed since it was last sent
// goes out. `take(kind, record)` gets what the phone has changed and returns whether that was news.
import fs from 'node:fs';
import { phoneApp } from '../../phone/files.mjs';
import { keysOf, newCode, open, ringOf, seal } from '../shared/phone-link.js';
import * as cloudflare from './online.js';

const PING = 55 * 1000; // Cloudflare ends a line on which nothing is said for 100 seconds
const WAIT = [2, 5, 15, 60, 300]; // seconds until the next try
const BATCH = 200;
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** The address as people paste it: with or without https, and with anything after the name. Null if it is none. */
export function readAddress(typed) {
  try {
    const u = new URL(/^https?:\/\//i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`);
    const local = ['localhost', '127.0.0.1'].includes(u.hostname);
    return u.hostname.includes('.') || local ? (u.protocol === 'https:' || local ? u.origin : null) : null;
  } catch { return null; }
}

export class Phone {
  constructor({ file, records, take, changed = () => {}, cycle = () => 4, fetch = globalThis.fetch, WebSocket = globalThis.WebSocket, online = cloudflare, wait = pause }) {
    Object.assign(this, { file, records, take, changed, cycle, fetch, WebSocket, online, wait });
    this.step = null; // how far setting up is: 'online', 'address', 'connect'
    this.line = 'off'; this.at = null; this.phones = 0; this.error = null; this.tries = 0; this.ws = null; this.busy = null;
    try { this.s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.s = null; }
  }

  save() { fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.s), { mode: 0o600 }); fs.renameSync(`${this.file}.tmp`, this.file); }
  /** What Settings shows; `url` is only there when this Mac is connected. The code comes only when it is asked for. */
  state() { return this.s ? { url: this.s.url, line: this.line, at: this.at, phones: this.phones, error: this.error, own: !!this.s.key, step: this.step } : { step: this.step }; }
  code() { return this.s?.code || null; }
  set(patch) { Object.assign(this, patch); this.changed(); }

  /** Put the service online with the person's key for Cloudflare, and connect to it. */
  async setUp(key, { code = null, anew = false } = {}) {
    if (this.step) return;
    try {
      this.set({ step: 'online' }); const { url, version } = await this.online.putOnline(key, { fetch: this.fetch, anew });
      this.set({ step: 'address' }); await this.online.known(url, { fetch: this.fetch });
      this.set({ step: 'connect' }); await this.connect(url, code, 24); // its lock may take a minute or two more
      Object.assign(this.s, { key: key.replace(/\s/g, ''), version }); this.save();
    } finally { this.set({ step: null }); }
  }
  /** A new Ripen may bring a new phone app. The phone takes it the next time it is opened. */
  async refresh() {
    const { s } = this; if (!s?.key || s.version === phoneApp().version) return;
    try { const { version } = await this.online.putOnline(s.key, { fetch: this.fetch }); if (this.s === s) { s.version = version; this.save(); } } catch { /* the old one still works, and the next start tries again */ }
  }
  /** Connect to a service: a new one, or one that is there already with the code that another Mac or the phone shows. */
  async connect(address, code = null, tries = 0) {
    const url = readAddress(address || '');
    if (!url) throw new Error('That is not an address. It looks like https://ripen.your-name.workers.dev.');
    const mine = { url, code: code || newCode(), rev: 0, sent: {} };
    const keys = await keysOf(mine.code);
    for (let n = 0; ; n += 1) {
      const why = await this.ask(mine, keys, 'claim', {}).then((r) => (r.ok ? null : 'other'), (e) => e.message);
      if (!why) break;
      if (why === 'taken' || why === 'code') throw Object.assign(new Error(`This address already belongs to another code. ${code ? 'Check it once more.' : 'Enter the code that Ripen shows on your phone or on your other Mac.'}`), { why: 'taken' });
      if (n >= tries) throw new Error(why === 'other' ? `There is no Ripen at ${url}.` : `Ripen could not reach ${url}.`);
      await this.wait(5000);
    }
    this.stop(); this.s = mine; this.keys = keys; this.save(); this.start();
  }
  /** End it for the phone as well. Everything stays on this Mac. */
  async disconnect() {
    if (!this.s) return;
    await this.ask(this.s, await this.ready(), 'forget', {}).catch(() => {}); // without a connection, the service keeps what nobody can read
    this.stop(); this.s = null; this.keys = null; fs.rmSync(this.file, { force: true });
    this.set({ line: 'off', at: null, phones: 0, error: null });
  }

  async ready() { this.keys ||= await keysOf(this.s.code); return this.keys; }
  async ask(s, keys, what, body) {
    const r = await this.fetch(`${s.url}/api/${what}`, { method: 'POST', headers: { Authorization: `Bearer ${keys.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const got = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error('code');
    if (r.status === 403) throw new Error('taken');
    if (!r.ok) throw new Error(`The service answered ${r.status}.`);
    return got;
  }

  start() { this.rests = false; if (this.s) { this.tries = 0; this.listen(); this.sync(); } }
  /** Let go of the line until `start`: the Mac goes to sleep, or Ripen quits. */
  stop() { this.rests = true; clearTimeout(this.redial); clearTimeout(this.soon); clearInterval(this.beat); const ws = this.ws; this.ws = null; if (ws) { ws.onclose = null; ws.onerror = null; ws.close(); } }
  /** After the Mac has slept, the old line is dead without knowing it. */
  wake() { this.stop(); this.start(); }
  /** Something has changed on this Mac. Several changes in one moment go out together. */
  queue() { if (this.s && !this.rests) { clearTimeout(this.soon); this.soon = setTimeout(() => { if (this.waiting().length) this.sync(); }, 150); } }

  waiting() { return this.records().filter(([kind, r]) => (this.s.sent[`${kind}|${r.id}`] ?? -1) < r.updatedAt); }

  /** Send what is new and fetch what is new, one round at a time. */
  sync() {
    if (this.busy) { this.more = true; return this.busy; }
    this.busy = this.round().finally(() => { this.busy = null; if (this.more && !this.rests) { this.more = false; this.sync(); } });
    return this.busy;
  }
  async round() {
    const { s } = this; if (!s) return;
    try {
      const keys = await this.ready(); const out = this.waiting().slice(0, BATCH);
      const records = await Promise.all(out.map(async ([kind, r]) => ({ ...await seal(keys, kind, r), ...(kind === 'running' ? { ring: ringOf(r, this.cycle()) } : {}) })));
      const got = await this.ask(s, keys, 'sync', { since: s.rev, records });
      if (this.s !== s) return;
      for (const [kind, r] of out) s.sent[`${kind}|${r.id}`] = r.updatedAt;
      await this.takeIn(got.records);
      s.rev = Math.max(s.rev, got.rev); this.save(); this.tries = 0;
      this.set({ line: 'on', at: Date.now(), phones: got.phones, error: null });
      if (got.more || this.waiting().length) this.more = true;
    } catch (e) {
      if (this.s !== s) return;
      this.set({ line: e.message === 'code' ? 'code' : 'off', error: e.message === 'code' ? 'The service has forgotten this Mac. Disconnect, then connect again.' : 'There is no connection. Changes are sent later.' });
      this.later();
    }
  }
  async takeIn(sealed) {
    const keys = await this.ready();
    for (const x of sealed) {
      const got = await open(keys, x); if (!got) continue;
      const [kind, r] = got;
      const name = `${kind}|${r.id}`; if ((this.s.sent[name] ?? -1) < r.updatedAt) this.s.sent[name] = r.updatedAt; // it is there already
      this.take(kind, r);
    }
  }
  later() {
    if (!this.s || this.rests || this.line === 'code') return;
    clearTimeout(this.redial);
    this.redial = setTimeout(() => { this.listen(); this.sync(); }, 1000 * WAIT[Math.min(this.tries, WAIT.length - 1)]); this.tries += 1;
  }

  async listen() {
    if (this.ws || !this.s || this.rests) return;
    const { s } = this; const keys = await this.ready();
    if (this.ws || this.s !== s || this.rests) return;
    const ws = new this.WebSocket(`${s.url.replace(/^http/, 'ws')}/api/live`, ['ripen', keys.token]); this.ws = ws;
    let heard = Date.now();
    ws.onopen = () => {
      this.sync(); clearInterval(this.beat);
      this.beat = setInterval(() => { if (Date.now() - heard > 2.5 * PING) this.lost(ws); else ws.send('ping'); }, PING);
    };
    ws.onmessage = async ({ data }) => {
      heard = Date.now(); if (data === 'pong' || this.s !== s) return;
      const news = JSON.parse(data);
      await this.takeIn(news.records);
      if (news.from <= s.rev) { s.rev = Math.max(s.rev, news.rev); this.save(); this.set({ at: Date.now() }); } else this.sync();
    };
    ws.onerror = () => {}; ws.onclose = () => this.lost(ws);
  }
  lost(ws) {
    if (this.ws !== ws) return;
    clearInterval(this.beat); this.ws = null; ws.onclose = null; ws.close(); this.later();
  }
}
