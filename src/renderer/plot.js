// A line plot in the manner of matplotlib: a thin frame with tick marks on the
// outside, a quiet grid, a marker at every value and a legend in a box. It knows
// nothing about ratings, so any row of numbers over a period can be drawn with it:
//
//   plot({
//     series: [{ id, name, color, values }],    one value or null for each bucket
//     buckets,                                  from period() in stats.js
//     range: [0.5, 10.5], ticks: [2, 4, 6],     the vertical axis, with its name in `axis`
//     format: (v) => '7.5',                     how a value is written
//     average: { id, name, value },             a dashed line, or null for none
//     main: { id, name, values },               a thick line over the others, or null for none
//     only: 'reading', pick: (id) => {},        the line that stands out, and a click in the legend
//     hidden: new Set(['design']),              lines that are not drawn, and see-through in the legend. With this, a
//                                               click in the legend is a switch. It changes nothing but the drawing
//     head: (i) => 'Mon, Dec 28', note: (i) =>  the first and last line of what a bucket says when pointed at
//     open: (i) => {}, none: 'not rated',       a click on a bucket, and what an empty one is called
//   })
//
// Colors, lettering and line styles come from the theme, through the --plot
// variables in style.css. It is drawn once for each size it gets, and never moves.
import { h, svg } from './ui.js';

const f = (n) => n.toFixed(1);
const poly = (points) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
const ring = (n, r, turn = -90) => Array.from({ length: n }, (_, i) => { const a = ((turn + (i * 360) / n) * Math.PI) / 180; return [r * Math.cos(a), r * Math.sin(a)]; });
const cross = (r, w, turn) => { const c = Math.cos((turn * Math.PI) / 180); const s = Math.sin((turn * Math.PI) / 180); return [[w, r], [w, w], [r, w], [r, -w], [w, -w], [w, -r], [-w, -r], [-w, -w], [-r, -w], [-r, w], [-w, w], [-w, r]].map(([x, y]) => [x * c - y * s, x * s + y * c]); };
/** matplotlib's o s D ^ P v X p, all about as large to the eye. */
const SHAPES = [(r) => `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`, (r) => poly(ring(4, r * 1.25, 45)), (r) => poly(ring(4, r * 1.28)), (r) => poly(ring(3, r * 1.36)), (r) => poly(cross(r * 1.2, r * 0.42, 0)), (r) => poly(ring(3, r * 1.36, 90)), (r) => poly(cross(r * 1.22, r * 0.42, 45)), (r) => poly(ring(5, r * 1.14))];
const shape = (n, r) => SHAPES[((n % SHAPES.length) + SHAPES.length) % SHAPES.length](r);
const tone = (tag, { color }, attrs, ...kids) => { const e = svg(tag, { ...attrs, class: `tone ${attrs.class || ''}` }, ...kids); e.style.setProperty('--c', color); return e; };

/** The marker of a series, on its own or on a piece of its line. `shape` is a number that belongs to the series. */
export const mark = (s, onLine = false) => tone('svg', s, { class: 'mark', viewBox: onLine ? '-13 -7 26 14' : '-6 -7 12 14', width: onLine ? 26 : 12, height: 14, 'aria-hidden': 'true' },
  ...(onLine ? [svg('path', { class: 'line', d: 'M-13 0H13' })] : []), svg('path', { class: 'dot-of', d: shape(s.shape, onLine ? 4 : 4.4) }));

/** A line of a few pixels for a row in a list, on the same scale as the plot. */
export function spark(s, [low, high], { width = 150, height = 28 } = {}) {
  const at = s.values.map((v, i) => v !== null && [((i + 0.5) / s.values.length) * width, height - 3 - ((v - low) / (high - low)) * (height - 6)]).filter(Boolean);
  const end = at.at(-1);
  return tone('svg', s, { class: 'spark', viewBox: `0 0 ${width} ${height}`, width, height, 'aria-hidden': 'true' },
    svg('path', { class: 'line', d: at.length > 1 ? `M${at.map((p) => p.map(f).join(' ')).join('L')}` : '' }), ...(end ? [svg('circle', { class: 'dot-of', cx: f(end[0]), cy: f(end[1]), r: 2.6 })] : []));
}

let tip;
export const hidePlotTip = () => { tip?.remove(); tip = null; };

export function plot({ series, buckets, range: [low, high], ticks, format = String, axis = '', average = null, main = null, only, pick, hidden, head = (i) => buckets[i].title, note = () => '', open, none = 'nothing' }) {
  const n = buckets.length; const now = Date.now();
  const all = series.map((s, i) => ({ shape: i, ...s }));
  const dense = n > 14; const r = dense ? 3 : 4.2;
  const drawn = all.filter((s) => !hidden?.has(s.id));
  const at = (i) => drawn.filter((s) => s.values[i] !== null);
  const over = main && !hidden?.has(main.id); const dashed = average && !hidden?.has(average.id);
  const M = { left: axis ? 41 : 25, right: average === null ? 8 : 27, top: 7, bottom: 25 };
  const paper = svg('svg', { class: 'paper', 'aria-hidden': 'true' });
  let groups = []; let markers = [];
  let y = () => 0;

  /** Bring one series forward, or all of them when there is none given. */
  const light = (id) => { for (const [s, g] of groups) { g.classList.toggle('faint', id !== undefined && s.id !== id); g.classList.toggle('lit', id !== undefined && s.id === id); if (s.id === id) g.parentNode.append(g); }
    paper.querySelector('.main')?.classList.toggle('faint', id !== undefined && id !== main.id); };

  function draw(width, height) {
    const [x0, x1, y0, y1] = [M.left, width - M.right, height - M.bottom, M.top].map((v) => Math.round(v) + 0.5);
    const step = (x1 - x0) / n; const x = (i) => x0 + (i + 0.5) * step;
    y = (v) => y0 - ((v - low) / (high - low)) * (y0 - y1);
    // Equal values stand side by side, or the last series would hide the others.
    const apart = Math.min(dense ? 3.2 : 7, step * 0.25);
    const spot = (s, i) => { const same = at(i).filter((o) => Math.abs(o.values[i] - s.values[i]) < (high - low) * 0.015); return [x(i) + (same.indexOf(s) - (same.length - 1) / 2) * apart, y(s.values[i])]; };
    const text = (tx, ty, words, cls) => svg('text', { x: f(tx), y: f(ty), class: cls }, words);
    const lines = (list) => list.map((d) => svg('path', { d }));
    const named = buckets.map((b, i) => [b, i]).filter(([b]) => b.label);

    groups = drawn.map((s) => {
      const p = s.values.map((v, i) => v !== null && [...spot(s, i), i]).filter(Boolean);
      // The line goes on over buckets without a value, but lighter.
      const [whole, gaps] = [[], []];
      for (let k = 1; k < p.length; k++) (p[k][2] - p[k - 1][2] > 1 ? gaps : whole).push(`M${f(p[k - 1][0])} ${f(p[k - 1][1])}L${f(p[k][0])} ${f(p[k][1])}`);
      const area = p.length > 1 ? `M${f(p[0][0])} ${y0}L${p.map((q) => `${f(q[0])} ${f(q[1])}`).join('L')}L${f(p.at(-1)[0])} ${y0}Z` : '';
      return [s, tone('g', s, { class: 'series' }, svg('path', { class: 'under', d: area }), svg('path', { class: 'line gap', d: gaps.join('') }), svg('path', { class: 'line', d: whole.join('') }),
        ...p.map(([px, py, i]) => { const m = svg('path', { class: 'dot-of', d: shape(s.shape, r), transform: `translate(${f(px)} ${f(py)})` }); m.dataset.i = i; return m; }))];
    });
    const thick = [[], [], []]; // its line, the lighter parts over buckets without a value, and a dot at every value
    let last = -1;
    if (over) main.values.forEach((v, i) => {
      if (v === null) return;
      if (last >= 0) thick[i - last > 1 ? 1 : 0].push(`M${f(x(last))} ${f(y(main.values[last]))}L${f(x(i))} ${f(y(v))}`);
      thick[2].push(`M${f(x(i))} ${f(y(v))}h0`); last = i;
    });
    const [whole, gaps, dots] = thick.map((d) => d.join(''));
    markers = buckets.map((_, i) => groups.flatMap(([, g]) => [...g.querySelectorAll(`[data-i="${i}"]`)]));
    paper.setAttribute('viewBox', `0 0 ${width} ${height}`);
    paper.replaceChildren(
      svg('rect', { class: 'face', x: x0, y: y1, width: x1 - x0, height: y0 - y1 }),
      svg('g', { class: 'grid' }, ...lines([...ticks.map((v) => `M${x0} ${f(y(v))}H${x1}`), ...named.map(([, i]) => `M${f(x(i))} ${y0}V${y1}`)])),
      ...(dashed ? [svg('path', { class: 'average', d: `M${x0} ${f(y(average.value))}H${x1}` })] : []),
      svg('g', {}, ...groups.map(([, g]) => g)),
      ...(over ? [svg('g', { class: 'main' }, svg('path', { class: 'edge', d: whole }), svg('path', { class: 'edge dots', d: dots }), svg('path', { class: 'gap', d: gaps }), svg('path', { d: whole }), svg('path', { class: 'dots', d: dots }))] : []),
      svg('path', { class: 'spines', d: `M${x0} ${y1}H${x1}V${y0}` }), svg('path', { class: 'axes', d: `M${x0} ${y1}V${y0}H${x1}` }),
      svg('g', { class: 'ticks' }, ...lines([...ticks.map((v) => `M${x0} ${f(y(v))}h-4.5`), ...buckets.map((b, i) => `M${f(x(i))} ${y0}v${b.label ? 4.5 : 2.5}`)])),
      svg('g', { class: 'words' }, ...ticks.map((v) => text(x0 - 8, y(v) + 3.6, format(v), 'v')), ...named.map(([b, i]) => text(x(i), y0 + 17, b.label, now >= b.start && now < b.end ? 'h now' : 'h')),
        ...(axis ? [svg('text', { class: 'axis-name', transform: `translate(11 ${f((y0 + y1) / 2)}) rotate(-90)` }, axis)] : []),
        ...(dashed ? [text(x1 + 5, y(average.value) + 3.8, format(average.value), 'mean')] : [])));
    light(only);
  }

  function show(i, el) {
    hidePlotTip();
    if (all.every((s) => s.values[i] === null)) return;
    for (const m of markers[i] || []) m.classList.add('near');
    tip = h('div', { class: 'tip glass' }, h('b', {}, head(i)), at(i).sort((a, b) => b.values[i] - a.values[i]).map((s) => h('div', {}, mark(s), s.name, h('em', {}, format(s.values[i])))), note(i) && h('p', {}, note(i)));
    document.body.append(tip);
    const b = el.getBoundingClientRect(); const t = tip.getBoundingClientRect();
    const top = paper.getBoundingClientRect().top + Math.min(...[...at(i), ...(over ? [main] : [])].map((s) => y(s.values[i])), y(low));
    tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, b.left + b.width / 2 - t.width / 2))}px`;
    tip.style.top = `${Math.max(8, top - t.height - 12)}px`;
  }
  const hide = (i) => { hidePlotTip(); for (const m of markers[i] || []) m.classList.remove('near'); };
  const box = h('div', { class: `plot${dense ? ' dense' : ''}` }, paper, h('div', { class: 'bars', style: { left: `${M.left}px`, right: `${M.right}px`, top: `${M.top}px`, bottom: `${M.bottom}px` } }, buckets.map((b, i) => {
    const says = all.filter((s) => s.values[i] !== null).map((s) => `${s.name} ${format(s.values[i])}`).join(', ') || none;
    const el = h('button', { 'aria-label': `${b.title}: ${says}`, disabled: b.start > now, onmouseenter: () => show(i, el), onfocus: () => show(i, el), onmouseleave: () => hide(i), onblur: () => hide(i), onclick: () => open?.(i) });
    return el;
  })));
  new ResizeObserver(([{ contentRect: { width, height } }]) => { if (width && height) draw(width, height); }).observe(box);
  const entry = ({ id, name }, sample) => {
    const off = hidden?.has(id);
    return h('button', { class: off ? 'off' : only === id ? 'on' : '', 'aria-pressed': String(hidden ? !off : only === id), title: hidden && `${off ? 'Show' : 'Hide'} ${name}`, onclick: () => pick?.(id), onmouseenter: () => { if (!off) light(id); }, onmouseleave: () => light(only) }, sample, name);
  };
  const sample = (cls, ...kids) => svg('svg', { class: cls, viewBox: '0 0 26 14', width: 26, height: 14, 'aria-hidden': 'true' }, ...kids);
  const legend = all.length > 0 && h('div', { class: 'legend', role: 'group', 'aria-label': 'Lines' }, all.map((s) => entry(s, mark(s, true))),
    main && entry(main, sample('main', svg('path', { d: 'M2 7H24' }), svg('path', { class: 'dots', d: 'M13 7h0' }))),
    average && entry(average, sample(null, svg('path', { class: 'average', d: 'M0 7H26' }))));
  return [box, legend && h('div', { class: 'legend-place' }, legend)];
}
