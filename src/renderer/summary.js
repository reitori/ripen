import { cmd, h, icon, menu, roundButton, segmented, sheet } from './ui.js';
import { activeTags, app, archivedTags, tagOf } from './state.js';
import { recordSheet } from './record.js';
import { drawPiece, drawings, listLook, lookOf, nameOf, pieceImg, rareLabel } from './pieces.js';
import { sessionPanel } from './panel.js';
import { recapSheet, recapTitle } from './recap.js';
import { hideReportTip, openReport, ratingReport } from './report.js';
import { deck, lay } from './deck.js';
import { openDay } from './rating.js';
import { Many, backdrop, many, one } from './theme.js';
import { change, dayStart, fmtDate, fmtDur, fmtLong, fmtTime, period, shiftPeriod, summarize, weekNumber } from '../shared/stats.js';

let anchor = Date.now();
let filter = null; // null shows every tag
let detail = null; // null, 'pomodoros' or 'trend'
let tab = 'focus'; // or 'ratings'
let cameFrom = false; // a day in the logbook was opened from a chart, so keep its period for the way back
let allTags = false;
let places = {}; // how far each page is scrolled, to come back to

export function openSummary() { places = {}; if (!cameFrom) { anchor = Date.now(); openReport(); } cameFrom = false; detail = null; }
/** Open the summary at the habits, in the week, month or year that `t` is in. */
export function showHabits(go, t) {
  tab = 'ratings'; anchor = t; cameFrom = true;
  go('summary');
  const area = document.querySelector('#summary .on .scroll');
  area.scrollTop += area.querySelector('.habits').getBoundingClientRect().top - area.getBoundingClientRect().top - 12;
}
export const inDetail = () => !!detail;
/** Go back from a detail page. Returns false when there was none. */
export function closeDetail() { if (!detail) return false; detail = null; return true; }

/** Hours alone when there are many, hours and minutes when there are few. */
function time(sec) {
  const m = Math.round(sec / 60);
  if (m >= 6000) return [String(Math.round(m / 60)), h('small', {}, 'h')];
  const hh = Math.floor(m / 60);
  const out = [];
  if (hh) out.push(String(hh), h('small', {}, 'h'));
  if (m % 60 || !hh) out.push(String(m % 60), h('small', {}, 'm'));
  return out;
}
const delta = (v, suffix = '') => h('div', { class: `delta${v > 0 ? ' up' : ''}` }, v === null ? '' : v === 0 ? 'No change' : `${v > 0 ? '▲' : '▼'} ${Math.abs(v)}${suffix}`);
const stat = (label, value, d) => h('div', {}, h('div', { class: 'label' }, label), h('strong', {}, value), d);

/** Few pieces are drawn large, many are drawn small. */
const grids = new Map(); // the last grid of each kind, reused while nothing changed
function pieceGrid(sessions, width, { full = false, name = full } = {}) {
  const n = sessions.length;
  const size = (n <= 35 ? 38 : n <= 100 ? 27 : n <= 220 ? 19.5 : 15) * (full ? 1.45 : 1);
  const per = Math.max(1, Math.floor(width / size));
  const order = [...sessions.filter((s) => s.status === 'done'), ...sessions.filter((s) => s.status !== 'done')];
  const total = order.length;
  const done = sessions.filter((s) => s.status === 'done').length;
  const rows = Math.ceil(total / per);
  const limit = Math.round(360 / (width / per));
  const show = full ? rows : Math.min(rows, limit);
  const cell = width / per;
  const dpr = devicePixelRatio || 1;
  const stamp = `${drawings}|${width}|${dpr}|${order.map((s) => `${s.id}${s.status}${s.focusSec}/${s.plannedSec}${s.rare || ''}`).join()}`;
  if (grids.get(name)?.stamp === stamp) return grids.get(name).cv;
  const cv = h('canvas', { class: 'piece-grid', role: 'img', 'aria-label': `${done} completed, ${total - done} given up` });
  // Canvases have a size limit, so very long histories stop at 400 rows.
  const drawn = Math.min(show, 400);
  cv.width = width * dpr; cv.height = drawn * cell * 1.04 * dpr;
  cv.style.height = `${drawn * cell * 1.04}px`;
  const c = cv.getContext('2d');
  grids.set(name, { stamp, cv });
  // Detailed artwork takes a while for a whole year, so it is drawn a few
  // milliseconds at a time and the window never freezes.
  const list = order.slice(0, drawn * per);
  let i = 0;
  const some = () => {
    if (grids.get(name)?.cv !== cv) return;
    for (const until = performance.now() + 12; i < list.length && performance.now() < until; i++) {
      c.setTransform(1, 0, 0, 1, ((i % per) + 0.5) * cell * dpr, (Math.floor(i / per) + 0.53) * cell * 1.04 * dpr);
      drawPiece(c, list[i].status, listLook(list[i]), cell * 0.43 * dpr);
    }
    if (i < list.length) requestAnimationFrame(some);
  };
  some();
  const at = (e) => {
    const b = cv.getBoundingClientRect();
    const col = Math.floor((e.clientX - b.left) / cell);
    return col >= 0 && col < per ? list[Math.floor((e.clientY - b.top) / (cell * 1.04)) * per + col] : null;
  };
  cv.addEventListener('pointermove', (e) => {
    const s = at(e);
    const look = s && lookOf(s);
    cv.title = s ? `${(nameOf(look) || [fmtDate(s.start)])[0]}, ${fmtDur(s.focusSec, ' ')}${look.rare ? `\n${rareLabel(look)}` : ''}\nDouble-click for more` : '';
  });
  cv.addEventListener('dblclick', (e) => { const s = at(e); if (s) sessionPanel(s.id, e.clientX); });
  return cv;
}

/** What was collected today, large and by name. On a very long day they get as small as in the other grids. */
// OPEN QUESTION: this stands at the top of the Focus tab, above Your Sessions, whatever period is picked. Is that the right place?
function collected(sessions, width) {
  const now = Date.now();
  const list = sessions.filter((s) => s.status === 'done' && s.start >= dayStart(now) && s.start <= now).sort((a, b) => a.start - b.start);
  const find = (s) => {
    const look = lookOf(s); const name = nameOf(look); const tag = tagOf(s.tagId);
    return h('button', { class: 'find', title: `${[name?.[1], fmtTime(s.start, app.s.settings.hour24), fmtDur(s.focusSec, ' ')].filter(Boolean).join(', ')}${look.rare ? `\n${rareLabel(look)}` : ''}\nDouble-click for more`, ondblclick: (e) => sessionPanel(s.id, e.clientX), onkeydown: (e) => { if (e.key === 'Enter') sessionPanel(s.id); } },
      pieceImg('done', 60, look), name && h('b', {}, name[0]), h('small', {}, h('i', { class: 'dot', style: { background: tag.color } }), h('span', {}, tag.name)));
  };
  return h('section', {}, h('h3', { class: 'with' }, 'Collected Today', list.length > 0 && h('small', {}, `${list.length} ${list.length === 1 ? one() : many()}`)),
    h('div', { class: 'card' }, !list.length ? h('p', { class: 'empty' }, `Today’s first ${one()} will show up here.`) : list.length > 12 ? pieceGrid(list, width, { name: 'today' }) : h('div', { class: 'finds' }, list.map(find))));
}

function niceStep(max) {
  const h1 = max / 3600;
  for (const s of [0.25, 0.5, 1, 2, 3, 4, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]) if (h1 / s <= 3.2) return s * 3600;
  return Math.ceil(h1 / 3000) * 1000 * 3600;
}
let tip;
const hideTip = () => { tip?.remove(); tip = null; };
function showTip(at, b) {
  hideTip();
  tip = h('div', { class: 'tip glass' }, h('b', {}, `${b.title}: ${fmtDur(b.sec, ' ')}`),
    [...b.parts].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([id, sec]) => h('div', {}, h('i', { class: 'swatch', style: { background: tagOf(id).color } }), tagOf(id).name, h('em', {}, fmtDur(sec, ' ')))));
  document.body.append(tip);
  const r = at.getBoundingClientRect(); const t = tip.getBoundingClientRect();
  const stack = at.firstElementChild.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
  tip.style.top = `${Math.max(8, stack.top - t.height - 7)}px`;
}
function chart(sum, p) {
  const step = niceStep(Math.max(...sum.buckets.map((b) => b.sec), 900));
  const max = Math.max(step * 1.02, ...sum.buckets.map((b) => b.sec)) * 1.02;
  const y = (v) => `${(v / max) * 100}%`;
  const now = Date.now();
  const order = sum.tags.map((t) => t.tagId);
  const ticks = [];
  const averageLine = p.kind !== 'D'; // a daily average means nothing on an hourly chart
  for (let v = step; v <= max; v += step) {
    // The average is labelled above its line and the others below theirs.
    const gap = (v - sum.avg) / max;
    const close = averageLine && sum.avg && gap > -0.03 && gap < 0.19;
    ticks.push(h('div', { class: 'tickline', style: { bottom: y(v) } }, !close && h('span', {}, v % 3600 ? `${v / 60}m` : `${v / 3600}h`)));
  }
  if (averageLine && sum.avg) ticks.push(h('div', { class: 'tickline avg', style: { bottom: y(sum.avg) } }, h('span', {}, fmtDur(sum.avg, ' '))));
  return h('div', { class: 'chart' }, h('div', { class: 'bar-area' }, ticks,
    h('div', { class: 'bars' }, sum.buckets.map((b) => {
      const el = h('button', { 'aria-label': `${b.title}: ${fmtDur(b.sec, ' ')}`, onmouseenter: () => { if (b.sec) showTip(el, b); }, onfocus: () => { if (b.sec) showTip(el, b); }, onmouseleave: hideTip, onblur: hideTip },
        b.sec ? h('div', { class: 'stack', style: { height: y(b.sec) } }, order.filter((id) => b.parts.has(id)).map((id) => h('i', { style: { height: `${(b.parts.get(id) / b.sec) * 100}%`, background: tagOf(id).color } }))) : h('div', { class: 'stack none' }));
      return el;
    }))), h('div', { class: 'axis' }, sum.buckets.map((b) => h('span', { class: now >= b.start && now < b.end ? 'now-label' : '' }, b.label))));
}

const noteRow = (s) => h('button', { class: 'note', title: 'Edit', onclick: () => recordSheet(s) }, h('p', {}, s.note), h('small', {}, `${fmtDate(s.start)} · ${fmtTime(s.start, app.s.settings.hour24)} · ${fmtLong(s.focusSec)}`));
function noteGroups(list, perTag = Infinity, groups = Infinity) {
  const by = new Map();
  for (const s of list) { if (!by.has(s.tagId)) by.set(s.tagId, []); by.get(s.tagId).push(s); }
  return [...by].slice(0, groups).map(([id, items]) => h('div', { class: 'card' }, h('span', { class: 'chip', style: { background: tagOf(id).color } }, tagOf(id).name), items.slice(0, perTag).map(noteRow)));
}
function allNotes(list) {
  let q = '';
  sheet('Notes', (me) => {
    const box = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', value: q, oninput: () => { q = box.value; me.redraw(); const b = document.querySelector('.sheet input[type=search]'); b.focus(); b.setSelectionRange(q.length, q.length); } });
    const hit = list.filter((s) => `${s.note} ${tagOf(s.tagId).name}`.toLowerCase().includes(q.toLowerCase()));
    return [box, h('div', { style: { 'margin-top': '12px' } }, hit.length ? noteGroups(hit.slice(0, 300)) : h('p', { class: 'empty center' }, 'No notes match.'), hit.length > 300 && h('p', { class: 'empty center' }, 'Showing the newest 300. Search to find older ones.'))];
  }, { width: 520 });
}

/** Small bars for one tag, for the rows on the trend page. */
const miniBars = (sum, id) => {
  const max = Math.max(...sum.buckets.map((b) => b.parts.get(id) || 0), 1);
  return h('span', { class: 'mini-bars' }, sum.buckets.map((b) => { const v = b.parts.get(id) || 0; return h('i', { style: v ? { height: `${Math.max(12, (v / max) * 100)}%`, background: tagOf(id).color } : {} }); }));
};
function miniPieces(sum, id) {
  const mine = sum.sessions.filter((s) => s.tagId === id).sort((a, b) => (a.status === 'done' ? 0 : 1) - (b.status === 'done' ? 0 : 1));
  return h('span', { class: 'mini-pieces' }, mine.slice(0, mine.length > 12 ? 10 : 12).map((s) => pieceImg(s.status, 14, listLook(s))), mine.length > 12 && h('em', {}, `+${mine.length - 10}`));
}

let pages; let leave = () => {};
const bars = {}; // the header that goes with each tab
const turn = (id) => { tab = id; drawSummary(leave); };
/** The two halves beside each other, for swipes in app.js. */
export const summaryTabs = {
  beside: () => (tab === 'focus' ? { right: 'ratings' } : { left: 'focus' }),
  follow: (id, px) => pages.follow(id, px), drop: () => pages?.drop(), turn,
};
export function drawSummary(go) {
  const root = document.getElementById('summary');
  leave = go;
  pages ||= deck({ label: 'Below the timer', list: [['focus', 'chart', 'Focus'], ['ratings', 'star', 'Ratings']], turn, fill });
  if (!pages.box.isConnected) root.append(pages.box);
  pages.show(tab);
  lay(root, [backdrop('summary'), bars[tab], ...(detail ? [] : [pages.tabs])], pages.box);
}
function fill(id, pane) {
  hideTip(); hideReportTip();
  const root = document.getElementById('summary');
  const go = leave;
  const st = app.s.settings;
  const view = ['D', 'W', 'M', 'Y', 'All'].includes(st.summaryView) ? st.summaryView : 'W';
  const rated = id === 'ratings';
  const kind = (rated && { D: 'W', All: 'Y' }[view]) || view; // a day's ratings are in the logbook
  const all = app.s.sessions.filter((s) => !filter || filter.has(s.tagId));
  const first = all.length ? Math.min(...all.map((s) => s.start)) : Date.now();
  const opt = { weekStart: st.weekStart, h24: st.hour24, first };
  const p = period(kind, kind === 'All' ? Date.now() : anchor, opt);
  const sum = summarize(all, p);
  const was = kind === 'All' ? null : summarize(all, period(kind, shiftPeriod(kind, anchor, -1), opt));
  const current = Date.now() >= p.start && Date.now() < p.end;
  const name = (what) => (kind === 'All' ? 'All Time' : !current ? p.label : kind === 'D' ? `Today's ${what}` : `This ${p.name}`);
  const label = kind === 'D' && current ? `${p.label}, Today` : kind === 'W' ? `W${weekNumber(p.start, st.weekStart)}, ${p.label}` : p.label;
  const redraw = () => drawSummary(go);
  const step = (n) => { anchor = shiftPeriod(kind, anchor, n); redraw(); };
  const show = (page) => { detail = page; redraw(); };
  const done = all.filter((s) => s.status === 'done');
  const compare = (a, b) => (was && was.sessions.length ? a - b : null);
  const focusStats = () => [stat(name('Focus'), time(sum.total), delta(was && change(sum.total, was.total), '%')), stat(p.avg, time(sum.avg), delta(was && change(sum.avg, was.avg), '%'))];
  const countStats = () => [stat(name('Pomos'), [pieceImg('done', 21), String(sum.done)], delta(compare(sum.done, was?.done))), stat('Abandoned', [pieceImg('abandoned', 21), String(sum.abandoned)], delta(compare(sum.abandoned, was?.abandoned)))];
  const wide = (text, act) => h('button', { class: 'wide', onclick: act }, text);
  const none = () => h('p', { class: 'empty center' }, sum.sessions.length || sum.total ? '' : `${Many()} you grow will show up here.`);

  const tags = sum.tags.filter((t) => t.sec || t.done || t.abandoned);
  const only = filter?.size === 1 ? tagOf([...filter][0]).name : filter ? `${filter.size} Tags` : 'All Tags';
  const pick = h('button', { class: `filter${filter ? ' on' : ''}`, 'aria-label': `Filter by tag: ${only}`, title: 'Filter by tag', onclick: () => menu(root.querySelector('.filter'), () => [{ id: '*', label: 'All Tags' }, ...[...activeTags(), ...archivedTags()].map((t) => ({ id: t.id, label: t.name, color: t.color }))], {
    multi: true, selected: (id) => (id === '*' ? !filter : !!filter?.has(id)),
    pick: (id) => { if (id === '*') filter = null; else { filter = new Set(filter || []); if (filter.has(id)) filter.delete(id); else filter.add(id); if (!filter.size) filter = null; } redraw(); },
  }) }, filter && h('span', {}, only), icon('down', 15));
  const title = { pomodoros: 'Your Sessions', trend: 'Focus Over Time' }[detail] || 'Summary';
  const bar = h('div', { class: 'bar' }, detail ? roundButton('left', 'Back to summary', () => show(null)) : roundButton('up', 'Back to timer', () => go('home')), h('h1', {}, title),
    h('div', { class: 'mid' }, kind !== 'All' && h('div', { class: 'stepper' }, h('button', { 'aria-label': 'Earlier', onclick: () => step(-1) }, icon('left', 13)),
      h('button', { class: 'text', title: 'Go to now', onclick: () => { anchor = Date.now(); redraw(); } }, label), h('button', { 'aria-label': 'Later', disabled: p.end > Date.now(), onclick: () => step(1) }, icon('right', 13))),
    segmented((rated ? ['W', 'M', 'Y'] : ['D', 'W', 'M', 'Y', 'All']).map((k) => [k, k]), kind, (v) => cmd('settings', { summaryView: v }), 'Period')), !rated && h('div', { class: 'end' }, pick, detail === 'pomodoros' && roundButton('plus', 'Add focus record', () => recordSheet({ start: Math.floor((Date.now() - 1500e3) / 60000) * 60000 }))));

  let body;
  if (rated) {
    const open = (to, t) => { if (to === 'D') { cameFrom = true; openDay(t, go); } else { anchor = t; cmd('settings', { summaryView: to }); } };
    body = ratingReport(p, period(kind, shiftPeriod(kind, anchor, -1), opt), open, redraw);
  } else if (detail) {
    const width = Math.min(root.clientWidth - 28, 760);
    const pomos = detail === 'pomodoros';
    body = h('div', { class: 'detail' },
      h('div', { class: 'card' }, h('div', { class: `stats${pomos ? ' four' : ''}` }, focusStats(), pomos && countStats()), pomos ? (sum.sessions.length ? pieceGrid(sum.sessions, width - 36, { full: true }) : none()) : chart(sum, p)),
      tags.map((t) => h('button', { class: 'tag-line', title: `Show only ${tagOf(t.tagId).name}`, onclick: () => { filter = filter?.size === 1 ? null : new Set([t.tagId]); redraw(); } },
        h('span', { class: 'grow' }, h('b', {}, h('i', { class: 'dot', style: { background: tagOf(t.tagId).color } }), tagOf(t.tagId).name), h('small', {}, fmtDur(t.sec, ' '))),
        pomos ? miniPieces(sum, t.tagId) : miniBars(sum, t.tagId), h('em', {}, `${Math.round(sum.total ? (t.sec / sum.total) * 100 : 0)}%`), icon(filter?.size === 1 ? 'close' : 'right', 13))),
      !pomos && sum.total > 0 && h('div', { class: 'card table' }, sum.buckets.filter((b) => b.sec).map((b) => h('div', {}, h('span', {}, b.title), h('span', {}, fmtDur(b.sec, ' '))))));
  } else {
    const cols = root.clientWidth > 900 ? 3 : 2;
    const inner = (root.clientWidth - 28 - 22 * (cols - 1)) / cols - 36;
    const barRoom = Math.max(60, inner - 128);
    const notes = sum.sessions.filter((s) => s.note).sort((a, b) => b.start - a.start);
    const row = (text, sub, act) => h('button', { class: 'row', onclick: act }, h('span', { class: 'grow' }, h('b', {}, text), h('small', {}, sub)), icon('right', 14));
    body = h('div', { class: 'sum' },
      h('div', {},
        collected(all, Math.max(120, Math.floor(inner))),
        h('section', {}, h('h3', {}, 'Since You Started'), h('div', { class: 'card stats' }, stat('Sessions', [pieceImg('done', 21), String(done.length)]), stat('Focused For', time(done.reduce((n, s) => n + s.focusSec, 0))))),
        h('section', {}, h('h3', {}, 'Your Sessions'), h('div', { class: 'card' }, h('div', { class: 'stats' }, countStats()), sum.sessions.length ? pieceGrid(sum.sessions, Math.max(120, Math.floor(inner))) : none()),
          sum.sessions.length > 0 && wide('See All', () => show('pomodoros')), kind === 'W' && sum.sessions.length > 0 && wide('Weekly Recap', () => recapSheet(p.start)))),
      h('div', {},
        h('section', {}, h('h3', {}, 'Focus Over Time'), h('div', { class: 'card' }, h('div', { class: 'stats' }, focusStats()), chart(sum, p)), sum.total > 0 && wide('See All', () => show('trend'))),
        h('section', {}, h('h3', {}, 'Where It Went'), h('div', { class: 'card' }, h('div', { class: 'stats' }, focusStats()), tags.length ? (allTags ? tags : tags.slice(0, 5)).map((t) => {
          const share = sum.total ? t.sec / sum.total : 0;
          return h('div', { class: 'dist' }, h('div', { class: 'fill', style: { width: `${Math.max(38, Math.min(barRoom, share * inner))}px`, background: tagOf(t.tagId).color } }, `${Math.round(share * 100)}%`),
            h('div', {}, h('b', {}, tagOf(t.tagId).name), h('span', { class: 'meta' }, `${fmtDur(t.sec, ' ')} · `, pieceImg('done', 12), ` ${t.done} `, t.abandoned ? [pieceImg('abandoned', 12), ` ${t.abandoned}`] : null)));
        }) : h('p', { class: 'empty center' }, 'Nothing here yet.')), tags.length > 5 && wide(allTags ? 'Show Less' : 'See All', () => { allTags = !allTags; redraw(); }))),
      h('div', {},
        h('section', {}, h('h3', {}, 'Notes'), notes.length ? noteGroups(notes, 2, 3) : h('div', { class: 'card' }, h('p', { class: 'empty' }, 'Write a line when a session ends, and it will be kept here.')),
          notes.length > 0 && wide(`See All ${notes.length} Note${notes.length === 1 ? '' : 's'}`, () => allNotes(notes))),
        h('section', {}, h('h3', {}, 'More'), h('div', { class: 'group' },
          row('Weekly Recap', recapTitle(), () => recapSheet(kind === 'W' ? p.start : Date.now())), row('Export as CSV', 'Opens in Numbers or Excel', () => cmd('exportCSV')), row('Back Up Data', 'Save everything to a file', () => cmd('backup'))))));
  }
  bars[id] = bar;
  const key = `${id}|${detail}|${kind}|${p.start}`;
  const area = h('div', { class: 'scroll', onscroll: () => { places[key] = area.scrollTop; } }, body);
  pane.replaceChildren(area);
  area.scrollTop = places[key] || 0;
}
