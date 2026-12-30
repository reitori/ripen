// The challenge closes YouTube and Reddit for some days, except what teaches something and workouts (see ../challenge.js).
import { changed, inState, my } from '../core.js';
import { Challenge } from '../challenge.js';
import { askAbout, pages } from '../links.js';
import { notify } from '../notices.js';
import { showMain } from '../windows.js';

export function startChallenges() {
  my.challenge = new Challenge({
    store: my.store, pages, about: askAbout, changed,
    over: (run, early) => (early ? notify('Challenge ended early', 'YouTube and Reddit are open again.', showMain, true)
      : notify('Challenge complete', `${run.days === 1 ? 'One day' : `${run.days} days`} without YouTube and Reddit, except to learn.`, showMain, true)),
  });
}
const ask = (name) => (arg) => my.challenge.commands[name](arg);
export const challenge = Object.fromEntries(['startChallenge', 'endChallenge', 'keepChallenge', 'leaveOpen', 'closeAgain', 'openAgain'].map((name) => [name, ask(name)]));

inState(() => ({ challenge: my.challenge.state() }));
