// Reads a calendar in the format that Google gives it out in (iCalendar), and says what is planned between two moments.
import ICAL from './vendor/ical.min.js';

const DAY = 864e5;

/** Google's address for a calendar, as the person pasted it. `me` is the calendar's own name at Google, for the main one the person's address. */
export function readAddress(text) {
  const all = String(text ?? '').trim();
  let url;
  try { url = new URL(all.replace(/^webcal:/i, 'https:')); } catch { throw new Error('That is not an address. Copy the one under “Secret address in iCal format”.'); }
  const google = /^(calendar|www)\.google\.com$/.test(url.hostname);
  const [, me, key] = (google && url.pathname.match(/^\/calendar\/ical\/([^/]+)\/(private-[\w-]+|public)\/(?:basic|full)\.ics$/)) || [];
  if (!me) throw new Error(google ? 'That is another Google Calendar link. Copy the one under “Secret address in iCal format”. It ends in basic.ics.' : 'That is not from Google Calendar. Copy the one under “Secret address in iCal format”.');
  return { me: decodeURIComponent(me).toLowerCase(), url: `https://calendar.google.com/calendar/ical/${me}/${key}/basic.ics` };
}

// ---- Time zones -----------------------------------------------------------
// Dates are kept as the numbers on the clock (`wall`, as if they were UTC), together with the zone they are in.
// `at` tells the moment. A day without a time has no zone and is that day wherever the Mac is.
const wallOf = (t) => Date.UTC(t.year, t.month - 1, t.day, t.hour || 0, t.minute || 0, t.second || 0);
const HERE = { at(wall) { const d = new Date(wall); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime(); } };
const UTC = { at: (wall) => wall };
function named(id) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: id, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const offset = (ms) => { const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms; };
  return { at: (wall) => wall - offset(wall - offset(wall)) };
}
/** Zones that only the file itself describes. */
const described = (zone) => ({ at: (wall) => { const d = new Date(wall); return wall - zone.utcOffset(new ICAL.Time({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() })) * 1000; } });
const zones = new Map();
function zoneOf(prop, time) {
  if (time.isDate) return HERE;
  if (time.zone === ICAL.Timezone.utcTimezone) return UTC;
  const id = prop.getParameter('tzid');
  if (!id) return HERE;
  if (!zones.has(id)) { try { zones.set(id, named(id)); } catch { zones.set(id, null); } }
  return zones.get(id) || (time.zone?.component ? described(time.zone) : HERE);
}

// ---- Reading --------------------------------------------------------------
const MARKS = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', '#39': '\'' };
/** Google keeps notes as a bit of HTML, and adds a block about the video call between two lines of signs. */
export function plain(note) {
  let s = String(note || '').replace(/-::~:~::[\s\S]*?::~:~::-/g, '');
  if (/<[a-z][^>]*>/i.test(s)) s = s.replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n').replace(/<\/?[a-z][^>]*>/gi, '');
  return s.replace(/&(nbsp|amp|lt|gt|quot|apos|#39);/g, (_, k) => MARKS[k]).replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
}
const words = (part, name) => String(part.getFirstPropertyValue(name) ?? '').trim();
const times = (part, name) => part.getAllProperties(name).flatMap((p) => p.getValues().map((v) => (v instanceof ICAL.Period ? v.start : v)).filter((v) => v instanceof ICAL.Time).map((v) => ({ wall: wallOf(v), zone: zoneOf(p, v) })));

function readPlan(part, me) {
  const from = part.getFirstProperty('dtstart'); const start = from?.getFirstValue();
  if (!(start instanceof ICAL.Time) || !Number.isFinite(wallOf(start))) return null;
  const till = part.getFirstProperty('dtend'); const end = till?.getFirstValue();
  const allDay = start.isDate; const wall = wallOf(start); const zone = zoneOf(from, start);
  const lasts = part.getFirstPropertyValue('duration');
  const until = end instanceof ICAL.Time ? { wall: wallOf(end), zone: zoneOf(till, end) } : { wall: wall + (lasts ? lasts.toSeconds() * 1000 : allDay ? DAY : 0), zone };
  // OPEN QUESTION: invitations that were answered with No are left out, and unanswered ones are shown like any other plan. Right?
  const no = part.getAllProperties('attendee').some((p) => /^declined$/i.test(p.getParameter('partstat') || '') && String(p.getFirstValue()).toLowerCase() === `mailto:${me}`);
  return {
    id: words(part, 'uid'), title: words(part, 'summary') || '(No title)', place: words(part, 'location'), note: plain(words(part, 'description')),
    allDay, start, wall, zone, until: { ...until, wall: Math.max(wall + (allDay ? DAY : 0), until.wall) },
    gone: no || /^cancelled$/i.test(words(part, 'status')),
    rules: part.getAllProperties('rrule').map((p) => p.getFirstValue()).filter((r) => r instanceof ICAL.Recur), more: times(part, 'rdate').map((t) => t.wall), without: times(part, 'exdate'),
  };
}
/** What a repetition is known by: its day, or the moment it starts. */
const keyOf = (plan, { wall, zone }) => (plan.allDay ? wall : zone.at(wall));

/** Read the whole file once. `me` is whose answers to invitations count. */
export function readFeed(text, me = '') {
  let file;
  try {
    const got = ICAL.parse(text);
    file = new ICAL.Component(Array.isArray(got[0]) ? got[0] : got);
  } catch { /* handled below */ }
  if (file?.name !== 'vcalendar') throw new Error('Google sent something that is not a calendar.');
  const plans = []; const series = new Map(); const changed = [];
  for (const part of file.getAllSubcomponents('vevent')) {
    let plan;
    try { plan = readPlan(part, me); } catch { continue; } // one that can't be read must not hide the others
    if (!plan) continue;
    plans.push(plan);
    const [which] = times(part, 'recurrence-id');
    if (which) changed.push([plan.id, which]);
    else if (plan.rules.length || plan.more.length) { series.set(plan.id, plan); plan.skip = new Set(plan.without.map((t) => keyOf(plan, t))); }
  }
  // A repetition that was moved or cancelled comes as a plan of its own.
  for (const [id, which] of changed) { const all = series.get(id); all?.skip.add(keyOf(all, which)); }
  return { name: words(file, 'x-wr-calname'), plans: plans.filter((p) => !p.gone) };
}

/** The same from Google's calendar service, which gives each repeat as an event of its own. */
export function readEvents(items) {
  const plans = [];
  for (const e of items) {
    if (e.status === 'cancelled' || e.eventType === 'workingLocation' || e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) continue;
    const allDay = !!e.start?.date; const zone = allDay ? HERE : UTC;
    const [wall, until] = [e.start, e.end].map((t) => Date.parse(allDay ? `${t?.date}T00:00:00Z` : t?.dateTime));
    if (!Number.isFinite(wall)) continue;
    plans.push({ id: e.id, title: e.summary?.trim() || '(No title)', place: e.location?.trim() || '', note: plain(e.description), color: e.color, allDay, wall, zone, until: { wall: Math.max(wall + (allDay ? DAY : 0), until || 0), zone } });
  }
  return { plans };
}

// ---- Looking things up ----------------------------------------------------
/** Where a series repeats, from about `from` to about `to`. */
function* repeats(plan, from, to) {
  yield plan.wall;
  yield* plan.more;
  for (const whole of plan.rules) {
    const rule = whole.clone(); const { until } = rule;
    rule.until = null; // compared here, because it is often in another zone than the plan
    const over = !until ? () => false : until.isDate ? (wall) => wall >= wallOf(until) + DAY : (wall) => (until.zone === ICAL.Timezone.utcTimezone ? plan.zone.at(wall) : wall) > wallOf(until);
    const start = plan.start.clone();
    // Old series would take thousands of steps to get here. A whole number of rounds ahead, the pattern is the same.
    const round = { DAILY: 1, WEEKLY: 7 }[rule.freq] * rule.interval;
    const rounds = Math.floor((from - plan.wall) / DAY / round) - 1;
    if (!rule.count && rounds > 0) start.adjust(rounds * round, 0, 0, 0);
    const steps = rule.iterator(start);
    for (let t = steps.next(); t; t = steps.next()) {
      const wall = wallOf(t);
      if (wall >= to || over(wall)) break;
      if (wall >= from) yield wall;
    }
  }
}

/** Everything planned between two moments, in order. */
export function plansBetween({ plans }, from, to) {
  const out = [];
  for (const plan of plans) {
    const long = plan.until.wall - plan.wall;
    // The clocks of two zones are never more than 26 hours apart, so this leaves out what can't be in reach.
    const a = from - long - 2 * DAY; const b = to + 2 * DAY;
    if (plan.wall >= b || (!plan.skip && plan.wall < a)) continue;
    const lasts = plan.until.zone.at(plan.until.wall) - plan.zone.at(plan.wall);
    for (const wall of new Set(plan.skip ? repeats(plan, a, b) : [plan.wall])) {
      const start = plan.zone.at(wall);
      const end = plan.allDay ? plan.zone.at(wall + long) : start + Math.max(0, lasts);
      if (start >= to || Math.max(end, start + 1) <= from || plan.skip?.has(plan.allDay ? wall : start)) continue;
      out.push({ id: `${plan.id}|${wall}`, title: plan.title, place: plan.place, note: plan.note, color: plan.color, allDay: plan.allDay, start, end });
    }
  }
  return out.sort((x, y) => x.start - y.start || y.end - x.end || x.title.localeCompare(y.title));
}
