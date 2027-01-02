// The weekly recap: one picture of everything a week grew, with its hours, to
// save, copy or share. It is drawn in the theme that is on. The heap in it comes
// from the theme's scene, whose class may have its own still(c, sessions, w, h).
import { cmd, h, icon, roundButton, sheet, toast } from './ui.js';
import { app, tagOf } from './state.js';
import { SCENES } from './scenes.js';
import { Many, many, one, theme } from './theme.js';
import { dayName, fmtDur, monthName, period, shiftPeriod, summarize, weekStartOf } from '../shared/stats.js';
import { daysInRow } from '../shared/finds.js';

const W = 800; const H = 1000; const SCALE = 2; // the picture is 1600 by 2000
const HEAP = 520; // the part of it at the bottom where the pieces lie

const paint = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const picture = async (src) => { const im = new Image(); im.src = src; await im.decode(); return im; };

/** One background layer of the theme, placed as CSS would. Knows cover, px, %, vw, vh and auto, and positions by side. */
async function layer(c, l) {
  const im = await picture(l.image).catch(() => null);
  if (!im) return;
  const [iw, ih] = [im.naturalWidth, im.naturalHeight];
  const size = String(l.size || 'cover').split(/\s+/);
  const of = (v, whole) => {
    const unit = { '%': whole / 100, px: 1, vw: W / 100, vh: H / 100 }[/[a-z%]+$/.exec(v)?.[0]];
    return unit ? parseFloat(v) * unit : null;
  };
  let w = of(size[0], W); let hh = of(size[1] || 'auto', H);
  if (w === null && hh === null) { const f = Math.max(W / iw, H / ih); w = iw * f; hh = ih * f; } else { w ??= (hh * iw) / ih; hh ??= (w * ih) / iw; }
  const t = String(l.position || 'center bottom').split(/\s+/);
  const four = t.length === 4 ? t : [t[0], '0px', t[1] || 'center', '0px'];
  const at = (side, off, room) => ({ left: 0, top: 0, center: room / 2 }[side] ?? (/^(right|bottom)$/.test(side) ? room : of(side, room) ?? 0)) + (/^(right|bottom)$/.test(side) ? -1 : 1) * (of(off, room) || 0);
  const x = at(four[0], four[1], W - w); const y = at(four[2], four[3], H - hh);
  c.save();
  c.globalAlpha = l.opacity ?? 1; c.globalCompositeOperation = l.blend || 'source-over'; c.imageSmoothingQuality = 'high';
  if (/^repeat$/.test(l.repeat || '')) for (let py = y; py < H; py += hh) for (let px = x; px < W; px += w) c.drawImage(im, px, py, w, hh);
  else c.drawImage(im, x, y, w, hh);
  c.restore();
}

/** Everything that is said about a week. */
export function weekOf(t) {
  const st = app.s.settings;
  const p = period('W', t, { weekStart: st.weekStart, h24: st.hour24 });
  const all = app.s.sessions;
  const sum = summarize(all, p);
  const best = [...sum.buckets].sort((a, b) => b.sec - a.sec)[0];
  const end = Math.min(p.end - 1, Date.now());
  const row = all.some((s) => s.status === 'done' && s.start < p.end) ? daysInRow(all.filter((s) => s.start < p.end), end) : 0;
  const [a, b] = [new Date(p.start), new Date(p.end - 36e5)];
  const label = `${monthName(a)} ${a.getDate()} – ${a.getMonth() === b.getMonth() ? '' : `${monthName(b)} `}${b.getDate()}, ${b.getFullYear()}`;
  return { p, sum, best, row, label, pieces: sum.sessions.filter((s) => s.status === 'done' || st.showAbandoned).sort((x, y) => x.start - y.start), finds: sum.sessions.filter((s) => s.rare).length };
}

export async function drawRecap(cv, week) {
  cv.width = W * SCALE; cv.height = H * SCALE;
  const c = cv.getContext('2d'); c.scale(SCALE, SCALE);
  const { sum, best, row, label, pieces, finds } = week;
  const ink = paint('--ink') || '255,255,255';
  const back = c.createLinearGradient(0, 0, 0, H); back.addColorStop(0, paint('--bg-top')); back.addColorStop(1, paint('--bg-low'));
  c.fillStyle = back; c.fillRect(0, 0, W, H);
  // A theme may keep a layer for a running session, such as Tea's steam. The home page knows which.
  const seen = [...document.querySelectorAll('#home-back .backdrop > *')].map((i) => getComputedStyle(i).display !== 'none');
  for (const [i, l] of [...(theme.t.backgrounds.all || []), ...(theme.t.backgrounds.home || [])].entries()) if (!l.motion && seen[i] !== false) await layer(c, l);

  const ui = paint('--font') || 'sans-serif'; const big = paint('--clock-font').replace(/var\(--font\)/, ui) || ui;
  const plain = getComputedStyle(document.querySelector('.sheet h2') || document.body).fontWeight >= 600;
  const say = (text, y, font, color, align = 'center', x = W / 2) => { c.font = font; c.fillStyle = color; c.textAlign = align; c.fillText(text, x, y); return c.measureText(text).width; };
  await document.fonts.load(`${plain ? 800 : 400} 100px ${big}`).catch(() => {});
  c.textBaseline = 'alphabetic';
  say(label, 74, `700 21px ${ui}`, paint('--soft') || paint('--text'));
  const m = Math.round(sum.total / 60); const hours = Math.floor(m / 60);
  const parts = [[String(hours), 1], ['h', 0.42], [String(m % 60), 1], ['m', 0.42]].filter((_, i) => (i < 2 ? hours : m % 60 || !hours));
  const fonts = parts.map(([, f]) => `${plain ? 800 : 400} ${132 * f}px ${big}`); const gap = (i) => (i % 2 ? 22 : 5);
  const wide = parts.map(([t], i) => { c.font = fonts[i]; return c.measureText(t).width; });
  let x = (W - wide.reduce((n, w, i) => n + w + (i < parts.length - 1 ? gap(i) : 0), 0)) / 2;
  parts.forEach(([t, f], i) => { say(t, 196, fonts[i], f < 1 ? paint('--soft') || paint('--clock') : paint('--clock'), 'left', x); x += wide[i] + gap(i); });
  const count = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  say([count(sum.done, one(), many()), finds && count(finds, 'rare find', 'rare finds'), row > 1 && `${row} days in a row`].filter(Boolean).join('   ·   '), 243, `650 20px ${ui}`, paint('--text'));

  // The seven days, each with its bar.
  const most = Math.max(...sum.buckets.map((b) => b.sec), 1); const step = 74; const from = W / 2 - step * 3; const foot = 382;
  sum.buckets.forEach((b, i) => {
    const at = from + i * step; const tall = b.sec ? Math.max(8, (b.sec / most) * 78) : 5;
    c.fillStyle = b.sec ? paint('--accent') : `rgba(${ink},.2)`; c.beginPath(); c.roundRect(at - 15, foot - tall, 30, tall, Math.min(8, tall / 2)); c.fill();
    say(dayName(b.start), foot + 24, `650 14px ${ui}`, paint('--mid') || paint('--text'), 'center', at);
  });
  const top = sum.tags.find((t) => t.sec);
  if (top) say(`Most on ${tagOf(top.tagId).name}, ${fmtDur(top.sec, ' ')}   ·   Best day ${new Date(best.start).toLocaleDateString('en-US', { weekday: 'long' })}, ${fmtDur(best.sec, ' ')}`, 448, `600 17px ${ui}`, paint('--soft') || paint('--text'));

  c.save(); c.setTransform(SCALE, 0, 0, SCALE, 0, (H - HEAP) * SCALE);
  const Scene = SCENES[theme.t.scene.type] || SCENES.pile;
  await (Scene.still || SCENES.pile.still).call(Scene, c, pieces, W, HEAP, SCALE);
  c.restore();
  return cv;
}

const bytes = (cv) => new Promise((done) => { cv.toBlob(async (b) => done(new Uint8Array(await b.arrayBuffer())), 'image/png'); });

export function recapSheet(when = Date.now()) {
  let at = when; let turn = 0; let ready = null; let cv = h('canvas');
  const start = () => weekStartOf(at, app.s.settings.weekStart);
  const me = sheet('Weekly Recap', (m) => {
    const week = weekOf(at);
    const now = weekStartOf(Date.now(), app.s.settings.weekStart);
    const empty = !week.pieces.length;
    const move = (n) => () => { at = shiftPeriod('W', at, n); m.redraw(); };
    turn += 1; const mine = turn; const name = `Ripen week of ${new Date(start()).toLocaleDateString('en-CA')}.png`;
    if (!empty) {
      cv = h('canvas', { role: 'img', 'aria-label': `${week.label}: ${fmtDur(week.sum.total, ' ')}, ${week.sum.done} ${many()}` });
      cv.classList.add('drawing');
      ready = drawRecap(cv, week).then(() => { if (mine === turn) cv.classList.remove('drawing'); });
      ready.catch((e) => { console.error(e); toast(`The picture could not be drawn: ${e.message}`, 'error'); });
    }
    const send = (what) => async () => { await ready; const r = await cmd(what, { name, data: await bytes(cv) }); if (what === 'copyPicture') toast('Copied'); else if (r && what === 'savePicture') toast('Saved'); };
    return [h('div', { class: 'recap-step' }, roundButton('left', 'The week before', move(-1), 'small'), h('b', {}, week.label), h('button', { class: 'round small', 'aria-label': 'The week after', title: 'The week after', disabled: start() >= now, onclick: move(1) }, icon('right'))),
      h('div', { class: 'recap' }, empty ? h('p', { class: 'empty center' }, `No ${many()} that week.`) : cv),
      h('footer', {}, h('button', { class: 'btn quiet', disabled: empty, onclick: send('copyPicture') }, 'Copy'),
        app.s.canShare && h('button', { class: 'btn quiet push', disabled: empty, onclick: send('sharePicture') }, 'Share…'),
        h('button', { class: `btn primary${app.s.canShare ? '' : ' push'}`, disabled: empty, onclick: send('savePicture') }, 'Save Picture'))];
  }, { width: 470 });
  return me;
}

/** Once in a new week, offer the picture of the last one. */
export function offerRecap() {
  const st = app.s.settings; const { phase } = app.s.engine;
  const week = weekStartOf(Date.now(), st.weekStart);
  if (phase !== 'idle' || st.recapSeen >= week) return;
  cmd('settings', { recapSeen: week });
  const last = weekOf(shiftPeriod('W', Date.now(), -1));
  if (!last.sum.done) return;
  toast(`${fmtDur(last.sum.total, ' ')} last week, and ${last.sum.done} ${last.sum.done === 1 ? one() : many()}`, '', () => recapSheet(last.p.start), 'See Your Week', 20000);
}
export const recapTitle = () => `A picture of the ${Many().toLowerCase()} you grew, with your hours`;
