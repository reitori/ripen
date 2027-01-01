// Looks at which app is in front: blocked apps make way for Ripen, and in a browser the page counts (see links.js).
import { approved, enabled } from './browsers.js';
import { bus, canBlock, canLinks, focusing, inState, my, send, settings, share } from './core.js';
import { hush, letLinksGo, lookAtPage, minds, pages, takeBack, visits } from './links.js';
import { wake } from './morning.js';
import { isSilent } from './pages.js';
import { frontApp, isBlocked, nameOf } from './system.js';
import { showMain } from './windows.js';

let blockError = null;
let hears = false; let rest = 0; let asked = 0;
/** Runs every two seconds, and at once with `moved` when macOS says that another app came to the front. Once it has said so, asking for the app is only a safety net and happens every ten seconds. */
export async function watchApps(moved = false) {
  if (moved) { hears = true; rest = 0; }
  const s = settings();
  wake();
  my.challenge.tick();
  const challenge = my.challenge.on;
  const browsers = canLinks && enabled(s, challenge);
  const normal = minds();
  const links = browsers && (normal || challenge);
  if (!browsers && visits.last !== null) { // a challenge can end without a settings change
    const pending = visits.prompt;
    visits.reset();
    if (pending) share();
  }
  if (!links && pages.app) { letLinksGo(); share(); } // the morning is over, or the session is of another kind now
  if (!normal) takeBack(); // the same, while a challenge goes on
  if (!browsers && !(focusing() && canBlock && s.blockMode !== 'off')) {
    rest = 0;
    return;
  }
  if (rest > 0 && !(pages.app && !pages.child)) { rest -= 1; lookAtPage(); return; }
  rest = hears && !moved ? 4 : 0;
  const mine = asked += 1;
  try {
    const front = await frontApp();
    if (mine !== asked) return; // a newer look is on its way
    if (blockError) { blockError = null; share(); }
    const blocked = focusing() && canBlock && isBlocked(front, s);
    if (browsers) {
      const before = visits.prompt;
      if (blocked) visits.reset(); else visits.visit(front, s, challenge);
      if (visits.prompt !== before) {
        share();
        if (visits.prompt) showMain();
      }
    }
    if (blocked) {
      showMain();
      send('blocked', { name: nameOf(front) });
      pages.stop();
    } else if (links) {
      if (approved(front, s)) pages.follow(front, !normal);
      else { pages.stop(); if (isSilent(front)) hush(front); }
      lookAtPage();
    }
    if (my.challenge.hiding.app && my.challenge.hiding.app !== pages.app) my.challenge.hiding.stop();
  } catch (e) {
    if (blockError === e.message) return;
    blockError = e.message;
    share();
  }
}

inState(() => ({ blockError }));
bus.on('changed', () => { rest = 0; asked += 1; }); // a look in progress may no longer apply
