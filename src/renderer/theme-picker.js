import { cmd, h, icon, sheet, toast } from './ui.js';
import { app } from './state.js';
import { pieceOf } from './pieces.js';
import { stillPlates } from './plates.js';
import { backdrop } from './theme.js';

const loaded = new Map();
function clockFont(t) {
  const f = t.fonts.clock;
  if (!f) return {};
  if (!f.file) return { 'font-family': `"${String(f.family).replace(/"/g, '')}"` };
  if (loaded.get(t.id)?.src !== f.file) {
    if (loaded.has(t.id)) document.fonts.delete(loaded.get(t.id).face);
    const face = new FontFace(`Preview ${t.id}`, `url("${f.file}")`, { weight: f.weight || '100 900' });
    document.fonts.add(face); face.load().catch(() => {});
    loaded.set(t.id, { src: f.file, face });
  }
  return { 'font-family': `"Preview ${t.id}", sans-serif` };
}

/** A small picture of a theme, drawn from its own colours. */
export function preview(t) {
  const c = { bgTop: '#181b26', bgLow: '#282e3a', clock: '#fff', ...t.colors };
  const dot = (kind, i) => {
    const pictures = t.pieces[kind].thumbs || t.pieces[kind].images;
    const el = pictures ? h('img', { src: pictures[i % pictures.length], alt: '' }) : pieceOf(t, kind, 29, i);
    el.style.marginBottom = `${(i % 3) * 3}px`;
    return el;
  };
  // The background is laid out at window size and then scaled down.
  const back = backdrop('home', t);
  back.classList.add('theme-back');
  back.style.background = `linear-gradient(${c.bgTop}, ${c.bgLow})`;
  back.append(...stillPlates(t));
  if (c.ink) back.style.setProperty('--ink', c.ink);
  return h('span', { class: 'theme-shot' }, back,
    h('em', { style: { color: c.clock, ...clockFont(t) } }, '25:00'), h('span', { class: 'theme-pieces' }, ['done', 'done', 'abandoned', 'done', 'done', 'done', 'abandoned', 'done'].map(dot)));
}

export async function themeSheet() {
  let list = await cmd('themes');
  const theme = () => list.themes.find((t) => t.id === app.s.settings.theme);
  const reload = async (me) => { list = await cmd('themes'); await cmd('settings', {}); me.redraw(); };
  sheet('Theme', (me) => [
    h('div', { class: 'theme-grid' }, list.themes.map((t) => {
      const on = t.id === app.s.settings.theme;
      return h('button', { class: on ? 'on' : '', 'aria-pressed': String(on), onclick: async () => { await cmd('settings', { theme: t.id, trail: false }); me.redraw(); }, title: t.description }, preview(t), h('b', {}, t.name, on && icon('check', 13)), h('small', {}, t.description));
    })),
    theme()?.pictureSlot && h('div', { class: 'own-picture' }, h('span', { class: 'grow' }, h('b', {}, 'Picture on the home screen'), h('small', {}, theme().ownPicture ? 'You are using your own picture.' : 'A PNG with a clear background looks best. JPG works too.')),
      theme().ownPicture && h('button', { class: 'btn quiet', onclick: async () => { await cmd('originalPicture'); await reload(me); } }, 'Use Original'),
      h('button', { class: 'btn', onclick: async () => { if (await cmd('choosePicture')) await reload(me); } }, 'Choose Picture')),
    list.problems.map((p) => h('p', { class: 'error', role: 'alert' }, p)),
    app.s.settings.rotate && h('p', { class: 'empty' }, 'Your schedule is on. The theme you pick here stays until its next time.'),
    h('p', { class: 'empty' }, 'Make a copy of a theme to change its colors, background or artwork.'),
    h('footer', {}, h('button', { class: 'btn quiet', onclick: () => cmd('openThemes') }, 'Open Themes Folder'), h('button', { class: 'btn quiet', onclick: async () => { await reload(me); toast('Themes reloaded'); } }, 'Reload'),
      h('button', { class: 'btn quiet push', onclick: async () => { const id = await cmd('copyTheme', app.s.settings.theme); await reload(me); await cmd('settings', { theme: id, trail: false }); me.redraw(); toast('Copied. Edit theme.json, then press Reload.'); } }, 'Make a Copy'),
      h('button', { class: 'btn primary', onclick: () => me.close() }, 'Done')),
  ], { width: 860, className: 'theme-sheet' });
}
