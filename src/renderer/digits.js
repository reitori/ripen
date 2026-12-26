import { h } from './ui.js';
import { fmtClock, fmtTime } from '../shared/stats.js';

/** The rounded clock. Every digit gets the same width, so nothing jitters. */
export function digits({ sec, plus }, extra = '') {
  return row(`${plus ? '+' : ''}${fmtClock(sec)}`, extra, { role: 'timer' });
}
/** The time of day in the same large digits, with a small AM or PM beside them. */
export function bigTime(t, h24) {
  const [text, half] = fmtTime(t, h24).split(' ');
  return h('div', { class: 'time-of-day' }, row(text, '', {}), half && h('small', {}, half));
}
function row(text, extra, more) {
  return h('div', { class: `digits ${extra}`, 'aria-label': text, ...more },
    [...text].map((ch) => h('span', { class: ch === ':' ? 'colon' : ch === '+' ? 'plus' : '', 'aria-hidden': 'true' }, ch)));
}
