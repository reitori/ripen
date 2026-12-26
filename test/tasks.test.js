import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Store } from '../src/main/store.js';
import { syncDrive } from '../src/main/mac.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));

test('tasks: kept between launches, and a file from before them still opens', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'ripen-data.json'), JSON.stringify({ tags: [], sessions: [{ id: 'a', start: 1, end: 2, focusSec: 1 }] }));
  const s = new Store(dir);
  assert.deepEqual(s.data.tasks, []); assert.equal(s.data.sessions.length, 1);
  s.upsertTask({ id: 't', text: 'Water the plants' }, 5); s.upsertTask({ id: 't', done: 9 }, 9); s.save();
  assert.deepEqual(new Store(dir).data.tasks, [{ id: 't', text: 'Water the plants', created: 5, done: 9, updatedAt: 9 }]);
});

test('tasks: two Macs share them, a deleted one stays gone, and Undo brings it back whole', () => {
  const drive = tmp(); const a = new Store(tmp()); const b = new Store(tmp());
  a.upsertTask({ id: 'a', text: 'From the first Mac' }, 1); b.upsertTask({ id: 'b', text: 'From the second' }, 9000);
  syncDrive(a, drive); assert.equal(syncDrive(b, drive), true); syncDrive(a, drive);
  assert.equal(syncDrive(a, drive), false);
  assert.equal(a.data.tasks.length, 2);
  const whole = structuredClone(a.data.tasks.find((t) => t.id === 'b'));
  const old = a.deleteTask('b', 100); // this Mac's clock is behind
  assert.equal(a.deleteTask('b'), null);
  syncDrive(a, drive); syncDrive(b, drive); syncDrive(a, drive);
  for (const s of [a, b]) assert.equal(s.data.tasks.find((t) => t.id === 'b').deleted, true);
  a.upsertTask(old, 101); syncDrive(a, drive); syncDrive(b, drive);
  assert.deepEqual({ ...b.data.tasks.find((t) => t.id === 'b'), updatedAt: 0 }, { ...whole, updatedAt: 0 });
});

test('tasks: a copy from an older version brings its sessions and takes no tasks away', () => {
  const drive = tmp(); const s = new Store(tmp()); s.upsertTask({ id: 't', text: 'Stay' });
  fs.mkdirSync(path.join(drive, 'Ripen'));
  const file = path.join(drive, 'Ripen/ripen-data.json');
  const old = { version: 1, tags: [], sessions: [{ id: 'a', start: 1, end: 2, focusSec: 1 }] };
  fs.writeFileSync(file, JSON.stringify(old)); syncDrive(s, drive);
  assert.deepEqual([s.data.tasks.length, s.data.sessions.length], [1, 1]);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).tasks[0].text, 'Stay');
  s.merge(old); assert.equal(s.data.tasks.length, 1);
  assert.throws(() => s.merge({ ...old, tasks: [{ text: 'no id' }] }), /not a Ripen backup/);
});
