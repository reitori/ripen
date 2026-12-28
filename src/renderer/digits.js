import { h } from './ui.js';
import { fmtClock, fmtTime } from '../shared/stats.js';

/** The rounded clock. Every digit gets the same width, so nothing jitters. */
export function digits({ sec, plus }, extra = '') {
  const text = fmtClock(sec);
  const el = row(text, `${extra}${text.length > 5 ? ' long' : ''}${plus ? ' over' : ''}`, { role: 'timer' }); // long from 100 minutes on
  // The plus of extra time is small and in the font of the buttons, because some clock fonts have a huge one. Together they take up
  // no more room than the clock does without it, so nothing that a theme draws around the clock is touched.
  if (plus) { el.setAttribute('aria-label', `+${text}`); el.prepend(h('span', { class: 'plus', 'aria-hidden': 'true' }, '+')); }
  return el;
}
/** The time of day in the same large digits, with a small AM or PM beside them. */
export function bigTime(t, h24) {
  const [text, half] = fmtTime(t, h24).split(' ');
  return h('div', { class: 'time-of-day' }, row(text, '', {}), half && h('small', {}, half));
}
function row(text, extra, more) {
  return h('div', { class: `digits ${extra}`, 'aria-label': text, ...more },
    [...text].map((ch) => h('span', { class: ch === ':' ? 'colon' : '', 'aria-hidden': 'true' }, ch)));
}
