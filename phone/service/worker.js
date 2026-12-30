// The small service between the Mac and the phone. It belongs to one person. It keeps scrambled records, the newest copy
// of each, passes changes on at once, and sends a notification when a session ends that was started on the phone, and
// one a day that reminds of rating the day. It knows the time for that one, but never whether a day was rated, or how.
//
// Two may come in. The Mac has a secret of its own, and OWNER, which is part of the service from the moment it is put
// online, is what that one is known by. The phones share another one, which the Mac gives out and can replace. A phone
// can read and write records and sign up for notifications. Only the Mac can let a phone in, lock all of them out and
// take records away. There is nothing here to sign in to, no page that shows data, and no address that lists it.
import { DurableObject } from 'cloudflare:workers';
import { isZone, nextAt } from './daily.js';
import { newKeys, push, signature } from './push.js';

const MAX_BODY = 1024 * 1024; const MAX_RECORD = 4 * 1024; const PAGE = 200; const MOST = 4000; // records in all, far more than are ever needed
const LATE = 60 * 1000; // a session that ended longer ago than this doesn't ring any more
const STALE = 2 * 3600e3; // and a reminder later than this waits for the next day
const DAY = 864e5; const AHEAD = DAY + 60 * 1000; // how wrong a clock may be. A record from further in the future could never be replaced
const LETTER = 10 * 60 * 1000; // how long a phone can be let in with the code from the screen
const TRIES = 4;
const SAY = {
  short: ['Your tomato is ripe', 'Time for a short break.'],
  long: ['Your tomato is ripe', 'Time for a long break.'],
  break: ['Break is over', 'Ready for the next tomato?'],
  still: ['Are you still working on this?', 'Open Ripen within five minutes, or the session stops.'],
  test: ['Notifications are on', 'This is how Ripen tells you that a session is over.'],
  rate: ['How was your day?', 'Rate it in Ripen on your computer, if you haven’t yet.'],
};
const PUSH_HOSTS = /^(([\w-]+\.)*push\.apple\.com|fcm\.googleapis\.com|([\w-]+\.)*push\.services\.mozilla\.com)$/;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" } });
const wrong = (why, status) => json({ error: why }, status);
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const isHash = (s) => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const isText = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;
const isPlain = (r) => !!r && isText(r.id, 64) && Number.isSafeInteger(r.at) && r.at >= 0;
const isRing = (r) => r === null || (Number.isSafeInteger(r.at) && r.at < Date.now() + 2 * DAY && Object.hasOwn(SAY, r.say));
const isDaily = (r) => r === undefined || r === null || (Number.isInteger(r.minute) && r.minute >= 0 && r.minute < 24 * 60 && isText(r.zone, 64));
const isRecord = (r) => isPlain(r) && r.at < Date.now() + AHEAD && isText(r.data, MAX_RECORD) && (r.ring === undefined || isRing(r.ring));

/** The secret that somebody comes with. A browser can't add a header to a WebSocket, so there it is the second protocol. */
const secretOf = (request, live) => (live ? (request.headers.get('Sec-WebSocket-Protocol') || '').split(',')[1]?.trim() : (request.headers.get('Authorization') || '').replace(/^Bearer /, '')) || '';

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // Whatever can't be right is turned away here, before anything wakes up for it.
    if (!/^[\w-]{43}$/.test(secretOf(request, pathname === '/api/live')) || !isHash(env.OWNER)) return wrong('code', 401);
    if (Number(request.headers.get('Content-Length')) > MAX_BODY) return wrong('size', 413);
    return env.HOME.get(env.HOME.idFromName('home')).fetch(request);
  },
};

const FOR = { mac: ['open', 'invite', 'forget', 'sync'], phone: ['sync', 'phone', 'test'] };

export class Home extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS facts (name TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, at INTEGER NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS by_rev ON records (rev);
      CREATE TABLE IF NOT EXISTS phones (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, since INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS reminders (endpoint TEXT PRIMARY KEY, minute INTEGER NOT NULL, zone TEXT NOT NULL, next INTEGER NOT NULL, tries INTEGER NOT NULL);`);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // answered without waking up
  }

  fact(name) { const [row] = this.sql.exec('SELECT value FROM facts WHERE name = ?', name).toArray(); return row ? JSON.parse(row.value) : null; }
  keep(name, value) { if (value === null) this.sql.exec('DELETE FROM facts WHERE name = ?', name); else this.sql.exec('INSERT OR REPLACE INTO facts VALUES (?, ?)', name, JSON.stringify(value)); }

  async fetch(request) {
    try { return await this.answer(request); } catch (e) {
      console.error(e.message); // never with what was sent
      return wrong('broken', 500);
    }
  }

  async answer(request) {
    const url = new URL(request.url); const what = url.pathname.slice('/api/'.length); const live = what === 'live';
    const who = await hash(secretOf(request, live));
    if (this.fact('owner') !== this.env.OWNER) { this.empty(); this.keep('owner', this.env.OWNER); } // another Mac has taken over
    if (request.method !== (live ? 'GET' : 'POST')) return wrong('unknown', 404);
    if (what === 'join') return this.join(who);
    const is = who === this.env.OWNER ? 'mac' : who === this.fact('guest') ? 'phone' : null;
    if (!is) return wrong('code', 401);
    if (live) return this.listen(request);
    if (!FOR[is].includes(what)) return wrong('unknown', 404);
    const text = await request.text(); // counted after reading, because the length in the header may be missing
    if (text.length > MAX_BODY) return wrong('size', 413);
    let body; try { body = JSON.parse(text || '{}'); } catch { return wrong('shape', 400); }
    if (!body || typeof body !== 'object') return wrong('shape', 400);
    if (what === 'open') return this.open(body, url.origin);
    if (what === 'forget') { this.empty(); return json({ ok: true }); }
    // It may have been locked while the body was still coming in.
    if (is === 'phone' ? this.fact('guest') !== who : !this.fact('guest')) return is === 'phone' ? wrong('code', 401) : wrong('closed', 409);
    if (what === 'invite') return this.invite(body);
    if (what === 'sync') return this.sync(body, is);
    if (what === 'phone') return this.signUp(body);
    return json({ sent: (await this.tell('test')).reached.length });
  }

  // ---- Who may come in ----
  /** Let phones in that have the secret known by `who`, and nobody from before. */
  async open({ who }, origin) {
    if (!isHash(who)) return wrong('shape', 400);
    const keys = await newKeys();
    this.empty();
    for (const [name, value] of Object.entries({ guest: who, origin, keys })) this.keep(name, value);
    return json({ ok: true });
  }
  /** Keep a letter for a phone that has the code from the Mac's screen. The letter is locked, and there is one at a time. */
  invite({ who, box }) {
    if (!isHash(who) || !isRecord(box)) return wrong('shape', 400);
    this.keep('letter', { who, box: { id: box.id, at: box.at, data: box.data }, until: Date.now() + LETTER });
    return json({ ends: LETTER });
  }
  /** Hand it out, once. */
  join(who) {
    const letter = this.fact('letter');
    if (!letter || letter.who !== who || letter.until < Date.now()) return wrong('code', 401);
    this.keep('letter', null);
    const joined = { n: (this.fact('joined')?.n || 0) + 1, at: Date.now() }; this.keep('joined', joined);
    const rev = this.fact('rev') || 0; this.pass({ from: rev, rev, records: [], joined });
    return json(letter.box);
  }
  /** Forget everything but whose this is. */
  empty() {
    for (const ws of this.ctx.getWebSockets()) try { ws.close(4001, 'forgotten'); } catch { /* closing */ }
    for (const t of ['records', 'phones', 'reminders']) this.sql.exec(`DELETE FROM ${t}`);
    this.sql.exec("DELETE FROM facts WHERE name != 'owner'");
    this.ctx.waitUntil(this.ctx.storage.deleteAlarm());
  }

  // ---- Records ----
  async sync({ since = 0, records = [], drop = [] }, is) {
    if (!Number.isSafeInteger(since) || !Array.isArray(records) || records.length > PAGE || !records.every(isRecord)) return wrong('shape', 400);
    if (!Array.isArray(drop) || drop.length > 2 * PAGE || !drop.every(isPlain) || (drop.length && is !== 'mac')) return wrong('shape', 400);
    if (is !== 'mac' && this.sql.exec('SELECT count(*) AS n FROM records').one().n + records.length > MOST) return wrong('full', 413);
    const before = this.fact('rev') || 0; const taken = new Set(); let rev = before; let ring;
    this.ctx.storage.transactionSync(() => {
      for (const d of drop) this.sql.exec('DELETE FROM records WHERE id = ? AND at <= ?', d.id, d.at); // not if there is something newer
      for (const r of records) {
        const [mine] = this.sql.exec('SELECT at FROM records WHERE id = ?', r.id).toArray();
        if (mine && mine.at >= r.at) continue; // the newest wins, as in Ripen
        rev += 1; taken.add(r.id);
        this.sql.exec('INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?)', r.id, r.at, rev, r.data);
        if (r.ring !== undefined) ring = r.ring;
      }
      if (rev !== before) this.keep('rev', rev);
    });
    if (ring !== undefined) await this.setRing(ring);
    if (taken.size) this.pass({ from: before, rev, records: records.filter((r) => taken.has(r.id)).map(({ id, at, data }) => ({ id, at, data })) });
    const rows = this.sql.exec('SELECT id, at, rev, data FROM records WHERE rev > ? ORDER BY rev LIMIT ?', since, PAGE + 1).toArray();
    const more = rows.length > PAGE; if (more) rows.pop();
    return json({
      rev: more ? rows.at(-1).rev : rev, more, key: this.fact('keys')?.open, phones: this.count(), ...(is === 'mac' ? { joined: this.fact('joined') } : {}),
      records: rows.filter((r) => !taken.has(r.id)).map(({ id, at, data }) => ({ id, at, data })),
    });
  }
  /** Tell everybody who is listening. */
  pass(news) { const text = JSON.stringify(news); for (const ws of this.ctx.getWebSockets()) try { ws.send(text); } catch { /* it is closing */ } }

  listen(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return wrong('shape', 426);
    const { 0: theirs, 1: mine } = new WebSocketPair();
    this.ctx.acceptWebSocket(mine);
    return new Response(null, { status: 101, webSocket: theirs, headers: { 'Sec-WebSocket-Protocol': 'ripen' } });
  }
  webSocketMessage() { /* changes come by POST, which also arrives when the phone is locked right after */ }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* closed already */ } }

  // ---- Notifications: at the end of a session, and once a day ----
  count() { return this.sql.exec('SELECT count(*) AS n FROM phones').one().n; }
  /** `daily` is when this phone wants to be reminded, null for not at all. Without it, everything stays as it is. */
  async signUp({ endpoint, p256dh, auth, off, daily }) {
    if (!isText(endpoint, 1000)) return wrong('shape', 400);
    let host = ''; try { const u = new URL(endpoint); host = u.protocol === 'https:' && !u.port ? u.hostname : ''; } catch { /* refused below */ }
    const known = PUSH_HOSTS.test(host) || (this.env.TEST_PUSH && endpoint.startsWith(this.env.TEST_PUSH)); // this service must not be used to send things elsewhere
    if (!known) return wrong('shape', 400);
    if (off) this.sql.exec('DELETE FROM phones WHERE endpoint = ?', endpoint);
    else if (!isText(p256dh, 120) || !isText(auth, 60) || !isDaily(daily)) return wrong('shape', 400);
    else {
      this.sql.exec('INSERT OR REPLACE INTO phones VALUES (?, ?, ?, ?)', endpoint, p256dh, auth, Date.now());
      this.sql.exec('DELETE FROM phones WHERE endpoint NOT IN (SELECT endpoint FROM phones ORDER BY since DESC LIMIT 5)');
      const [had] = this.sql.exec('SELECT minute, zone FROM reminders WHERE endpoint = ?', endpoint).toArray();
      if (daily === null || (daily && !isZone(daily.zone))) this.sql.exec('DELETE FROM reminders WHERE endpoint = ?', endpoint);
      else if (daily && (had?.minute !== daily.minute || had.zone !== daily.zone)) this.sql.exec('INSERT OR REPLACE INTO reminders VALUES (?, ?, ?, ?, 0)', endpoint, daily.minute, daily.zone, nextAt(daily.minute, daily.zone, Date.now()));
    }
    await this.plan();
    return json({ phones: this.count() });
  }

  async setRing(ring) {
    this.keep('ring', !ring || ring.at < Date.now() - LATE ? null : { ...ring, next: ring.at, tries: 0 });
    await this.plan();
  }
  /** There is one alarm for everything, so it is set to what comes first. */
  async plan() {
    this.sql.exec('DELETE FROM reminders WHERE endpoint NOT IN (SELECT endpoint FROM phones)');
    const ring = this.fact('ring'); const first = Math.min(ring ? ring.next ?? ring.at : Infinity, this.sql.exec('SELECT min(next) AS next FROM reminders').one().next ?? Infinity);
    if (first === Infinity) await this.ctx.storage.deleteAlarm(); else await this.ctx.storage.setAlarm(first);
  }
  async alarm() {
    const due = Date.now() + 500; const ring = this.fact('ring');
    if (ring && (ring.next ?? ring.at) <= due) await this.ring(ring);
    for (const daily of this.sql.exec('SELECT * FROM reminders WHERE next <= ?', due).toArray()) await this.remind(daily);
    await this.plan();
  }
  async ring(ring) {
    const sent = await this.tell(ring.say, { skip: ring.reached });
    // While it was sending, somebody may have paused or started something else.
    const now = this.fact('ring');
    if (!now || now.at !== ring.at || now.say !== ring.say) return;
    if (!sent.again || ring.tries + 1 >= TRIES) { this.keep('ring', null); return; }
    this.keep('ring', { ...ring, tries: ring.tries + 1, next: Date.now() + 3000 * (ring.tries + 1), reached: [...(ring.reached || []), ...sent.reached] }); // each phone rings once
  }
  async remind({ endpoint, minute, zone, next, tries }) {
    const sent = next < Date.now() - STALE ? { again: false } : await this.tell('rate', { only: endpoint });
    const later = sent.again && tries + 1 < TRIES; // after 1, 5 and 25 minutes
    // Not if the person has chosen another time while it was sending.
    this.sql.exec('UPDATE reminders SET next = ?, tries = ? WHERE endpoint = ? AND next = ? AND minute = ? AND zone = ?', later ? Date.now() + 60e3 * 5 ** tries : nextAt(minute, zone, Math.max(next, Date.now())), later ? tries + 1 : 0, endpoint, next, minute, zone);
  }
  async tell(say, { skip = [], only } = {}) {
    const keys = this.fact('keys'); const origin = this.fact('origin'); const [title, body] = SAY[say]; const topic = say === 'rate' ? 'rate' : 'ripen'; // so that the two don't replace each other
    const out = { reached: [], again: false };
    for (const phone of this.sql.exec('SELECT * FROM phones').toArray()) {
      if (skip.includes(phone.endpoint) || (only && phone.endpoint !== only)) continue;
      let status = 0;
      // The shape is that of a declarative push message, which an iPhone from iOS 18.4 on shows by itself. Before that, sw.js does it.
      try { status = await push(await this.sender(keys, phone.endpoint, origin), phone, { web_push: 8030, notification: { title, body, navigate: `${origin}/`, lang: 'en', dir: 'ltr', silent: false, tag: topic } }, { topic, keep: say === 'rate' ? 3 * 3600 : 3600 }); } catch (e) { console.error(`push: ${e.message}`); }
      if (status >= 200 && status < 300) out.reached.push(phone.endpoint);
      else if (status === 404 || status === 410) this.sql.exec('DELETE FROM phones WHERE endpoint = ?', phone.endpoint);
      else { console.error(`push: ${status}`); if (!status || status === 429 || status >= 500) out.again = true; }
    }
    return out;
  }
  /** Apple asks for the same signature to be used for at least an hour. */
  async sender(keys, endpoint, origin) {
    const to = new URL(endpoint).origin; const known = this.fact(`sign ${to}`);
    if (known && known.until > Date.now()) return known.header;
    const header = await signature(keys, to, origin);
    this.keep(`sign ${to}`, { header, until: Date.now() + 6 * 3600e3 });
    return header;
  }
}
