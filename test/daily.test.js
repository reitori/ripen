import test from 'node:test';
import assert from 'node:assert/strict';
import { isZone, nextAt } from '../phone/service/daily.js';

const utc = (s) => Date.parse(`${s}Z`); const iso = (t) => new Date(t).toISOString().slice(0, 16);

test('a daily reminder comes at the same time by the clock on the wall', () => {
  const nine = 21 * 60; const west = 'America/Los_Angeles';
  assert.equal(iso(nextAt(nine, west, utc('2026-12-29T18:00'))), '2026-12-30T05:00'); // later today there
  assert.equal(iso(nextAt(nine, west, utc('2026-12-30T05:00'))), '2026-12-31T05:00'); // it has just come
  assert.equal(iso(nextAt(nine, west, utc('2027-03-14T05:30'))), '2027-03-15T04:00'); // summer time begins in between
  assert.equal(iso(nextAt(nine, west, utc('2027-11-07T04:30'))), '2027-11-08T05:00'); // and ends
  assert.equal(iso(nextAt(0, 'Asia/Kolkata', utc('2026-12-29T18:00'))), '2026-12-29T18:30');
  assert.equal(iso(nextAt(nine, 'Pacific/Kiritimati', utc('2026-12-29T08:00'))), '2026-12-30T07:00');
});

test('and once a day, all year', () => {
  for (const zone of ['America/Los_Angeles', 'Europe/London', 'Australia/Lord_Howe']) for (const minute of [0, 90, 150, 21 * 60, 1439]) {
    let t = utc('2026-06-01T00:00'); let days = 0; const end = utc('2027-06-01T00:00');
    for (;;) { const next = nextAt(minute, zone, t); assert.ok(next - t <= 25 * 3600e3 && (!days || next - t >= 23 * 3600e3), `${zone} ${minute} ${iso(t)} ${iso(next)}`); if (next >= end) break; t = next; days += 1; }
    assert.equal(days, 365, `${zone} ${minute}`);
  }
});

test('a time zone that nobody knows is told apart', () => { assert.equal(isZone('Europe/Kyiv'), true); assert.equal(isZone('Mars/Base'), false); });
