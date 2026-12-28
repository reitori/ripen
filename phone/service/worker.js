// The small service between the Mac and the phone. It belongs to one person: the first Mac that connects claims it,
// and from then on only somebody with the same code may read or write. It keeps scrambled records, the newest copy of
// each, passes changes on at once, and sends a notification when a session ends that was started on the phone.
import { DurableObject } from 'cloudflare:workers';
import { newKeys, push, signature } from './push.js';

const MAX_BODY = 1024 * 1024; const MAX_RECORD = 24 * 1024; const PAGE = 500;
const LATE = 60 * 1000; // a session that ended longer ago than this doesn't ring any more
const TRIES = 4;
const SAY = {
  short: ['Your tomato is ripe', 'Time for a short break.'],
  long: ['Your tomato is ripe', 'Time for a long break.'],
  break: ['Break is over', 'Ready for the next tomato?'],
  test: ['Notifications are on', 'This is how Ripen tells you that a session is over.'],
};
const PUSH_HOSTS = /^([\w-]+\.)*(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com)$/;

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const wrong = (why, status) => json({ error: why }, status);
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const isText = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max;
const isRecord = (r) => r && isText(r.id, 64) && Number.isSafeInteger(r.at) && r.at >= 0 && isText(r.data, MAX_RECORD)
  && (r.ring === undefined || r.ring === null || (Number.isSafeInteger(r.ring.at) && Object.hasOwn(SAY, r.ring.say)));

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    return env.HOME.get(env.HOME.idFromName('home')).fetch(request);
  },
};

export class Home extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS facts (name TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, at INTEGER NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS by_rev ON records (rev);
      CREATE TABLE IF NOT EXISTS phones (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, since INTEGER NOT NULL);`);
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
    const url = new URL(request.url); const what = `${request.method} ${url.pathname}`;
    const live = what === 'GET /api/live';
    // A browser can't add a header to a WebSocket, so the token comes as the second protocol.
    const token = live ? (request.headers.get('Sec-WebSocket-Protocol') || '').split(',')[1]?.trim() : (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!isText(token, 100)) return wrong('code', 401);
    const who = await hash(token); const owner = this.fact('owner');
    if (what === 'POST /api/claim') {
      if (owner && owner !== who) return wrong('taken', 403);
      if (!owner) { this.keep('owner', who); this.keep('origin', url.origin); this.keep('keys', await newKeys()); }
      return json({ ok: true });
    }
    if (!owner) return wrong('unclaimed', 401);
    if (owner !== who) return wrong('code', 401);
    if (live) return this.listen(request);
    if (request.method !== 'POST') return wrong('unknown', 404);
    const text = await request.text(); // counted after reading, because the length in the header may be missing
    if (text.length > MAX_BODY) return wrong('size', 413);
    let body; try { body = JSON.parse(text || '{}'); } catch { return wrong('shape', 400); }
    if (what === 'POST /api/sync') return this.sync(body);
    if (what === 'POST /api/phone') return this.signUp(body);
    if (what === 'POST /api/test') return json({ sent: (await this.tell('test')).reached.length });
    if (what === 'POST /api/forget') return this.forget();
    return wrong('unknown', 404);
  }

  // ---- Records ----
  async sync({ since = 0, records = [] }) {
    if (!Number.isSafeInteger(since) || !Array.isArray(records) || records.length > PAGE || !records.every(isRecord)) return wrong('shape', 400);
    const before = this.fact('rev') || 0; const taken = new Set(); let rev = before; let ring;
    this.ctx.storage.transactionSync(() => {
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
    if (taken.size) {
      const news = JSON.stringify({ from: before, rev, records: records.filter((r) => taken.has(r.id)).map(({ id, at, data }) => ({ id, at, data })) });
      for (const ws of this.ctx.getWebSockets()) try { ws.send(news); } catch { /* it is closing */ }
    }
    const rows = this.sql.exec('SELECT id, at, rev, data FROM records WHERE rev > ? ORDER BY rev LIMIT ?', since, PAGE + 1).toArray();
    const more = rows.length > PAGE; if (more) rows.pop();
    return json({ rev: more ? rows.at(-1).rev : rev, more, key: this.fact('keys').open, phones: this.count(), records: rows.filter((r) => !taken.has(r.id)).map(({ id, at, data }) => ({ id, at, data })) });
  }

  listen(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return wrong('shape', 426);
    const { 0: theirs, 1: mine } = new WebSocketPair();
    this.ctx.acceptWebSocket(mine);
    return new Response(null, { status: 101, webSocket: theirs, headers: { 'Sec-WebSocket-Protocol': 'ripen' } });
  }
  webSocketMessage() { /* changes come by POST, which also arrives when the phone is locked right after */ }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* closed already */ } }

  // ---- The notification at the end ----
  count() { return this.sql.exec('SELECT count(*) AS n FROM phones').one().n; }
  signUp({ endpoint, p256dh, auth, off }) {
    let host = ''; try { const u = new URL(endpoint); host = u.protocol === 'https:' && !u.port ? u.hostname : ''; } catch { /* refused below */ }
    const known = PUSH_HOSTS.test(host) || (this.env.TEST_PUSH && endpoint?.startsWith(this.env.TEST_PUSH)); // this service must not be used to send things elsewhere
    if (!isText(endpoint, 1000) || !known) return wrong('shape', 400);
    if (off) this.sql.exec('DELETE FROM phones WHERE endpoint = ?', endpoint);
    else if (!isText(p256dh, 120) || !isText(auth, 60)) return wrong('shape', 400);
    else {
      this.sql.exec('INSERT OR REPLACE INTO phones VALUES (?, ?, ?, ?)', endpoint, p256dh, auth, Date.now());
      this.sql.exec('DELETE FROM phones WHERE endpoint NOT IN (SELECT endpoint FROM phones ORDER BY since DESC LIMIT 5)');
    }
    return json({ phones: this.count() });
  }

  async setRing(ring) {
    if (!ring || ring.at < Date.now() - LATE) { this.keep('ring', null); await this.ctx.storage.deleteAlarm(); return; }
    this.keep('ring', { ...ring, tries: 0 });
    await this.ctx.storage.setAlarm(ring.at);
  }
  async alarm() {
    const ring = this.fact('ring');
    if (!ring) return;
    if (ring.at > Date.now() + 500) { await this.ctx.storage.setAlarm(ring.at); return; }
    const sent = await this.tell(ring.say, ring.reached);
    // While it was sending, somebody may have paused or started something else.
    const now = this.fact('ring');
    if (!now || now.at !== ring.at || now.say !== ring.say) return;
    if (!sent.again || ring.tries + 1 >= TRIES) { this.keep('ring', null); return; }
    this.keep('ring', { ...ring, tries: ring.tries + 1, reached: [...(ring.reached || []), ...sent.reached] }); // each phone rings once
    await this.ctx.storage.setAlarm(Date.now() + 3000 * (ring.tries + 1));
  }
  async tell(say, skip = []) {
    const keys = this.fact('keys'); const origin = this.fact('origin'); const [title, body] = SAY[say];
    const out = { reached: [], again: false };
    for (const phone of this.sql.exec('SELECT * FROM phones').toArray()) {
      if (skip.includes(phone.endpoint)) continue;
      let status = 0;
      // The shape is that of a declarative push message, which an iPhone from iOS 18.4 on shows by itself. Before that, sw.js does it.
      try { status = await push(await this.sender(keys, phone.endpoint, origin), phone, { web_push: 8030, notification: { title, body, navigate: `${origin}/`, lang: 'en', dir: 'ltr', silent: false, tag: 'ripen' } }); } catch (e) { console.error(`push: ${e.message}`); }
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

  /** Start over: the next Mac that connects claims it. */
  async forget() {
    for (const ws of this.ctx.getWebSockets()) try { ws.close(4001, 'forgotten'); } catch { /* closing */ }
    await this.ctx.storage.deleteAlarm();
    for (const t of ['facts', 'records', 'phones']) this.sql.exec(`DELETE FROM ${t}`);
    return json({ ok: true });
  }
}
