// While Ripen is the desktop, a still picture of it is also the wallpaper.
// In Mission Control and while the person changes desktops, macOS draws the
// real wallpaper there and no app, so another picture would show for a moment.
//
// macOS lets an app change only the wallpaper of the desktop in front. So each
// desktop gets the picture when the person is on it, under a file name of its
// own. That name tells later which wallpaper to put back there.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tool } from './mac.js';
import { writeAtomic } from './store.js';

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
const askMac = (to = null) => new Promise((resolve, reject) => {
  execFile(tool('osascript'), ['-l', 'JavaScript', '-e', SCRIPT, JSON.stringify(to)], { timeout: 15000 }, (err, out, said) => {
    try { if (err) throw new Error((said || err.message).trim()); resolve(JSON.parse(out)); } catch (e) { reject(e); }
  });
});
const FILL = { scaling: 3, clipping: true }; // NSImageScaleProportionallyUpOrDown, cut off at the edges
const OURS = /^ripen-([0-9a-f-]{36})-(\d+)\.jpg$/;
// What macOS keeps about every wallpaper. A copy from before the first change is there for rescue only.
const SETTINGS = path.join(os.homedir(), 'Library/Application Support/com.apple.wallpaper/Store/Index.plist');

export class Wallpaper {
  /** `dir` holds the pictures and the list of wallpapers to put back. `free` says whether a desktop with Ripen on it is in front. */
  constructor(dir, { ask = askMac, free = () => true, tell = () => {} } = {}) {
    Object.assign(this, { dir, ask, free, tell, on: false, due: false, queue: Promise.resolve() });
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
      if (!this.due || !(this.on ? this.data.rev && this.free() : this.used)) return;
      this.due = false;
      try { await this.see(); this.tell({ on: this.on, desktops: Object.keys(this.data.before).length }); } catch (e) { this.tell({ on: this.on, error: e.message }); }
    });
    return this.queue;
  }

  async see() {
    const now = await this.ask();
    const file = now.url?.startsWith('file:') ? fileURLToPath(now.url) : '';
    const [, id, rev] = (path.dirname(file) === this.dir && path.basename(file).match(OURS)) || [];
    if (this.on) await this.cover(now, id, Number(rev)); else if (id) await this.putBack(id);
  }

  async cover(now, old, rev) {
    if (old && rev === this.data.rev) return;
    if (!old && !now.url) return; // it could not be put back later
    if (!this.used) try { fs.mkdirSync(this.dir, { recursive: true }); fs.copyFileSync(SETTINGS, path.join(this.dir, 'before.plist')); } catch { /* older systems have no such file */ }
    const id = old || randomUUID();
    if (!old) { this.data.before[id] = { url: now.url, scaling: now.scaling, clipping: now.clipping }; this.save(); } // first of all, so it can't be lost
    const file = path.join(this.dir, `ripen-${id}-${this.data.rev}.jpg`);
    fs.copyFileSync(this.still(), file);
    const { done } = await this.ask({ url: pathToFileURL(file).href, ...FILL });
    if (!done) { fs.rmSync(file, { force: true }); if (!old) { delete this.data.before[id]; this.save(); } throw new Error('macOS kept the old wallpaper.'); }
    this.clear(id, path.basename(file));
  }

  async putBack(id) {
    const before = this.data.before[id];
    if (!before) return;
    const { done } = await this.ask(before);
    if (!done) throw new Error('macOS did not take the wallpaper back.');
    delete this.data.before[id]; this.save();
    this.clear(id);
  }

  /** Remove the pictures of one desktop, except the one in use. */
  clear(id, but) { for (const f of fs.readdirSync(this.dir)) if (f !== but && f.match(OURS)?.[1] === id) fs.rmSync(path.join(this.dir, f), { force: true }); }
}
