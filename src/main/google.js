// The person's Google calendars, read only. They come in two ways: from the account the person signed in to (see
// google-account.js), or one by one through the secret address that Google gives each calendar.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TAG_COLORS } from '../shared/colors.js';
import { plansBetween, readAddress, readEvents, readFeed } from './feed.js';
import { Account } from './google-account.js';
import { calendarColor } from './google-colors.js';
import { writeAtomic } from './store.js';

const FRESH = 5 * 60000; // how long the plans count as new
const COLORS = ['#4684D4', '#7C69D6', '#259672', '#CA6C27', '#B057AB']; // the first ones are those that no tag starts with
const DAY = 864e5;
const OWNER = 0o600; // only this person's account on the Mac may read the files
/** Tells whether anything is new. Google also writes down when it made the file, which always is. */
const markOf = (text) => createHash('sha256').update(text.replace(/^DTSTAMP.*$/gm, '')).digest('hex');

/**
 * `get(url, options)` fetches a page and gives { status, text }, and `open(url)` opens the browser. The addresses, the
 * account and the last plans are in files of their own in `dir`, apart from Ripen's data, so they are in no backup and
 * not in iCloud Drive. The page never gets an address or a key.
 * In the list, a calendar with a `url` has a secret address, and one with a `gid` belongs to the account.
 */
export class Google {
  constructor(dir, { get, open, changed = () => {} }) {
    Object.assign(this, { dir: path.join(dir, 'Google Calendar'), get, changed, stamp: 1, list: [], marks: new Map(), feeds: new Map(), tried: new Map(), errors: new Map() });
    try { this.list = JSON.parse(fs.readFileSync(this.file(), 'utf8')).filter((c) => c?.id && (c.url || c.gid)); } catch { /* none yet */ }
    this.account = new Account(path.join(this.dir, 'account.json'), { send: get, open });
    // The account is asked for the plans of this time, and for more once somebody looks further.
    const today = new Date().setHours(0, 0, 0, 0);
    this.reach = { from: today - 45 * DAY, to: today + 200 * DAY };
  }

  file(c) { return path.join(this.dir, c ? `${c.id}.${c.gid ? 'json' : 'ics'}` : 'calendars.json'); }
  save() { writeAtomic(this.file(), JSON.stringify(this.list), OWNER); }
  /** Something to see has changed. */
  news() { this.stamp += 1; this.changed(); }

  state() {
    return { stamp: this.stamp, account: this.account.state(), calendars: this.list.map(({ id, gid, name, color, theirs, on, at }) => ({ id, name, color, theirs, on, at, account: !!gid, error: this.errors.get(id) || null })) };
  }

  /** Connect a calendar, or give one that is already here its new address. */
  async add(text) {
    const { me, url } = readAddress(text);
    const old = this.list.find((c) => c.me === me);
    if (old?.gid) { this.edit({ id: old.id, on: true }); return old.id; } // the account has it already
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
    const text = c.gid ? JSON.stringify(await this.account.events(c.gid, this.reach.from, this.reach.to)) : await this.readAddressOf(c);
    c.at = Date.now();
    const mark = markOf(text);
    if (this.marks.get(c.id) === mark) return this.feeds.get(c.id);
    const feed = this.read(c, text);
    writeAtomic(this.file(c), text, OWNER);
    this.marks.set(c.id, mark); this.feeds.set(c.id, feed);
    this.fresh = true;
    return feed;
  }
  read(c, text) { return c.gid ? readEvents(JSON.parse(text)) : readFeed(text, c.me); }
  async readAddressOf(c) {
    let got;
    try { got = await this.get(c.url); } catch { throw new Error('Google could not be reached. Check your internet connection.'); } // the error may hold the address
    if ([401, 403, 404, 410].includes(got.status)) throw new Error('Google doesn’t accept this address. Copy it again, or the new one if it was reset.');
    if (got.status !== 200) throw new Error(`Google has a problem right now (${got.status}). Ripen tries again later.`);
    return got.text;
  }

  // ---- The account ----
  /** Sign in and bring in the account's calendars. */
  async signIn() {
    try { await this.account.signIn(); await this.listCalendars(); } finally { this.news(); }
    await this.refresh(true);
  }
  /** Follow the calendars that are in the account now. Which are on at first is what the person sees at Google. The color stays Google's until somebody picks another one here. */
  async listCalendars() {
    this.listed = Date.now();
    const there = await this.account.calendars();
    for (const g of there) {
      const me = g.id.toLowerCase(); const color = calendarColor(g.backgroundColor) || COLORS[0]; const old = this.list.find((c) => c.gid === g.id || c.me === me);
      if (!old) this.list.push({ id: randomUUID(), gid: g.id, me, name: (g.summaryOverride || g.summary || g.id).slice(0, 60), color, theirs: color, on: !!(g.primary || g.selected) });
      else {
        if (!old.gid) { this.forget(old); delete old.url; old.gid = g.id; } // its address isn't needed any more
        if (!old.theirs || old.color === old.theirs) old.color = color;
        old.theirs = color;
      }
    }
    for (const c of this.list.filter((x) => x.gid && !there.some((g) => g.id === x.gid))) this.drop(c);
    this.save(); this.news();
  }
  signOut() {
    this.account.signOut();
    for (const c of this.list.filter((x) => x.gid)) this.drop(c);
    this.save(); this.news();
  }

  /** Look for new plans. Only asked for while the calendar is on screen, so it costs nothing otherwise. */
  async refresh(now = false) {
    const known = () => JSON.stringify([this.account.trouble, ...this.errors]); const before = known();
    this.fresh = false;
    // New calendars in the account turn up when the person asks, and once a day.
    if (this.account.saved && (now || Date.now() - (this.listed || 0) > DAY)) await this.listCalendars().catch(() => {}); // what is wrong shows with each calendar
    const due = this.list.filter((c) => c.on && (now || Date.now() - (this.tried.get(c.id) || 0) > FRESH));
    await Promise.all(due.map((c) => this.load(c).then(() => this.errors.delete(c.id), (e) => this.errors.set(c.id, e.message))));
    for (const c of due) if (!this.list.includes(c)) this.forget(c); // disconnected in the meantime
    if (due.length) this.save();
    if (this.fresh || before !== known()) this.news();
  }

  /** The plans from the last time, for right after the start and without internet. */
  feedOf(c) {
    if (!this.feeds.has(c.id)) {
      try { const text = fs.readFileSync(this.file(c), 'utf8'); this.feeds.set(c.id, this.read(c, text)); this.marks.set(c.id, markOf(text)); } catch { return { plans: [] }; }
    }
    return this.feeds.get(c.id);
  }

  between(from, to) {
    if (from < this.reach.from || to > this.reach.to) {
      this.reach = { from: Math.min(this.reach.from, from - 60 * DAY), to: Math.max(this.reach.to, to + 60 * DAY) };
      for (const c of this.list) if (c.gid) this.tried.delete(c.id); // the next look is at once
    }
    return this.list.filter((c) => c.on).flatMap((c) => plansBetween(this.feedOf(c), from, to).map((p) => ({ ...p, id: `${c.id}|${p.id}`, color: p.color || c.color, calendar: c.name })));
  }

  edit({ id, name, color, on }) {
    const c = this.list.find((x) => x.id === id);
    if (!c) return;
    Object.assign(c, name?.trim() ? { name: name.trim().slice(0, 60) } : {}, /^#[0-9a-f]{6}$/i.test(color) ? { color } : {}, on === undefined ? {} : { on: !!on });
    this.save(); this.news();
  }

  /** What was read from a calendar, in memory and on the disk. */
  forget(c) {
    for (const all of [this.marks, this.feeds, this.tried, this.errors]) all.delete(c.id);
    fs.rmSync(this.file(c), { force: true });
  }
  drop(c) { this.list = this.list.filter((x) => x !== c); this.forget(c); }
  remove(id) {
    const c = this.list.find((x) => x.id === id);
    if (!c) return;
    this.drop(c); this.save(); this.news();
  }
}
