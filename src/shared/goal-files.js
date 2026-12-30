// Files full of weekly goals, for a semester or a whole year. A person or an AI
// assistant fills in the template, and Ripen reads it back. The same format is
// written by Export, with what is done and how long each goal took so far:
//   { "read_me_first": [...], "name": "2027 goals",
//     "weeks": [{ "week": "2027-01-03", "goals": ["Finish chapter 1", { "goal": "Run", "done": "2027-01-06", "minutes": 95 }] }] }
// A CSV with the columns week, goal, done and minutes can be read too.
import { parseCSV } from './csv.js';
import { addDays, weekStartOf } from './stats.js';
import { dayKey, dayTime, isDay } from './ratings.js';
import { weekOf } from './tasks.js';

const SAMPLE = 'Example: ';
const MOST = 5000; // goals in one file
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const howTo = (first) => [
  'This file holds weekly goals for Ripen, a focus timer. A person or any AI assistant can fill it in.',
  'If you are an assistant: ask what the goals are about and which weeks they cover, unless you know. Then write the weeks and give back the whole file as valid JSON, with a name that ends in .json.',
  '"name" is the label of this file in Ripen, such as "2027 goals" or "Semester weekly goals".',
  `"weeks" has one entry for each week. "week" is its first day, a ${DAYS[first]}, written as year-month-day. Add as many weeks as you need, and leave out weeks without goals.`,
  '"goals" are short lines, each with one thing that can be finished in that week. Two to five are easy to keep up with.',
  'When Ripen exports a file, a goal can also look like {"goal": "...", "done": "2027-01-06", "minutes": 95}, with the day it was finished and the minutes spent on it. Leave these as they are. New goals only need their text.',
  'To bring the file into Ripen, open the tasks with Command T (Ctrl+T on Windows), choose Week, press the folder and then Import File.',
];
const write = (name, weeks, first) => `${JSON.stringify({ read_me_first: howTo(first), name, weeks }, null, 2)}\n`;

export function template(now, first = 0) {
  const start = weekStartOf(now, first);
  const week = (n, ...goals) => ({ week: dayKey(addDays(start, 7 * n)), goals: goals.map((g) => SAMPLE + g) });
  return write('My weekly goals', [week(0, 'finish the first problem set', 'go running three times'), week(1, 'write the outline of the report')], first);
}

/** `minutesOf` says how long each goal took. */
export function writeGoals(name, goals, minutesOf, first = 0) {
  const weeks = new Map();
  for (const g of [...goals].sort((a, b) => weekOf(a.week, first) - weekOf(b.week, first) || a.created - b.created)) {
    const week = dayKey(weekOf(g.week, first));
    if (!weeks.has(week)) weeks.set(week, []);
    const minutes = Math.round(minutesOf(g));
    weeks.get(week).push(g.done || minutes ? { goal: g.text, done: g.done ? dayKey(g.done) : false, minutes } : g.text);
  }
  return write(name, [...weeks].map(([week, list]) => ({ week, goals: list })), first);
}

// ---- Reading, with patience for how others write the same thing ----
const NAMES = {
  name: ['name', 'label', 'title'], weeks: ['weeks', 'weeklygoals', 'schedule', 'plan', 'goals'],
  week: ['week', 'weekof', 'weekstart', 'weekstarting', 'weekbeginning', 'startdate', 'start', 'date', 'from'],
  goals: ['goals', 'weeklygoals', 'tasks', 'items', 'list'], text: ['goal', 'text', 'task', 'title', 'name', 'description'],
  done: ['done', 'completed', 'complete', 'finished', 'status'], minutes: ['minutes', 'minutesspent', 'timespent', 'time'],
};
const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
function pick(o, what) {
  const keys = new Map(Object.keys(o).map((k) => [k.toLowerCase().replace(/[^a-z]/g, ''), k]));
  for (const name of NAMES[what]) if (keys.has(name)) return o[keys.get(name)];
  return undefined;
}
/** A day as '2027-01-03', or null. Spreadsheets like to turn that into 1/3/2027. */
function readDay(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (!m && (m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d\d)$/))) {
    const [, a, b, y] = m; // month first, unless that can't be
    m = [0, y.length === 2 ? `20${y}` : y, ...(+a > 12 ? [b, a] : [a, b])];
  }
  if (!m) {
    const w = s.match(/^(\d{4})-?W(\d{1,2})$/i); // the first week is the one with January 4, from Monday
    return w && +w[2] >= 1 && +w[2] <= 53 ? dayKey(addDays(weekStartOf(dayTime(`${w[1]}-01-04`), 1), 7 * (w[2] - 1))) : null;
  }
  const day = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  return isDay(day) ? day : null;
}
function readDone(v, now) {
  const day = readDay(v);
  if (day) return Math.min(now, dayTime(day) + 12 * 36e5);
  return v === true || /^(true|yes|y|x|1|done|completed?|finished|✓)$/i.test(String(v ?? '').trim()) ? now : null;
}
function readJSON(text) {
  const inside = text.match(/```[a-z]*\s*\n([\s\S]*?)```/i)?.[1] ?? text; // an answer copied from a chat
  try { return JSON.parse(inside); } catch (e) {
    try { return JSON.parse(inside.replace(/,(\s*[\]}])/g, '$1')); } catch { throw new Error(`Ripen can’t read this file, because it is not valid JSON. ${e.message}`); }
  }
}

/** What is in a file: `{ name, goals: [{ text, week, done, minutes }], skipped }`. `fallback` is the name if it has none. */
export function readGoals(text, fallback, now = Date.now()) {
  const src = text.replace(/^\uFEFF/, '').trim();
  const goals = []; const seen = new Set(); let skipped = 0; let samples = 0;
  const add = (week, it) => {
    const o = isObject(it) ? it : { goal: it };
    const words = pick(o, 'text'); const day = readDay(pick(o, 'week')) || week;
    const line = ['string', 'number'].includes(typeof words) ? String(words).replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    if (line.startsWith(SAMPLE)) { samples += 1; return; }
    if (!line || !day) { skipped += 1; return; }
    const key = `${day}|${line.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    const minutes = Number(pick(o, 'minutes'));
    goals.push({ text: line, week: day, done: readDone(pick(o, 'done'), now), minutes: minutes > 0 ? Math.min(minutes, 6e5) : 0 });
  };
  /** One entry is a week with its goals, or a goal that names its week. */
  const read = (entry, week = null) => {
    const list = isObject(entry) ? pick(entry, 'goals') : null;
    if (!Array.isArray(list)) { add(week, entry); return; }
    const own = readDay(pick(entry, 'week')) || week;
    for (const it of list) add(own, it);
  };
  let name;
  if (/^[[{]|```/.test(src)) {
    const data = readJSON(src);
    name = isObject(data) ? pick(data, 'name') : null;
    const weeks = !isObject(data) ? data : readDay(pick(data, 'week')) ? [data] : pick(data, 'weeks') ?? data;
    if (Array.isArray(weeks)) for (const entry of weeks) read(entry);
    else for (const [day, list] of Object.entries(weeks || {})) if (readDay(day)) for (const it of [list].flat()) read(it, readDay(day)); // { "2027-01-03": ["..."] }
  } else {
    const [head = [], ...rows] = parseCSV(src);
    const named = !readDay(head[0]);
    for (const row of named ? rows : [head, ...rows]) read(Object.fromEntries((named ? head : ['week', 'goal']).map((k, i) => [k, row[i]])));
  }
  if (!goals.length) throw new Error(samples ? 'This is the template, and only its examples are in it. Fill it in first, or let an assistant do it.' : 'Ripen found no weekly goals in this file. Start from the template, which says how to fill it in.');
  if (goals.length > MOST) throw new Error(`This file has ${goals.length} goals. Ripen takes up to ${MOST} at once.`);
  return { name: String(typeof name === 'string' && name.trim() ? name : fallback || 'Weekly goals').trim().slice(0, 60), goals, skipped };
}

/** What changes when the goals of one file take the place of those of another. The same goal keeps its record, so also its time and whether it is done, even if it moved to another week. */
export function compare(old, fresh) {
  const left = new Map(old.map((t) => [t.id, t]));
  const find = (test) => { for (const t of left.values()) if (test(t)) { left.delete(t.id); return t; } return null; };
  const same = (a, b) => a.text.toLowerCase() === b.text.toLowerCase();
  const pairs = fresh.map((g) => [g, find((t) => same(t, g) && weekOf(t.week) === weekOf(g.week))]);
  for (const pair of pairs) pair[1] ||= find((t) => same(t, pair[0]));
  return { stay: pairs.filter(([, t]) => t), add: pairs.filter(([, t]) => !t).map(([g]) => g), gone: [...left.values()] };
}
