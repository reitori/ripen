import assert from 'node:assert/strict';
import test from 'node:test';
import { phoneApp } from '../phone/files.mjs';
import { progress } from '../src/shared/trail/journey.js';

test('the route follows focus time and stays at the summit during overtime and breaks', () => {
  const run = { phase: 'focus', plannedSec: 600 };
  assert.equal(progress(run, 300), .5);
  assert.equal(progress(run, 700), 1);
  assert.equal(progress({ ...run, plannedSec: 0 }, 750), .5);
  assert.equal(progress({ phase: 'done' }, 0), 1);
  assert.equal(progress({ phase: 'break' }, 15), 1);
  assert.equal(progress({ phase: 'idle' }, 0), 0);
});

test('the offline phone cache includes the trail and both landscape orientations', () => {
  const { files } = phoneApp();
  const worker = files.get('sw.js').toString();
  for (const file of ['journey.js', 'walk.js', 'journey.css', 'alpine.jpg', 'forest.jpg', 'pass.jpg', 'fox.png']) {
    const path = 'ripen/trail/' + file;
    assert.ok(files.get(path)?.length, path);
    assert.ok(worker.includes('"/' + path + '"'), path);
  }
});
