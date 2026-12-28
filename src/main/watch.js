// Looks at which app is in front: blocked apps make way for Ripen, and in a browser the page counts (see links.js).
import path from 'node:path';
import { bus, canLinks, focusing, inState, isMac, my, send, settings, share } from './core.js';
import { hush, letLinksGo, lookAtPage, minds, pages, takeBack } from './links.js';
import { frontApp, isBlocked } from './mac.js';
import { wake } from './morning.js';
import { isSilent } from './pages.js';
import { showMain } from './windows.js';

let blockError = null;
let hears = false; let rest = 0; let asked = 0;
/** Runs every two seconds, and at once with `moved` when macOS says that another app came to the front. Once it has said so, asking for the app is only a safety net and happens every ten seconds. */
export async function watchApps(moved = false) {
  if (moved) { hears = true; rest = 0; }
  const s = settings();
  wake();
  my.challenge.tick();
  const links = canLinks && (minds() || my.challenge.on);
  if (!links && pages.app) { letLinksGo(); share(); } // the morning is over, or the session is of another kind now
  if (!minds()) takeBack(); // the same, while a challenge goes on
  if (!links && !(focusing() && isMac && s.blockMode !== 'off')) {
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
    if (my.engine.s.phase === 'focus' && isBlocked(front, s)) {
      showMain();
      send('blocked', { name: path.basename(front, '.app') });
      pages.stop();
    } else if (links) { pages.follow(front, !minds()); hush(isSilent(front) ? front : null); lookAtPage(); }
  } catch (e) {
    if (blockError === e.message) return;
    blockError = e.message;
    share();
  }
}

inState(() => ({ blockError }));
bus.on('changed', () => { rest = 0; }); // there may be something else to look for now
