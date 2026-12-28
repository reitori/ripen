// The person's Google calendars, read only. Google gives each calendar a secret address that anyone who has it can
// read the plans from, so there is no account to sign in to and nothing secret in Ripen's own code.
// OPEN QUESTION: is pasting one address per calendar fine, or should there be a "Sign in with Google" button?
// That needs a Google Cloud project in the owner's name, and without Google's review people see a warning and only 100 can
// join. Only `add` and `load` below would change, everything on the page stays the same.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TAG_COLORS } from '../shared/colors.js';
import { plansBetween, readAddress, readFeed } from './feed.js';
import { writeAtomic } from './store.js';

const FRESH = 5 * 60000; // how long the plans count as new
const COLORS = ['#4684D4', '#7C69D6', '#259672', '#CA6C27', '#B057AB']; // the first ones are those that no tag starts with
const OWNER = 0o600; // only this person's account on the Mac may read the files
/** Tells whether anything is new. Google also writes down when it made the file, which always is. */
const markOf = (text) => createHash('sha256').update(text.replace(/^DTSTAMP.*$/gm, '')).digest('hex');

/**
 * `get(url)` fetches a page and gives { status, text }. The addresses and the last plans are in files of their own in
 * `dir`, apart from Ripen's data, so they are in no backup and not in iCloud Drive. The page never gets an address.
 */
export class Google {
  constructor(dir, { get, changed = () => {} }) {
    Object.assign(this, { dir: path.join(dir, 'Google Calendar'), get, changed, stamp: 1, list: [], marks: new Map(), feeds: new Map(), tried: new Map(), errors: new Map() });
    try { this.list = JSON.parse(fs.readFileSync(this.file(), 'utf8')).filter((c) => c?.id && c.url); } catch { /* none yet */ }
  }

  file(id) { return path.join(this.dir, id ? `${id}.ics` : 'calendars.json'); }
  save() { writeAtomic(this.file(), JSON.stringify(this.list), OWNER); }
  /** Something to see has changed. */
  news() { this.stamp += 1; this.changed(); }

  state() {
    return { stamp: this.stamp, calendars: this.list.map(({ id, name, color, on, at }) => ({ id, name, color, on, at, error: this.errors.get(id) || null })) };
  }

  /** Connect a calendar, or give one that is already here its new address. */
  async add(text) {
    const { me, url } = readAddress(text);
    const old = this.list.find((c) => c.me === me);
    const c = { id: old?.id || randomUUID(), color: COLORS.find((x) => !this.list.some((o) => o.color === x)) || TAG_COLORS[this.list.length % TAG_COLORS.length], ...old, me, url, on: true };
    const feed = await this.load(c);
    c.name ||= (feed.name || me).slice(0, 60);
    if (old) Object.assign(old, c); else this.list.push(c);
    this.save(); this.news();
    return c.id;
  }

  /** Fetch the plans of one calendar. */
  async load(c) {
    this.tried.set(c.id, Date.now());
    let got;
    try { got = await this.get(c.url); } catch { throw new Error('Google could not be reached. Check your internet connection.'); } // the error may hold the address
    if ([401, 403, 404, 410].includes(got.status)) throw new Error('Google doesn’t accept this address any more. If it was reset, copy the new one.');
    if (got.status !== 200) throw new Error(`Google has a problem right now (${got.status}). Ripen tries again later.`);
    c.at = Date.now();
    const mark = markOf(got.text);
    if (this.marks.get(c.id) === mark) return this.feeds.get(c.id);
    const feed = readFeed(got.text, c.me);
    writeAtomic(this.file(c.id), got.text, OWNER);
    this.marks.set(c.id, mark); this.feeds.set(c.id, feed);
    this.fresh = true;
    return feed;
  }

  /** Look for new plans. Only asked for while the calendar is on screen, so it costs nothing otherwise. */
  async refresh(now = false) {
    const due = this.list.filter((c) => c.on && (now || Date.now() - (this.tried.get(c.id) || 0) > FRESH));
    if (!due.length) return;
    const before = JSON.stringify([...this.errors]);
    this.fresh = false;
    await Promise.all(due.map((c) => this.load(c).then(() => this.errors.delete(c.id), (e) => this.errors.set(c.id, e.message))));
    for (const c of due) if (!this.list.includes(c)) fs.rmSync(this.file(c.id), { force: true }); // disconnected in the meantime
    if (this.list.length) this.save();
    if (this.fresh || before !== JSON.stringify([...this.errors])) this.news();
  }

  /** The plans from the last time, for right after the start and without internet. */
  feedOf(c) {
    if (!this.feeds.has(c.id)) {
      try { const text = fs.readFileSync(this.file(c.id), 'utf8'); this.feeds.set(c.id, readFeed(text, c.me)); this.marks.set(c.id, markOf(text)); } catch { return { plans: [] }; }
    }
    return this.feeds.get(c.id);
  }

  between(from, to) {
    return this.list.filter((c) => c.on).flatMap((c) => plansBetween(this.feedOf(c), from, to).map((p) => ({ ...p, id: `${c.id}|${p.id}`, color: c.color, calendar: c.name })));
  }

  edit({ id, name, color, on }) {
    const c = this.list.find((x) => x.id === id);
    if (!c) return;
    Object.assign(c, name?.trim() ? { name: name.trim().slice(0, 60) } : {}, /^#[0-9a-f]{6}$/i.test(color) ? { color } : {}, on === undefined ? {} : { on: !!on });
    this.save(); this.news();
  }

  remove(id) {
    this.list = this.list.filter((c) => c.id !== id);
    for (const all of [this.marks, this.feeds, this.tried, this.errors]) all.delete(id);
    fs.rmSync(this.file(id), { force: true });
    this.save(); this.news();
  }
}
