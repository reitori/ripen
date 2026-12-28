// Do Not Disturb while you focus. macOS has no direct way for an app to switch
// it, so this runs a shortcut that the person adds once (see shortcut/README.md).
// Two shortcuts made by hand, "Ripen On" and "Ripen Off", work as well.
export const NAME = 'Ripen Focus';
const BY_HAND = ['Ripen On', 'Ripen Off'];

export class Quiet {
  /**
   * `call(args, input)` runs the `shortcuts` tool. `on` is the name of the Focus that
   * Ripen turned on, or null. `keep(on)` saves it, so it can be turned off after a crash.
   */
  constructor({ call, on = null, keep, changed }) {
    Object.assign(this, { call, on, keep, changed, wanted: !!on, kind: null, looked: false, error: null, busy: Promise.resolve() });
  }

  get state() { return { ready: !!this.kind, looked: this.looked, on: !!this.on, error: this.error }; }

  /** See which shortcut is there, if any. */
  async look() {
    const before = JSON.stringify(this.state);
    try {
      const names = (await this.call(['list'])).split('\n').map((n) => n.trim());
      this.kind = [NAME, 'DND Raycast'].find((n) => names.includes(n)) || (BY_HAND.every((n) => names.includes(n)) ? 'by hand' : null);
      this.error = null;
    } catch (e) { this.kind = null; this.error = e.message; }
    this.looked = true;
    if (JSON.stringify(this.state) !== before) this.changed();
    return !!this.kind;
  }

  /** Whether it is on, or about to be. */
  get active() { return this.wanted || !!this.on; }

  async ask(word) {
    if (this.kind !== 'by hand') return (await this.call(['run', this.kind], `${word}\n`)).trim();
    if (word !== 'status') await this.call(['run', BY_HAND[word === 'on' ? 0 : 1]]);
    return '';
  }

  /** Ask for quiet, or for its end. Resolves when macOS has done it. */
  want(on) {
    if (on !== this.wanted) { this.wanted = on; this.busy = this.busy.then(() => this.settle()); }
    return this.busy;
  }

  async settle() {
    if (this.wanted === !!this.on || (!this.kind && !await this.look())) return;
    try {
      if (this.wanted) {
        if (await this.ask('status')) return; // a Focus of the person's own is on, so leave it alone
        await this.ask('on');
        this.on = await this.ask('status') || 'on';
      } else {
        // They may have switched to another Focus since. That one stays.
        if (this.on === 'on' || await this.ask('status') === this.on) await this.ask('off');
        this.on = null;
      }
      this.error = null;
    } catch (e) { this.error = e.message; this.kind = null; }
    this.keep(this.on);
    this.changed();
  }
}
