// The timer. It lives in the main process and works from timestamps, so it
// stays right when windows are hidden, the Mac sleeps or the app is reopened.
export const MIN_SAVE_SEC = 5 * 60;
export const MAX_STOPWATCH_SEC = 180 * 60;
// A session on a task asks now and then whether the person is still there, and stops without an answer.
// OPEN QUESTION: this is only for sessions started from a task. Should it ask in every stopwatch session? Then drop `taskId` from `stillThere`.
export const ASK_EVERY_SEC = 60 * 60;
export const ANSWER_SEC = 5 * 60;

const idle = () => ({
  phase: 'idle', mode: 'countdown', tagId: null, plannedSec: 0, startedAt: 0,
  pausedAt: null, pausedMs: 0, extending: false, sessionId: null,
  completedAt: null, breakKind: null, breakSec: 0,
  taskId: null, // the task or weekly goal that the session was started from
  asked: 0, askedAt: null, unanswered: false, // how many times it has asked, when the open question came up, and whether the last one stopped the session
});

export class Engine {
  constructor({ now = Date.now, newId, getSettings, onSave, onDrop, onEvent, saved }) {
    Object.assign(this, { now, newId, getSettings, onSave, onDrop, onEvent });
    this.s = { ...idle(), cyclePos: 0, cycleDay: null, ...(saved || {}) };
  }

  elapsedMs(at = this.now()) {
    const s = this.s;
    if (!s.startedAt) return 0;
    return Math.max(0, (s.pausedAt ?? at) - s.startedAt - s.pausedMs);
  }

  limitSec() {
    if (this.s.phase === 'break') return this.s.breakSec;
    if (this.s.mode !== 'stopwatch') return this.s.plannedSec;
    return this.s.taskId ? Infinity : MAX_STOPWATCH_SEC; // the limit is for a stopwatch that was forgotten, and `stillThere` looks after that
  }

  /** When the current countdown will reach zero, given no more pauses. */
  dueAt() { return this.s.startedAt + this.s.pausedMs + this.limitSec() * 1000; }

  set(patch) { this.s = { ...this.s, ...patch }; this.onEvent('change'); }
  reset() { this.set(idle()); }

  start({ tagId = null, minutes = 25, mode = 'countdown', taskId = null } = {}) {
    if (this.s.phase === 'focus') return false;
    const day = new Date(this.now()).toDateString();
    const cyclePos = this.s.cycleDay === day ? this.s.cyclePos : 0;
    this.set({
      ...idle(), cyclePos, cycleDay: day, phase: 'focus', mode, tagId, taskId,
      plannedSec: mode === 'stopwatch' ? 0 : Math.round(minutes * 60),
      startedAt: this.now(), sessionId: this.newId(),
    });
    this.onEvent('started');
    return true;
  }

  pause() {
    this.tick();
    if (!['focus', 'break'].includes(this.s.phase) || this.s.pausedAt) return;
    this.set({ pausedAt: this.now(), askedAt: null }); // whoever pauses is there
  }

  resume() {
    if (!this.s.pausedAt) return;
    this.set({ pausedMs: this.s.pausedMs + this.now() - this.s.pausedAt, pausedAt: null });
  }

  /** Stop early. Returns 'abandoned', 'discarded' or 'done'. */
  giveUp() {
    this.tick();
    if (this.s.phase !== 'focus') return null;
    if (this.s.extending) return this.finish();
    const sec = Math.floor(this.elapsedMs() / 1000);
    const keep = sec >= MIN_SAVE_SEC;
    if (keep) this.save('abandoned', sec, this.s.pausedAt ?? this.now()); else this.drop(sec);
    this.reset();
    return keep ? 'abandoned' : 'discarded';
  }

  /** End a stopwatch, or a session that was extended past its planned time. */
  finish() {
    this.tick();
    const s = this.s;
    if (s.phase !== 'focus') return null;
    if (s.mode === 'countdown' && !s.extending) return this.giveUp();
    const sec = Math.floor(this.elapsedMs() / 1000);
    if (sec < MIN_SAVE_SEC && !s.extending) { this.drop(sec); this.reset(); return 'discarded'; }
    this.complete(sec, s.pausedAt ?? this.now(), !s.extending);
    return 'done';
  }

  complete(sec, end, countsInCycle, unanswered = false) {
    this.save('done', sec, end);
    this.set({
      phase: 'done', completedAt: end, pausedAt: end, extending: false, askedAt: null, unanswered,
      cyclePos: this.s.cyclePos + (countsInCycle ? 1 : 0),
    });
  }

  save(status, focusSec, end) {
    const s = this.s;
    this.onSave({
      id: s.sessionId, tagId: s.tagId, start: s.startedAt, end, focusSec,
      plannedSec: s.plannedSec, mode: s.mode, status, ...(s.taskId ? { taskId: s.taskId } : {}),
    });
  }

  /** Too short to be saved as a session. A task still wants to know how long it took. */
  drop(sec) { if (this.s.taskId && sec > 0) this.onDrop?.({ taskId: this.s.taskId, sec }); }

  /** Keep working on the finished tomato. Time since the bell is included. */
  extend() {
    const s = this.s;
    if (s.phase !== 'done') return;
    this.set({ phase: 'focus', extending: true, pausedAt: null, unanswered: false });
    this.set({ asked: Math.floor(this.elapsedMs() / 1000 / ASK_EVERY_SEC) }); // they are there now
  }

  nextBreakKind() {
    const c = this.getSettings().cycle;
    return this.s.cyclePos > 0 && this.s.cyclePos % c === 0 ? 'long' : 'short';
  }

  startBreak() {
    if (this.s.phase !== 'done') return;
    const kind = this.nextBreakKind();
    const st = this.getSettings();
    this.set({
      ...idle(), tagId: this.s.tagId, phase: 'break', breakKind: kind,
      breakSec: (kind === 'long' ? st.longBreak : st.shortBreak) * 60, startedAt: this.now(),
    });
  }

  skipBreak() { if (['done', 'break'].includes(this.s.phase)) this.reset(); }

  /** After each hour on a task, ask, unless a countdown will end the session anyway. Without an answer for five minutes, the session ends at the time of the question. */
  stillThere() {
    if (this.s.phase !== 'focus' || !this.s.taskId || this.s.pausedAt || (this.s.mode === 'countdown' && !this.s.extending)) return;
    const mark = this.s.askedAt ? this.s.asked : this.s.asked + 1;
    const over = this.elapsedMs() - mark * ASK_EVERY_SEC * 1000;
    if (over < 0) return;
    const late = over >= ANSWER_SEC * 1000; // also when the Mac slept through the question
    if (!this.s.askedAt) { this.set({ asked: mark, askedAt: this.now() - over }); if (!late) this.onEvent('ask'); }
    if (!late) return;
    // OPEN QUESTION: the five minutes without an answer don't count. To count them, add ANSWER_SEC here, and to the end.
    this.complete(mark * ASK_EVERY_SEC, this.s.askedAt, !this.s.extending, true);
    this.onEvent('unanswered');
  }
  /** The person is still at it, or not: then it ends where the question came up. */
  answer(yes) {
    this.tick();
    if (!this.s.askedAt) return;
    if (yes) this.set({ askedAt: null }); else this.complete(this.s.asked * ASK_EVERY_SEC, this.s.askedAt, !this.s.extending);
  }

  tick() {
    this.stillThere();
    const s = this.s;
    if (s.pausedAt || s.extending || !['focus', 'break'].includes(s.phase)) return;
    if (this.now() < this.dueAt()) return;
    if (s.phase === 'break') {
      const kind = s.breakKind;
      this.reset();
      this.onEvent('breakEnded', { kind });
    } else {
      this.complete(this.limitSec(), this.dueAt(), true);
      this.onEvent('completed', { kind: this.nextBreakKind() });
    }
  }
}
