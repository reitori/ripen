// Small building blocks shared by every screen.
import { app } from './state.js';
const PATHS = {
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7', plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18', check: 'M5 13l4.5 4.5L19 7', pause: 'M9 6v12M15 6v12', play: 'M8 5.5v13l11-6.5z', stop: 'M7 7h10v10H7z',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', calendar: 'M5 6.5h14v13H5zM5 10.5h14M9 4v4M15 4v4', chart: 'M5 19V11M12 19V5M19 19v-6',
  noise: 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10v4', flag: 'M6 20V5M6 5h11l-2.5 4L17 13H6', pencil: 'M5 19l1-4L16 5l3 3L9 18z',
  more: 'M6 12h.01M12 12h.01M18 12h.01', search: 'M11 5a6 6 0 100 12 6 6 0 000-12zM15.5 15.5L20 20', grip: 'M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01', filter: 'M5 7h14M8 12h8M11 17h2',
  book: 'M12 7c-1.7-1.3-4.3-1.9-7.5-1.9v12.6c3.2 0 5.8.6 7.5 1.9 1.7-1.3 4.3-1.9 7.5-1.9V5.1C16.3 5.1 13.7 5.7 12 7zM12 7v12.6',
  minus: 'M5 12h14', table: 'M4 5.5h16v13H4zM4 10h16M4 14.2h16M9.8 5.5v13', trash: 'M5 7.5h14M10 7.5V5h4v2.5M7 7.5l.9 12h8.2l.9-12', tree: 'M9 4h6v5H9zM3.5 15h6v5h-6zM14.5 15h6v5h-6zM12 9v3M6.5 15v-3h11v3',
  alarm: 'M12 6.5a7 7 0 100 14 7 7 0 000-14zM12 10v3.7l2.4 1.5M3.6 7.2L7 4.2M20.4 7.2L17 4.2',
  center: 'M4 9V5.5A1.5 1.5 0 015.5 4H9M15 4h3.5A1.5 1.5 0 0120 5.5V9M20 15v3.5a1.5 1.5 0 01-1.5 1.5H15M9 20H5.5A1.5 1.5 0 014 18.5V15M12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  star: 'M12 4l2.5 5.1 5.6.8-4.05 3.95.95 5.55-5-2.6-5 2.6.95-5.55L3.9 9.9l5.6-.8z',
  layers: 'M4.5 6.5a2 2 0 012-2h6a2 2 0 012 2v6a2 2 0 01-2 2h-6a2 2 0 01-2-2zM17.5 9.5a2 2 0 012 2v6a2 2 0 01-2 2h-6a2 2 0 01-2-2',
  folder: 'M4 6.5h5.5l2 2.5H20v9.5H4z', share: 'M12 15V4.5M8 8l4-3.5L16 8M6 12v7.5h12V12', swap: 'M4 8.5h14M14.5 5L18 8.5 14.5 12M20 15.5H6M9.5 12L6 15.5 9.5 19',
  bookmark: 'M7 4.5h10v15l-5-4-5 4z',
  tasks: 'M4 7.5l1.8 1.8L9 5.8M4 16.5l1.8 1.8L9 14.8M13 7.5h7M13 16.5h7',
};
const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}
export const icon = (name, size = 16) => svg('svg', { viewBox: '0 0 24 24', width: size, height: size, class: `icon icon-${name}`, 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));

/** Build an element. Text always goes in as text, never as markup. */
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x);
    else if (k === 'class') e.className = v;
    else if (['value', 'checked', 'disabled', 'draggable'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

export const roundButton = (name, label, onclick, extra = '') => h('button', { class: `round ${extra}`, 'aria-label': label, title: label, onclick }, icon(name));
export const toggle = (on, label, change) => h('button', { class: `toggle${on ? ' on' : ''}`, role: 'switch', 'aria-checked': String(!!on), 'aria-label': label, onclick: () => change(!on) }, h('i'));
export const segmented = (options, current, pick, label) => h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label },
  options.map(([id, text]) => h('button', { role: 'radio', 'aria-checked': String(id === current), class: id === current ? 'on' : '', onclick: () => pick(id) }, text)));

const layer = () => document.getElementById('layer');
const open = [];
export const overlayOpen = () => open.length > 0;
export function closeTop() { open.at(-1)?.close(); }

function trap(e, box) {
  if (e.key !== 'Tab') return;
  const all = [...box.querySelectorAll('button,input,textarea,select')].filter((x) => !x.disabled && x.offsetParent);
  if (!all.length) return;
  const edge = e.shiftKey ? all[0] : all.at(-1);
  if (document.activeElement === edge || !box.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0]).focus(); }
}

/** A centred panel. `build` gets { close, redraw } and returns its contents. */
export function sheet(title, build, { width = 440, onClose, className = '' } = {}) {
  const back = document.activeElement;
  const body = h('div', { class: 'sheet-body' });
  const me = {};
  const box = h('div', { class: `sheet glass ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1', style: { width: `${width}px` } },
    h('header', {}, h('h2', {}, title), roundButton('close', 'Close', () => me.close(), 'small')), body);
  const shade = h('div', { class: 'shade', onpointerdown: (e) => { if (e.target === shade) me.close(); }, onkeydown: (e) => trap(e, box) }, box);
  me.close = () => {
    const i = open.indexOf(me);
    if (i < 0) return;
    open.splice(i, 1);
    onClose?.();
    shade.remove();
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  me.redraw = () => {
    const top = [...body.querySelectorAll('[data-scroll]')].map((x) => x.scrollTop);
    const at = body.scrollTop;
    body.replaceChildren(...[build(me)].flat(3).filter(Boolean));
    body.scrollTop = at;
    [...body.querySelectorAll('[data-scroll]')].forEach((x, i) => { x.scrollTop = top[i] || 0; });
  };
  open.push(me);
  me.redraw();
  layer().append(shade);
  (body.querySelector('[autofocus]') || box).focus({ preventScroll: true });
  return me;
}

/** A list over the whole window, with the screen blurred behind it. */
export function overlay(title, build, { onClose, className = '' } = {}) {
  const back = document.activeElement;
  const me = {};
  const box = h('div', { class: `overlay ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1', onclick: (e) => { if (e.target === box || e.target.matches('[data-scroll]')) me.close(); }, onkeydown: (e) => trap(e, box) });
  me.close = () => {
    const i = open.indexOf(me);
    if (i < 0) return;
    open.splice(i, 1);
    onClose?.();
    box.remove();
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  me.redraw = () => {
    const at = box.querySelector('[data-scroll]')?.scrollTop || 0;
    box.replaceChildren(...build(me).flat(3).filter(Boolean));
    const list = box.querySelector('[data-scroll]');
    if (list) list.scrollTop = at;
    box.classList.toggle('there', box.isConnected); // what comes in with a movement does so only when the overlay opens
  };
  open.push(me);
  me.redraw();
  layer().append(box);
  box.focus({ preventScroll: true });
  return me;
}

let spent = false; // the last press closed a panel
window.addEventListener('pointerdown', () => { spent = false; }, true);
/** Whether the click that is going on has already closed a panel, and should do nothing else to the picture behind it. */
export const clickSpent = () => spent;

/** A panel that slides in over one side and is as tall as its contents. The
    rest of the window stays in use, and a press anywhere in it closes the panel. */
export function slideIn(title, build, { side = 'right', onClose, me = {} } = {}) {
  const back = document.activeElement;
  const body = h('div', { class: 'panel-body', 'data-scroll': '' });
  const box = h('div', { class: `panel ${side}`, role: 'dialog', 'aria-label': title, tabindex: '-1' }, roundButton('close', 'Close', () => me.close(), 'small'), body);
  const outside = (e) => { if (open.at(-1) === me && !box.contains(e.target) && !e.target.closest('#toasts')) { me.close(); spent = true; } };
  me.box = box;
  me.close = () => {
    const i = open.indexOf(me);
    if (i < 0) return;
    open.splice(i, 1);
    window.removeEventListener('pointerdown', outside, true);
    onClose?.();
    box.inert = true;
    box.classList.add('leaving');
    setTimeout(() => box.remove(), 220);
    if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
  };
  me.redraw = () => { const at = body.scrollTop; body.replaceChildren(...build(me).flat(3).filter(Boolean)); body.scrollTop = at; };
  open.push(me);
  me.redraw();
  window.addEventListener('pointerdown', outside, true);
  layer().append(box);
  box.focus({ preventScroll: true });
  return me;
}

/** A small menu next to the control that opened it. */
export function menu(anchor, items, { selected = () => false, multi = false, pick, className = '', role = multi ? 'menuitemcheckbox' : 'menuitemradio' }) {
  const me = {};
  const list = h('div', { class: `menu glass ${className}`, role: 'menu' });
  const draw = () => list.replaceChildren(...items().map((it) => h('button', {
    role, 'aria-checked': role === 'menuitem' ? null : String(selected(it.id)), class: selected(it.id) ? 'on' : '',
    onclick: () => { pick(it.id); if (multi) draw(); else me.close(); },
  }, h('span', { class: 'tick' }, selected(it.id) ? icon('check', 13) : ''), it.color && h('i', { class: 'swatch', style: { background: it.color } }), it.label)));
  const shade = h('div', { class: 'shade clear', onpointerdown: (e) => { if (e.target === shade) me.close(); } }, list);
  me.close = () => { const i = open.indexOf(me); if (i < 0) return; open.splice(i, 1); shade.remove(); if (anchor.isConnected) anchor.focus({ preventScroll: true }); };
  list.addEventListener('keydown', (e) => {
    const all = [...list.children];
    const i = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); }
  });
  open.push(me);
  draw();
  layer().append(shade);
  const a = anchor.getBoundingClientRect();
  const b = list.getBoundingClientRect();
  list.style.left = `${Math.max(10, Math.min(a.right - b.width, innerWidth - b.width - 10))}px`;
  list.style.top = `${a.bottom + 6 + b.height > innerHeight - (app.s?.desk?.bottom || 0) - 10 ? Math.max(10, a.top - b.height - 6) : a.bottom + 6}px`;
  const on = list.querySelector('.on') || list.firstElementChild;
  on?.focus({ preventScroll: true });
  on?.scrollIntoView({ block: 'center' });
}

/** What can be done with something: a menu of `[icon, label, run]`, which runs one of them once it has closed. */
export function actions(anchor, list) {
  const all = list.filter(Boolean);
  menu(anchor, () => all.map(([name, label], id) => ({ id, label: [icon(name, 15), label] })), { role: 'menuitem', className: 'actions', pick: (id) => queueMicrotask(all[id][2]) });
}

export function confirmSheet(title, text, action, run, { danger = true, cancel = 'Cancel' } = {}) {
  sheet(title, (me) => [h('p', { class: 'prose' }, text), h('footer', {},
    h('button', { class: 'btn', onclick: () => me.close() }, cancel),
    h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, autofocus: true, onclick: () => { me.close(); run(); } }, action))], { width: 380 });
}

/** A short message. With `undo`, it stays longer and has a button that calls it. */
export function toast(text, kind = '', undo = null, label = 'Undo', stay = 10000) {
  const all = document.getElementById('toasts');
  const t = h('div', { class: `toast glass ${kind}` }, text, undo && h('button', { onclick: () => { t.remove(); undo(); } }, label));
  all.append(t);
  while (all.children.length > 4) all.firstChild.remove();
  const ms = undo ? stay : kind === 'error' ? 6500 : kind === 'long' ? 8000 : 3800;
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 500);
}

/** Send a command to the app and show any error in place. */
export async function cmd(name, arg) {
  const r = await window.ripen.cmd(name, arg);
  if (r.error) { toast(r.error, 'error'); throw Object.assign(new Error(r.error), { shown: true }); }
  return r.value;
}
window.addEventListener('unhandledrejection', (e) => { if (e.reason?.shown) e.preventDefault(); });
