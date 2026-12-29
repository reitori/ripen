// What a theme says about a piece, for the session panel and the list of marked ones.
import { h } from './ui.js';

/** `e` is an entry from shared/facts.js. `all` has the title above it and the note below it. */
export function section(e, all) {
  if (!e) return null;
  return h('section', { class: 'facts' }, all.title && h('h3', {}, all.title),
    e.badge && h('span', { class: `badge ${e.badge[1]}` }, e.badge[0]),
    e.quote && h('blockquote', {}, e.quote), e.by && h('cite', {}, e.by), e.title && h('h4', {}, e.title),
    e.rows.length > 0 && h('dl', {}, e.rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    e.text.map((p) => h('p', {}, p)), e.source && h('small', {}, e.source), all.note && h('small', { class: 'always' }, all.note));
}
