import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Store, isData } from '../src/main/store.js';
import { syncDrive } from '../src/main/mac.js';
import { branch, inOrder, progressOf, sizeOf, skillPart, tidy, treeOf } from '../src/shared/skills.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));
const skill = (id, needs = [], more = {}) => ({ id, name: id, state: 'todo', x: 0, y: 0, needs, created: id.charCodeAt(0), updatedAt: 1, ...more });
const goal = { id: 'g', text: 'Farm', goal: true, done: null };

test('skills: ready once everything they take is done, and a goal follows the logbook', () => {
  const list = [skill('a', ['b', 'c'], { goal: 'g' }), skill('b', ['d'], { state: 'learning' }), skill('c'), skill('d', [], { state: 'done' })];
  let t = treeOf(list, [goal]);
  assert.deepEqual([...t.values()].map((s) => s.standing), ['later', 'learning', 'ready', 'done']);
  assert.equal(t.get('a').name, 'Farm'); assert.deepEqual(progressOf(t, 'a'), { all: 3, done: 1 });
  for (const s of list) s.state = 'done';
  assert.equal(treeOf(list, [goal]).get('a').standing, 'ready'); // it is only reached when the person says so
  assert.equal(treeOf(list, [{ ...goal, done: 5 }]).get('a').standing, 'done');
  t = treeOf(list, []); // the goal was deleted in the logbook
  assert.equal(t.get('a').name, 'a'); assert.equal(t.get('a').isGoal, false);
});

test('skills: circles and lines to nowhere are left out', () => {
  const t = treeOf([skill('a', ['b', 'b', 'gone']), skill('b', ['c']), skill('c', ['a', 'c'])]);
  assert.deepEqual([...t.values()].map((s) => s.needs), [['b'], ['c'], []]);
  assert.deepEqual(progressOf(t, 'a'), { all: 2, done: 0 });
});

test('skills: a branch moves with all that only it takes', () => {
  const t = treeOf([skill('a', ['b', 'c']), skill('b', ['d', 'e']), skill('c', ['e']), skill('d'), skill('e')]);
  assert.deepEqual([...branch(t, 'b')], ['b', 'd']); assert.equal(branch(t, 'a').size, 5);
});

test('skills: Tidy Up leaves nothing on top of something else, and changes nothing the second time', () => {
  let r = 7; const rnd = (n) => { r = (r * 1103515245 + 12345) % 2147483648; return r % n; };
  for (let round = 0; round < 60; round += 1) {
    const n = 1 + rnd(40); const name = (i) => `k${String(i).padStart(2, '0')}`;
    const list = Array.from({ length: n }, (_, i) => skill(name(i), [], { x: rnd(900), y: rnd(700), created: i, goal: rnd(9) === 0 ? 'g' : null }));
    for (let i = 1; i < n; i += 1) for (let k = rnd(3); k; k -= 1) list[rnd(i)].needs.push(name(i));
    const put = (at) => list.map((s) => ({ ...s, ...at.get(s.id) }));
    const lines = (s) => 1 + (s.created % 5); const t = treeOf(put(tidy(treeOf(list, [goal], lines))), [goal], lines); const all = [...t.values()];
    assert.ok(all.every((s) => Number.isInteger(s.x) && Number.isInteger(s.y)));
    for (const a of all) for (const b of all) if (a.id < b.id) assert.ok(Math.abs(a.x - b.x) >= (sizeOf(a).w + sizeOf(b).w) / 2 || Math.abs(a.y - b.y) >= (sizeOf(a).h + sizeOf(b).h) / 2, `${a.id} and ${b.id} in round ${round}`);
    for (const s of all) for (const id of s.needs) assert.ok(t.get(id).y > s.y || s.over.length + t.get(id).over.length > 1);
    assert.ok(inOrder(t), `round ${round}`);
  }
});

test('skills: a box is as tall as its name, and the tree makes room', () => {
  const list = [skill('a', ['b']), skill('b', ['c'], { y: 100 }), skill('c', [], { y: 200 })]; const lines = (n) => (s) => (s.id === 'b' ? n : 1);
  const [one, five] = [1, 5].map((n) => treeOf(list, [], lines(n))); assert.equal(sizeOf(one.get('b')).h, 48); assert.equal(sizeOf(treeOf(list, [], lines(2)).get('b')).h, 48);
  const more = sizeOf(five.get('b')).h - 48; assert.equal(more, 50); assert.equal(tidy(five).get('c').y - tidy(one).get('c').y, more);
});

test('skills: Tidy Up puts the goals in the order of the logbook, and trees without one after them', () => {
  const tasks = [{ id: 'goals', goal: true, text: '2027', created: 0 }, ...['one', 'two', 'three'].map((id, i) => ({ id, goal: true, text: id, created: 9 - i }))]; // three, two, one
  const list = [skill('p', ['q'], { x: 40 }), skill('q', [], { x: 40, y: 90 }), skill('a', [], { goal: 'one', x: 300 }), skill('b', ['c'], { x: 700 }), skill('c', [], { goal: 'three', x: 700, y: 90 }), skill('d', [], { goal: 'two', x: 1100 })];
  const at = tidy(treeOf(list, tasks)); const order = ['p', 'a', 'b', 'd'].sort((m, n) => at.get(m).x - at.get(n).x);
  assert.deepEqual(order, ['b', 'd', 'a', 'p']); assert.equal(at.get('b').x, 40);
  assert.ok(inOrder(treeOf(list.map((s) => ({ ...s, ...at.get(s.id) })), tasks)));
});

test('skills: only proper parts of a change are saved', () => {
  assert.deepEqual(skillPart({ id: 'a', name: '  Python ', state: 'lost', x: 1.4, y: NaN, needs: ['a', 'b', 'b', 3], extra: 1 }), { name: 'Python', x: 1, needs: ['b'] });
  assert.deepEqual(skillPart({ name: ' ' }), {});
});

test('skills: kept, shared by two Macs, and older files still open', () => {
  const dir = tmp(); const drive = tmp();
  fs.writeFileSync(path.join(dir, 'ripen-data.json'), JSON.stringify({ version: 5, tags: [], sessions: [], tasks: [goal] }));
  const a = new Store(dir); const b = new Store(tmp());
  assert.deepEqual(a.data.skills, []); assert.equal(a.data.tasks.length, 1);
  a.upsertSkill({ id: 's', name: 'Python', x: 5, y: 6 }, 10); a.save(); assert.equal(new Store(dir).data.skills[0].name, 'Python');
  syncDrive(a, drive); syncDrive(b, drive); assert.equal(b.data.skills[0].x, 5);
  const old = b.deleteSkill('s', 5); syncDrive(b, drive); syncDrive(a, drive); assert.equal(a.data.skills[0].deleted, true); assert.equal(a.deleteSkill('s'), null);
  a.upsertSkill(old, 5); syncDrive(a, drive); syncDrive(b, drive); assert.equal(b.data.skills[0].name, 'Python');
  assert.equal(isData({ tags: [], sessions: [], skills: [{ id: 's' }] }), false);
});
