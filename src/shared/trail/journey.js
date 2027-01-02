// Shared by the desktop home screen and the phone. Only the timer owns time.
import { Walk } from './walk.js';

export function progress(s, elapsed) {
  if (s.phase === 'done' || s.phase === 'break') return 1;
  if (s.phase !== 'focus') return 0;
  return Math.max(0, Math.min(1, elapsed / (s.plannedSec || 25 * 60)));
}

// The cubic segments follow the switchbacks in pass.jpg, in image coordinates.
const route = 'M275 1198 C390 1140 519 1148 468 1085 S500 1012 620 992 S922 908 716 848 S363 792 428 725 C480 672 715 681 673 604 S319 591 342 509 C360 446 772 414 795 360 S599 291 597 267 C580 230 770 230 778 200 S666 184 786 128 Q850 109 834 57';
const places = ['Cedar Cabin', 'Pine Hollow', 'Mirror Lake', 'High Meadow', 'Snowline', 'Cedar Peak'];

export class Journey {
  constructor(h) {
    this.h = h;
    this.canvas = h('canvas', { class: 'trail-walk', 'aria-hidden': 'true' });
    this.walk = new Walk(this.canvas);
    this.box = h('div', { class: 'journey' }, this.canvas);
    this.light = 'day';
    try { if (localStorage.getItem('ripen.trail.sky') === 'dusk') this.light = 'dusk'; } catch { /* Storage may be disabled for local files. */ }
    this.box.dataset.sky = this.light;
    this.box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.plan) { e.stopPropagation(); this.back(); }
    });
  }
  back() { this.plan = null; this.draw(this.options); this.box.querySelector('#main')?.focus(); }
  open() {
    const { mode, minutes, tagId } = this.options;
    this.plan = { mode, minutes, tagId, text: '' };
    this.draw(this.options);
    this.box.querySelector('input, .trail-back')?.focus({ preventScroll: true });
  }
  async start() {
    if (this.starting) return;
    const { text, ...setup } = this.plan;
    this.starting = true;
    try { await this.options.start({ ...setup, text: text.trim() }); }
    finally { this.starting = false; }
  }
  draw(options) {
    const { h, box } = this;
    const { state: s, label, primary, finish, pauseBreak, done, time, elapsed, tag } = this.options = options;
    if (this.phase !== s.phase || this.session !== s.sessionId) this.plan = null;
    this.phase = s.phase; this.session = s.sessionId;
    const idle = s.phase === 'idle'; const isBreak = s.phase === 'break';
    const button = (name, fn) => h('button', { id: 'main', class: 'trail-action', onclick: fn }, name);
    this.clock = h('time', { id: 'clock', role: 'timer' });
    this.location = h('span', {});
    this.gauge = h('progress', { max: 1, value: 0, 'aria-label': 'Trail progress' });
    this.marker = null;
    this.walk.sync(s);
    box.classList.toggle('planning', !!this.plan);
    let controls;
    if (this.plan) {
      const editing = box.querySelector('input') === document.activeElement;
      const svg = (name, attrs) => {
        const el = document.createElementNS('http://www.w3.org/2000/svg', name);
        for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
        return el;
      };
      const chart = svg('svg', { viewBox: '0 0 1122 1402', preserveAspectRatio: 'none', 'aria-hidden': true });
      this.line = svg('path', { d: route, fill: 'none', stroke: '#b84321', 'stroke-width': 11, 'stroke-linecap': 'round', pathLength: 1 });
      this.marker = svg('circle', { r: 29, fill: '#bd4520', stroke: '#fff8dc', 'stroke-width': 10 });
      chart.append(this.line, this.marker);
      controls = h('div', { class: 'trail-plan' },
        h('div', { class: 'trail-map' }, chart,
          h('button', { class: 'trail-back', onclick: () => this.back() }, '‹  Back')),
        h('div', { class: 'trail-details' },
          h('div', { class: 'trail-kicker' }, 'Cedar Pass'),
          idle ? this.setup(button) : [this.clock, this.location, this.gauge, button('Back to hike', () => this.back())]));
      box.replaceChildren(this.canvas, controls);
      if (editing) box.querySelector('input')?.focus({ preventScroll: true });
    } else {
      const sun = h('button', { class: 'trail-weather', 'aria-label': 'Dusk', 'aria-pressed': String(this.light === 'dusk'),
        onclick: () => {
          this.light = this.light === 'day' ? 'dusk' : 'day';
          box.dataset.sky = this.light;
          try { localStorage.setItem('ripen.trail.sky', this.light); } catch { /* Keep the choice for this visit. */ }
          sun.textContent = this.light === 'day' ? '☾  Dusk' : '☼  Day';
          sun.setAttribute('aria-pressed', String(this.light === 'dusk'));
        } }, this.light === 'day' ? '☾  Dusk' : '☼  Day');
      controls = done || h('div', { class: 'trail-hud' },
        h('div', { class: 'trail-kicker' }, isBreak ? (s.pausedAt ? 'Rest paused' : 'Rest stop') : 'Cedar Pass'),
        idle ? h('button', { id: 'length', 'aria-label': 'Choose your time', onclick: () => this.open() }, this.clock) : this.clock,
        tag && h('div', { class: 'trail-tag' }, tag),
        !idle && !isBreak && h('button', { class: 'trail-mile', title: 'View trail map', onclick: () => this.open() }, this.gauge, this.location),
        h('div', { class: 'trail-actions' }, button(idle ? 'Focus' : label, idle ? () => this.open() : primary),
          finish || pauseBreak));
      box.replaceChildren(this.canvas, controls);
      if (!done) box.append(sun);
    }
    this.tick(time, elapsed);
    return box;
  }
  tick(time, elapsed) {
    Object.assign(this.options, { time, elapsed });
    this.clock.toggleAttribute('data-long', time.length > 5);
    if (this.clock.textContent !== time) this.clock.textContent = time;
    const s = this.options.state;
    const p = progress(s, elapsed);
    this.gauge.value = p;
    const label = (s.pausedAt ? 'Paused · ' : '') + places[Math.floor(p * 5)] + ' · ' + Math.floor(p * 100) + '%';
    if (this.location.textContent !== label) this.location.textContent = label;
    if (this.marker) {
      const pt = this.line.getPointAtLength(p * this.line.getTotalLength());
      this.marker.setAttribute('cx', pt.x); this.marker.setAttribute('cy', pt.y);
      this.line.setAttribute('stroke-dasharray', p + ' 1');
    }
  }
  setup(button) {
    const { h, plan, options } = this;
    const update = (n) => {
      plan.minutes = Math.min(180, Math.max(5, plan.minutes + n));
      count.textContent = plan.minutes + ' min';
      minus.disabled = plan.minutes <= 5; plus.disabled = plan.minutes >= 180;
    };
    const minus = h('button', { 'aria-label': 'Five minutes less', onclick: () => update(-5) }, '−');
    const plus = h('button', { 'aria-label': 'Five minutes more', onclick: () => update(5) }, '+');
    const count = h('strong'); update(0);
    const choice = (key, list, name) => h('select', { 'aria-label': name, onchange: e => {
      plan[key] = e.target.value;
      if (key === 'mode') this.draw(options);
    } }, list.map(([id, text]) => h('option', { value: id, selected: id === plan[key] }, text)));
    return [
      h('h2', {}, 'What’s your focus?'),
      h('input', { placeholder: 'Choose or add a task (optional)', 'aria-label': 'Choose or add a task', list: 'trail-tasks', maxlength: 500, value: plan.text, oninput: e => { plan.text = e.target.value; }, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) this.start(); } }),
      h('datalist', { id: 'trail-tasks' }, options.tasks.map(t => h('option', { value: t.text }))),
      h('div', { class: 'trail-fields' },
        choice('tagId', options.tags.length ? options.tags.map(t => [t.id, t.name]) : [['', 'Focus']], 'Session type'),
        choice('mode', [['countdown', 'Timer'], ['stopwatch', 'Stopwatch']], 'Timer mode')),
      plan.mode === 'countdown' ? h('div', { class: 'trail-length' }, minus, count, plus) : h('small', {}, 'Reach the summit after 25 minutes. Keep walking until you finish.'),
      button('Go', () => this.start()),
    ];
  }
  destroy() { this.walk.destroy(); this.box.remove(); }
}
