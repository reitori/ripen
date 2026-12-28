// Small helpers for the screen.
const PATHS = {
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'M5 13l4.5 4.5L19 7', close: 'M6 6l12 12M18 6L6 18', down: 'M5 9l7 7 7-7', trash: 'M5 7.5h14M10 7.5V5h4v2.5M7 7.5l.9 12h8.2l.9-12',
  pause: 'M9 6v12M15 6v12', play: 'M8 5.5v13l11-6.5z', stop: 'M7 7h10v10H7z', flag: 'M6 20V5M6 5h11l-2.5 4L17 13H6',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', share: 'M12 15V4.5M8 8l4-3.5L16 8M7 11H5.5v8.5h13V11H17', add: 'M5 6.5A1.5 1.5 0 016.5 5h11A1.5 1.5 0 0119 6.5v11a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 17.5zM12 9v6M9 12h6',
};
const SVG = 'http://www.w3.org/2000/svg';
export function icon(name, size = 20) {
  const e = document.createElementNS(SVG, 'svg'); const p = document.createElementNS(SVG, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, class: `icon icon-${name}`, 'aria-hidden': 'true' })) e.setAttribute(k, v);
  p.setAttribute('d', PATHS[name]); e.append(p); return e;
}
/** Build an element. Text always goes in as text, never as markup. */
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) e.style.setProperty(p, x);
    else if (k === 'class') e.className = v;
    else if (['value', 'checked', 'disabled'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

/** Fills a list row by row. A row stays as it is while its key does, so that a tap or the keyboard isn't lost in an update. */
export function filler(ul) {
  const rows = new Map();
  return (items, keyOf, make) => {
    const ids = new Set(items.map((x) => x.id));
    for (const id of rows.keys()) if (!ids.has(id)) rows.delete(id);
    const lines = items.map((x) => {
      const key = keyOf(x); if (rows.get(x.id)?.key !== key) rows.set(x.id, { key, li: make(x) });
      return rows.get(x.id).li;
    });
    for (const li of [...ul.children]) if (!lines.includes(li)) li.remove();
    lines.forEach((li, i) => { if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null); });
  };
}

let shown = null;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A sheet from the lower edge. `fill(close)` gives what is in it. Returns a function that fills it again. */
export function sheet(title, fill) {
  shown?.();
  const box = h('dialog', { class: 'sheet', 'aria-label': title, tabindex: '-1' });
  const slide = (...transform) => still() || box.firstChild.animate({ transform }, { duration: 240, easing: 'cubic-bezier(.22, .8, .25, 1)', fill: 'forwards' });
  const close = () => {
    if (shown === close) shown = null;
    box.classList.remove('up'); slide('none', 'translateY(100%)');
    const gone = () => { box.close(); box.remove(); visualViewport?.removeEventListener('resize', keys); };
    if (still()) gone(); else setTimeout(gone, 240);
  };
  const draw = () => box.replaceChildren(h('div', { class: 'inside' }, h('header', {}, h('h2', {}, title), h('button', { class: 'round', 'aria-label': 'Close', onclick: close }, icon('close', 18))), fill(close)));
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  box.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  // The keyboard covers the lower edge, so the sheet moves up with it.
  const keys = () => box.style.setProperty('--keys', `${Math.max(0, Math.round(innerHeight - visualViewport.height - visualViewport.offsetTop))}px`);
  visualViewport?.addEventListener('resize', keys);
  // `showModal` focuses the first button it finds and scrolls to it. The sheet is still below the screen then, so an
  // iPhone showed it too high up and let it sink. So it opens empty, and the focus is set without scrolling, before it slides.
  document.body.append(box); box.showModal(); shown = close; draw();
  (box.querySelector('[autofocus]') || box).focus({ preventScroll: true });
  slide('translateY(100%)', 'none'); requestAnimationFrame(() => { if (shown === close) box.classList.add('up'); });
  return () => { if (shown === close) draw(); };
}
export const confirm = (title, text, yes, run, no = 'Keep Going') => sheet(title, (close) => [
  h('p', {}, text),
  h('button', { class: 'big danger', onclick: () => { close(); run(); } }, yes),
  h('button', { class: 'big quiet', onclick: close }, no),
]);
export const toggle = (on, label, change) => h('button', { class: `toggle${on ? ' on' : ''}`, role: 'switch', 'aria-checked': String(!!on), 'aria-label': label, onclick: () => change(!on) }, h('i'));

let note;
export function toast(text, undo) {
  note?.remove();
  const mine = h('div', { class: 'toast', role: 'status' }, text, undo && h('button', { onclick: () => { mine.remove(); undo(); } }, 'Undo'));
  note = mine; document.body.append(mine); setTimeout(() => mine.remove(), 5000);
}
