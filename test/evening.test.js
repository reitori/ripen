import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { remindAt } from '../src/shared/evening.js';
import { openAtLogin } from '../src/main/mac.js';

test('evening: asks once, only on a day with a session and without a rating', () => {
  const at = (h, m = 0) => new Date(2026, 11, 26, h, m).getTime();
  const d = { settings: { rateReminder: true, rateAt: 21 * 60 }, sessions: [{ start: at(9) }], ratings: [] };
  assert.equal(remindAt(d, at(10)), at(21)); assert.equal(remindAt(d, at(23)), at(21));
  assert.equal(remindAt({ ...d, settings: { ...d.settings, rateReminder: false } }, at(10)), null);
  assert.equal(remindAt({ ...d, reminded: '2026-12-26' }, at(23)), null); assert.equal(remindAt({ ...d, reminded: '2026-12-25' }, at(23)), at(21));
  assert.equal(remindAt({ ...d, sessions: [{ start: at(-3) }, { start: at(9), deleted: true }] }, at(10)), null);
  assert.equal(remindAt({ ...d, ratings: [{ day: '2026-12-26', tagId: 'a', score: 7 }] }, at(10)), null);
  assert.equal(remindAt({ ...d, ratings: [{ day: '2026-12-26', note: 'Good' }, { day: '2026-12-25', score: 7 }, { day: '2026-12-26', deleted: true }] }, at(10)), at(21));
});

test('login: a file for launchd that opens the app, and none when it is off', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-')), 'LaunchAgents');
  openAtLogin(false, '/Applications/Ripen.app', dir); assert.equal(fs.existsSync(dir), false);
  openAtLogin(true, '/Users/a&b/Ripen.app', dir); const [name] = fs.readdirSync(dir);
  const text = fs.readFileSync(path.join(dir, name), 'utf8'); assert.match(text, /<string>\/usr\/bin\/open<\/string><string>\/Users\/a&amp;b\/Ripen\.app<\/string>/); assert.match(text, /RunAtLoad<\/key><true\/>/);
  assert.throws(() => openAtLogin(true, '/private/var/folders/x/AppTranslocation/1/d/Ripen.app', dir), /Applications/);
  openAtLogin(false, '', dir); assert.deepEqual(fs.readdirSync(dir), []);
});
