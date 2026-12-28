// Ripen in desktop mode, while the person moves between desktops. macOS calls
// them Spaces, and tells apps only that another one is in front, not which.
//
// When someone comes to a desktop, macOS makes the app active that was last
// used there. Two things can go wrong with that:
//  - That app has no window there any more. Then it, or macOS, goes to the
//    desktop where it has one, and the person is taken along. So on a desktop
//    with nothing but Ripen, Ripen becomes the active app, as the Finder would.
//  - That app is Ripen. That looks just like Cmd+Tab, but Ripen must not jump in
//    front of the windows there.
const LOOKS = [0, 60, 120, 180, 260, 360, 520, 700]; // ms after the change. macOS needs a moment to sort itself out.
const CALM = 350; // until then, windows of the desktop before may still be listed
const FINDER = /\/Finder\.app$/;
const REAL_APP = /^(?!\/System\/Library\/(?!CoreServices\/Finder)).+\.app$/; // not a helper of macOS

export class Spaces {
  /**
   * `look()` says who is there, see desktop.js, or null if that can't be known. `focus()` makes Ripen
   * the active app where it is, and `give(app)` another one. `up()` says since when Ripen is in front
   * of the other windows, or 0. `lower()` puts it back behind them.
   */
  constructor({ look, focus, give, up, lower, tell = () => {}, now = Date.now, later = setTimeout }) {
    Object.assign(this, { look, focus, give, up, lower, tell, now, later, at: -1e9, stepped: null, steppedAt: -1e9, given: null, started: now(), log: [] });
  }

  /** For finding out why it might not work on somebody's Mac. Only names of apps, and only the last few moves. */
  note(what, seen) { this.log = [...this.log.slice(-23), [this.now() - this.started, what, seen?.front?.path.split('/').pop() ?? null, seen?.apps.length ?? null]]; this.tell(this.log); }

  /** Another desktop is in front. */
  moved() {
    const at = this.at = this.now();
    this.note('moved', this.look());
    const up = this.up();
    if (up && at - up > 1500) this.lower(); // less than that, and it is Ripen that the person is going to
    for (const ms of LOOKS) this.later(() => { if (this.at === at) this.settle(ms); }, ms);
  }
  /** Another app has become active. Right after a change of desktops, that may be the one that is about to leave. */
  other() { if (this.now() - this.at < 1500) this.settle(0); }

  settle(ms) {
    const seen = this.look();
    if (!seen || this.up()) return;
    const { front, apps } = seen;
    if (!front.own && !apps.length && !FINDER.test(front.path) && this.stepped !== this.at) {
      this.stepped = this.at; this.steppedAt = this.now();
      this.note('stepped in', seen);
      this.focus();
    } else if (front.own && ms >= CALM && this.given !== this.at) {
      this.given = this.at;
      this.giveWay(seen);
    }
  }
  /** Ripen is behind the other windows, so the one on top gets the keyboard. */
  giveWay(seen = this.look()) {
    const to = seen?.front.own && seen.apps.find((a) => REAL_APP.test(a.path));
    if (to) { this.note('gave way', seen); this.give(to); }
  }

  /** Ripen became the active app at `then`, a moment ago. Did the person ask for that, with Cmd+Tab? */
  asked(then) {
    const seen = this.look();
    if ((this.at <= then && then - this.at < 1200) || Math.abs(then - this.steppedAt) < 1200) return false;
    // Without a key it was macOS, for example because an app was closed. On an empty desktop there is nothing to come in front of.
    return !seen || (seen.apps.length > 0 && seen.keys < 1500);
  }
}
