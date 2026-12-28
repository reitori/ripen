// Big tabs and the pages below them, side by side. The logbook, the habits and the
// skill tree lie next to each other this way, and so do the two halves of the summary.
//
// Only the page that is shown has anything in it. Another one is filled when a
// swipe begins to bring it in, and emptied again once it is out of sight.
//
// `list` holds [id, icon, text] for each tab, from left to right. `fill(id, pane)`
// draws a page, and `turn(id)` is called when a tab is clicked.
import { h, icon } from './ui.js';
import { app } from './state.js';

const SLIDE = 380; // ms, a little more than the transition of .pane
const LET_GO = 160; // ms without a movement after which the page goes back

export function deck({ label, list, fill, turn }) {
  const place = (id) => list.findIndex(([x]) => x === id);
  const buttons = list.map(([id, pic, text]) => h('button', { role: 'tab', onclick: () => { if (id !== now) turn(id); } }, icon(pic, 20), text));
  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': label }, buttons);
  const panes = list.map(([id]) => h('div', { class: 'pane', 'data-tab': id }));
  const box = h('div', { class: 'deck' }, panes);
  const pane = (id) => panes[place(id)];
  let now = null;
  let next = null; // the page that is being pulled in, { id, state }
  let resting; let sweeping;

  function sweep() { for (const p of panes) if (p !== pane(now)) p.replaceChildren(); }
  /** Bring a page into view. It slides there, unless nobody can see the way. */
  function show(id) {
    const still = !box.isConnected || box.closest('.page')?.id !== document.getElementById('stage').dataset.view;
    if (!(next?.id === id && next.state === app.s)) fill(id, pane(id));
    release();
    if (now === id) return;
    now = id;
    box.classList.toggle('still', still);
    list.forEach(([x], i) => {
      buttons[i].classList.toggle('on', x === id); buttons[i].setAttribute('aria-selected', String(x === id));
      panes[i].className = `pane ${x === id ? 'on' : i < place(id) ? 'before' : 'after'}`;
    });
    if (still) { sweep(); box.getBoundingClientRect(); box.classList.remove('still'); }
  }
  /** Every page goes to where it belongs. */
  function release() {
    clearTimeout(resting); next = null;
    for (const p of panes) { p.classList.remove('held'); p.style.transform = ''; }
    clearTimeout(sweeping); sweeping = setTimeout(sweep, SLIDE);
  }
  /** The next page follows the fingers in from its side. */
  function follow(id, px) {
    if (next?.id !== id || next.state !== app.s) {
      clearTimeout(sweeping);
      fill(id, pane(id));
      next = { id, state: app.s };
      for (const p of [pane(now), pane(id)]) p.classList.add('held');
    }
    clearTimeout(resting); resting = setTimeout(release, LET_GO);
    const side = place(id) > place(now) ? 1 : -1;
    pane(id).style.transform = `translateX(${side * (box.clientWidth - px)}px)`;
    pane(now).style.transform = `translateX(${-side * px}px)`;
  }
  return { tabs, box, show, follow, drop: () => { if (next) release(); } };
}

/** Put the parts of a page in place. `keep` stays where it is, or an update would end what is being typed or moved in it. */
export function lay(root, above, keep, after = []) {
  if (keep.parentNode === root) { for (const x of [...root.children]) if (x !== keep) x.remove(); keep.before(...above); keep.after(...after); } else root.replaceChildren(...above, keep, ...after);
}
