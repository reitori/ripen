// When something is due that comes every day at the same time by the clock on the wall, also when the clocks change.
const DAY = 864e5;

const clocks = new Map();
/** How far the clocks of a time zone are ahead at this moment, in milliseconds. Throws when there is no such zone. */
function ahead(zone, t) {
  if (!clocks.has(zone)) clocks.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const p = Object.fromEntries(clocks.get(zone).formatToParts(t).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}
export const isZone = (zone) => { try { ahead(zone, 0); return true; } catch { return false; } };

/** The next time after `from` when the clocks in `zone` show `minute`, counted from midnight. */
export function nextAt(minute, zone, from) {
  const midnight = Math.floor((from + ahead(zone, from)) / DAY) * DAY; // written as if the zone were UTC
  for (let day = 0; ; day += 1) {
    const wall = midnight + day * DAY + minute * 60e3;
    const t = wall - ahead(zone, wall - ahead(zone, wall)); // looked up twice, because the clocks may change in between
    if (t > from) return t;
  }
}
