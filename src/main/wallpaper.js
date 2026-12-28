// While Ripen is the desktop, a still picture of it is also the wallpaper.
// In Mission Control and while the person changes desktops, macOS draws the
// real wallpaper there and no app, so another picture would show for a moment.
//
// macOS lets an app change only the wallpaper of the desktop in front. So each
// desktop gets the picture when the person is on it, under a file name of its
// own. That name tells later which wallpaper to put back there.
//
// When Ripen quits, all of them go back at once: the one in front as above,
// and the others through the list that macOS keeps (see wallpaper-store.js).
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tool } from './mac.js';
import { writeAtomic } from './store.js';
import * as macStore from './wallpaper-store.js';

// Tells the wallpaper of the main screen, after changing it if a new one is given.
const SCRIPT = `ObjC.import('AppKit');
function run([wish]) {
  const to = JSON.parse(wish), space = $.NSWorkspace.sharedWorkspace, screen = $.NSScreen.screens.objectAtIndex(0);
  const SCALE = $.NSWorkspaceDesktopImageScalingKey, CLIP = $.NSWorkspaceDesktopImageAllowClippingKey;
  let done = true;
  if (to) {
    const how = $.NSMutableDictionary.alloc.init;
    if (SCALE && to.scaling !== null) how.setObjectForKey($.NSNumber.numberWithInt(to.scaling), SCALE);
    if (CLIP && to.clipping !== null) how.setObjectForKey($.NSNumber.numberWithBool(to.clipping), CLIP);
    done = space.setDesktopImageURLForScreenOptionsError($.NSURL.URLWithString(to.url), screen, how, null);
  }
  const now = space.desktopImageURLForScreen(screen), how = space.desktopImageOptionsForScreen(screen);
  const read = (key) => { const v = !key || how.isNil() ? null : how.objectForKey(key); return !v || v.isNil() ? null : ObjC.unwrap(v); };
  return JSON.stringify({ done: !!done, url: now.isNil() ? null : ObjC.unwrap(now.absoluteString), scaling: read(SCALE), clipping: read(CLIP) });
}`;
const question = (to) => [tool('osascript'), ['-l', 'JavaScript', '-e', SCRIPT, JSON.stringify(to)]];
let running = null;
const askMac = (to = null) => new Promise((resolve, reject) => {
  running = execFile(...question(to), { timeout: 15000 }, (err, out, said) => {
    running = null;
    try { if (err) throw new Error((said || err.message).trim()); resolve(JSON.parse(out)); } catch (e) { reject(e); }
  });
});
/** The same, for when Ripen quits: it waits for the answer. A question that is still open would come too late, and is dropped. */
const askNow = (to = null) => { running?.kill(); running = null; return JSON.parse(execFileSync(...question(to), { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] })); };
const FILL = { scaling: 3, clipping: true }; // NSImageScaleProportionallyUpOrDown, cut off at the edges
const OURS = /^ripen-([0-9a-f-]{36})-(\d+)\.jpg$/;

export class Wallpaper {
  /** `dir` holds the pictures and the list of wallpapers to put back. `free` says whether a desktop with Ripen on it is in front. */
  constructor(dir, { ask = askMac, now = askNow, mac = macStore, free = () => true, tell = () => {} } = {}) {
    Object.assign(this, { dir, ask, now, mac, free, tell, on: false, over: false, due: false, queue: Promise.resolve() });
    this.list = path.join(dir, 'wallpapers.json');
    this.data = { rev: 0, key: '', before: {} };
    try { this.data = { ...this.data, ...JSON.parse(fs.readFileSync(this.list, 'utf8')) }; } catch { /* nothing was changed yet */ }
  }

  /** Whether some desktop may still have the picture. */
  get used() { return Object.keys(this.data.before).length > 0; }
  /** What the picture shows, to know when a new one is needed. */
  get key() { return this.data.key; }
  still(rev = this.data.rev) { return path.join(this.dir, `still-${rev}.jpg`); }
  save() { fs.mkdirSync(this.dir, { recursive: true }); writeAtomic(this.list, JSON.stringify(this.data)); }

  /** Start or stop. Stopping puts the wallpapers back, each when its desktop is next in front. */
  want(on) { if (on === this.on) return this.queue; this.on = on; return this.look(); }

  /** A new picture of the home page. It gets a new name, because macOS doesn't look into a file that it already shows. */
  picture(jpeg, key) {
    const old = this.still();
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.still(this.data.rev + 1), jpeg);
    this.data.rev += 1; this.data.key = key; this.save();
    fs.rmSync(old, { force: true });
    return this.look();
  }

  /** Another desktop may be in front, or something else has changed: see to the wallpaper there, now or once it is free. */
  look() { this.due = true; return this.go(); }
  go() {
    this.queue = this.queue.then(async () => {
      if (this.over || !this.due || !(this.on ? this.data.rev && this.free() : this.used)) return;
      this.due = false;
      try { await this.see(); this.tell({ on: this.on, desktops: Object.keys(this.data.before).length }); } catch (e) { this.tell({ on: this.on, error: e.message }); }
    });
    return this.queue;
  }

  /** The id and number of Ripen's picture at an address, if it is one. */
  mine(url) {
    const file = url?.startsWith('file:') ? fileURLToPath(url) : '';
    const [, id, rev] = (path.dirname(file) === this.dir && path.basename(file).match(OURS)) || [];
    return [id, rev];
  }
  async see() {
    const now = await this.ask();
    const [id, rev] = this.mine(now.url);
    if (this.over) return;
    if (this.on) await this.cover(now, id, Number(rev)); else if (id) await this.putBack(id);
  }

  async cover(now, old, rev) {
    if (old && rev === this.data.rev) return;
    if (!old && !now.url) return; // it could not be put back later
    const id = old || randomUUID();
    if (!old) this.remember(id);
    if (!old) { this.data.before[id] = { url: now.url, scaling: now.scaling, clipping: now.clipping }; this.save(); } // first of all, so it can't be lost
    const file = path.join(this.dir, `ripen-${id}-${this.data.rev}.jpg`);
    fs.copyFileSync(this.still(), file);
    const { done } = await this.ask({ url: pathToFileURL(file).href, ...FILL });
    if (!done) { fs.rmSync(file, { force: true }); if (!old) { delete this.data.before[id]; this.save(); } throw new Error('macOS kept the old wallpaper.'); }
    this.clear(id, path.basename(file));
  }

  async putBack(id) {
    if (this.special(id)) this.viaList();
    const before = this.data.before[id];
    if (!before) return;
    const { done } = await this.ask(before);
    if (!done) throw new Error('macOS did not take the wallpaper back.');
    this.forget(id);
  }

  /** Keep the list of macOS as it is before a desktop gets its picture. It knows more than an address, such as a wallpaper that moves or changes with the time of day. */
  remember(id) {
    fs.mkdirSync(this.dir, { recursive: true });
    for (const f of [...(this.used ? [] : ['before.plist']), `before-${id}.plist`]) try { fs.copyFileSync(this.mac.STORE, path.join(this.dir, f)); } catch { /* macOS 13 has no such list */ }
  }
  /** The wallpaper of a desktop is back. */
  forget(id) {
    delete this.data.before[id]; this.save();
    this.clear(id); fs.rmSync(path.join(this.dir, `before-${id}.plist`), { force: true });
  }

  /** The lists from before the picture with this id came. */
  earlier(id) { return [`before-${id}.plist`, 'before.plist'].flatMap((f) => { try { return [this.mac.asText(path.join(this.dir, f))]; } catch { return []; } }); }
  /** Whether the wallpaper before was more than a picture, such as one that moves. Then an app can't set it, and only the list can bring it back. */
  special(id) { try { return !this.mac.plain(id, this.earlier(id)); } catch { return false; } }
  /** Put back all wallpapers that the list knows. For about two seconds, nothing else happens in Ripen. */
  viaList() {
    const left = this.mac.putAllBack((id) => this.earlier(id), this.dir);
    for (const id of Object.keys(this.data.before)) if (!left.has(id)) this.forget(id);
  }

  /** Ripen quits: put every wallpaper back before this returns. What can't be put back now has another chance at the next start. */
  quit() {
    if (this.over) return;
    this.on = false; this.over = true;
    if (!this.used) return;
    const said = {}; const since = Date.now();
    try { // the desktop in front. This is quick, so it comes first.
      const [id] = this.mine(this.now().url); const before = this.data.before[id];
      if (before && !this.special(id)) { if (!this.now(before).done) throw new Error('macOS did not take the wallpaper back.'); this.forget(id); }
    } catch (e) { said.error = e.message; }
    if (this.used) try { this.viaList(); } catch (e) { said.others = e.message; }
    this.tell({ on: false, quit: true, desktops: Object.keys(this.data.before).length, ms: Date.now() - since, ...said });
  }

  /** Remove the pictures of one desktop, except the one in use. */
  clear(id, but) { for (const f of fs.readdirSync(this.dir)) if (f !== but && f.match(OURS)?.[1] === id) fs.rmSync(path.join(this.dir, f), { force: true }); }
}
