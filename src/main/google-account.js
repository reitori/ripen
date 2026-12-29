// Signing in with Google, to read the calendars of one account. Google asks for a registered app (a "client"), and each
// person registers their own copy of Ripen in Google's Personal mode, with the guide in renderer/connect.js. So there is
// no key in this code, no review by Google, and nobody but the person who made the client can sign in with it.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { eventColor } from './google-colors.js';
import { writeAtomic } from './store.js';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';
const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'; // only one: for two, Google makes people tick a box for each
const WAIT = 10 * 60000; // for the person to sign in
const ID = /^(\d+)-[\w-]+\.apps\.googleusercontent\.com$/;

/** Where the person makes their client: Personal mode, for a desktop app, with the calendar among the services it turns on. */
export const SETUP = 'https://console.cloud.google.com/auth/overview/personal?apis=ws&clientType=desktop';

/** The client, from the file that Google offers or from the two lines on its page. */
export function readClient({ text, id, secret }) {
  let found = { id, secret };
  const file = text ?? (/^\s*\{/.test(id || '') ? id : null);
  if (file !== null) {
    let all;
    try { all = JSON.parse(file); } catch { /* handled below */ }
    if (all?.web) throw new Error('This key is for a web application. Make one with Desktop app as its type.');
    if (!all?.installed) throw new Error('That is not the file from Google. Its name starts with client_secret and ends in .json.');
    found = { id: all.installed.client_id, secret: all.installed.client_secret };
  }
  const [a, b] = [found.id, found.secret].map((x) => String(x ?? '').trim());
  if (!ID.test(a)) throw new Error('The Client ID looks different. It ends in .apps.googleusercontent.com.');
  if (/\s/.test(b) || ID.test(b)) throw new Error('The Client secret looks different. Copy the line under the Client ID.');
  return { id: a, secret: b };
}

const random = (n) => randomBytes(n).toString('base64url');
const page = (title, text) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Ripen</title><style>body{font:17px/1.5 -apple-system,sans-serif;display:grid;place-content:center;height:90vh;margin:0;text-align:center;background:#2b2138;color:#fff}h1{font-size:25px;margin:0 0 6px}p{margin:0;opacity:.75}</style><h1>${title}</h1><p>${text}</p></html>`;
const failed = (message, more) => Object.assign(new Error(message), more);

/**
 * `send(url, options)` gives { status, text }, `open(url)` opens the browser. The client and Google's lasting token are in
 * `file`, which only this person can read. The page never gets either back.
 */
export class Account {
  constructor(file, { send, open }) {
    Object.assign(this, { file, send, open, saved: null, staged: null, access: null, waiting: null, trouble: null, labels: new Map() });
    try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); if (s.refresh) this.saved = s; else if (s.id) this.staged = s; } catch { /* not signed in */ }
  }

  /** `trouble` is 'out' when the person has to sign in again, and 'off' when the calendar service is off in their project. */
  state() { return { on: !!this.saved, email: this.saved?.email || null, key: !!(this.staged || this.saved), waiting: !!this.waiting, trouble: this.trouble }; }

  /** Try this client at the next sign-in. It only replaces the one that is signed in if that works. */
  use(client) { this.staged = readClient(client); if (!this.saved) this.write(this.staged); }

  /** Where the calendar service of the person's own project is turned on. */
  switchUrl() { return `https://console.developers.google.com/apis/api/calendar-json.googleapis.com/overview?project=${(this.staged || this.saved)?.id.match(ID)[1]}`; }

  async signIn() {
    this.cancel();
    const client = this.staged || this.saved;
    if (!client) throw new Error('Ripen needs the key from Google first.');
    const verifier = random(48);
    const { code, back } = await this.askPerson(client.id, verifier);
    const got = await this.askToken(client, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: back });
    if (!got.refresh_token) throw new Error('Google did not let Ripen stay signed in. Try again.');
    this.staged = null; this.trouble = null;
    this.keep({ id: client.id, secret: client.secret, refresh: got.refresh_token });
    this.take(got);
  }

  write(what) { writeAtomic(this.file, JSON.stringify(what), 0o600); }
  keep(saved) { this.saved = saved; this.write(saved); }
  take(got) { this.access = { token: got.access_token, until: Date.now() + (Number(got.expires_in) || 3600) * 1000 - 60000 }; }

  /** Open Google in the browser and wait for the answer, which the browser brings to a door on this Mac that is open only for so long. */
  askPerson(id, verifier) {
    return new Promise((resolve, reject) => {
      const state = random(24); let back;
      const server = http.createServer((req, res) => {
        const said = new URLSearchParams(/^\/\?(.*)$/.exec(req.url)?.[1]);
        if (said.get('state') !== state) { res.writeHead(404).end(); return; } // not from Google
        const code = said.get('code');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
        res.end(code ? page('Ripen is connected', 'You can close this tab and go back to Ripen.') : page('Nothing was connected', 'You can close this tab and try again in Ripen.'));
        end(code ? null : new Error(said.get('error') === 'access_denied' ? 'You said no at Google, so nothing is connected.' : 'Google did not let Ripen in. Try again.'), code);
      });
      const late = setTimeout(() => end(failed('Nobody answered at Google. Try again when you are ready.', { late: true })), WAIT);
      const end = (error, code) => {
        clearTimeout(late); server.close(); this.waiting = null;
        if (error) reject(error); else resolve({ code, back });
      };
      this.waiting = end;
      server.on('error', () => end(new Error('Ripen could not wait for Google’s answer. Try again.')));
      server.listen(0, '127.0.0.1', () => {
        back = `http://127.0.0.1:${server.address().port}`;
        this.open(`${AUTH}?${new URLSearchParams({ client_id: id, redirect_uri: back, response_type: 'code', scope: SCOPE, state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent' })}`);
      });
    });
  }
  cancel() { this.waiting?.(failed('Cancelled', { cancelled: true })); }

  async askToken({ id, secret }, more) {
    let got; let said;
    try { got = await this.send(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: id, ...(secret ? { client_secret: secret } : {}), ...more }).toString() }); } catch { throw new Error('Google could not be reached. Check your internet connection.'); }
    try { said = JSON.parse(got.text); } catch { said = {}; }
    if (got.status === 200 && said.access_token) return said;
    if (/client_secret/.test(said.error_description || '')) throw new Error('Google wants the Client secret too.');
    if (['invalid_client', 'unauthorized_client', 'deleted_client'].includes(said.error)) throw failed('Google doesn’t know this key. Check the Client ID and the Client secret, or make a new key.', { out: true });
    if (said.error === 'invalid_grant') throw failed('Google has signed Ripen out. Sign in again.', { out: true });
    throw new Error(`Google has a problem right now (${got.status}). Ripen tries again later.`);
  }

  /** The pass for the next hour. */
  async token() {
    if (this.access && Date.now() < this.access.until) return this.access.token;
    this.renewing ||= this.askToken(this.saved, { grant_type: 'refresh_token', refresh_token: this.saved.refresh })
      .then((got) => { this.take(got); this.trouble = null; }, (e) => { if (e.out) this.trouble = 'out'; throw e; }).finally(() => { this.renewing = null; });
    await this.renewing;
    return this.access.token;
  }

  async read(path, params, again = true) {
    if (!this.saved) throw new Error('Sign in with Google first.');
    const token = await this.token();
    let got; let said;
    try { got = await this.send(`${API}${path}?${new URLSearchParams(params)}`, { headers: { authorization: `Bearer ${token}` } }); } catch { throw new Error('Google could not be reached. Check your internet connection.'); }
    try { said = JSON.parse(got.text); } catch { said = {}; }
    if (got.status === 200) { if (this.trouble === 'off') this.trouble = null; return said; }
    if (got.status === 401 && again) { this.access = null; return this.read(path, params, false); }
    if (got.status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(got.text)) { this.trouble = 'off'; throw failed('Google Calendar is still off in your project at Google.', { off: true }); }
    if (got.status === 401 || /insufficientPermissions|SCOPE_INSUFFICIENT/.test(got.text)) { this.trouble = 'out'; throw failed('Ripen may not see your calendars. Sign in again and allow it.', { out: true }); }
    if (got.status === 404) throw new Error('This calendar is no longer in your account.');
    throw new Error(`Google has a problem right now (${got.status}). Ripen tries again later.`);
  }
  async all(path, params) {
    const items = []; let pageToken;
    do {
      const got = await this.read(path, { ...params, ...(pageToken ? { pageToken } : {}) });
      items.push(...(got.items || [])); ({ nextPageToken: pageToken } = got);
    } while (pageToken && items.length < 25000);
    return items;
  }

  async calendars() {
    const list = await this.all('/users/me/calendarList', { maxResults: 250, fields: 'nextPageToken,items(id,summary,summaryOverride,backgroundColor,primary,selected)' });
    const email = list.find((c) => c.primary)?.id;
    if (email && this.saved && this.saved.email !== email) this.keep({ ...this.saved, email });
    return list;
  }
  /** Everything in one calendar between two moments, with each repeat as a plan of its own. `color` is there if an event has one of its own. */
  async events(id, from, to) {
    const calendar = `/calendars/${encodeURIComponent(id)}`;
    const items = await this.all(`${calendar}/events`, {
      singleEvents: true, orderBy: 'startTime', maxResults: 2500, maxAttendees: 1, timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(),
      fields: 'nextPageToken,items(id,status,eventType,summary,location,description,colorId,eventLabelId,start(date,dateTime),end(date,dateTime),attendees(self,responseStatus))',
    });
    if (items.some((e) => e.eventLabelId)) { // the calendar says what its labels look like
      try { const { labelProperties } = await this.read(calendar, { fields: 'labelProperties' }); this.labels.set(id, new Map(labelProperties?.eventLabels?.map((l) => [l.id, l.backgroundColor]))); } catch { /* the last ones, or the calendar's color */ }
    }
    const labels = this.labels.get(id) || new Map();
    return items.map(({ colorId, eventLabelId, ...e }) => ({ ...e, color: eventColor({ colorId, eventLabelId }, labels) || undefined }));
  }

  /**
   * The client stays, because Google shows its secret only once, and without the token it opens nothing. Google isn't told,
   * because that would also sign out Ripen on the person's other Macs.
   */
  signOut() {
    this.cancel();
    const { id, secret } = this.saved || this.staged || {};
    Object.assign(this, { saved: null, access: null, trouble: null });
    if (id) this.use({ id, secret });
  }
}
