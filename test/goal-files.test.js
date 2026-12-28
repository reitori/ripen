import assert from 'node:assert/strict';
import test from 'node:test';
import { compare, readGoals, template, writeGoals } from '../src/shared/goal-files.js';

const NOW = new Date(2027, 1, 1, 9).getTime();
const read = (x) => readGoals(typeof x === 'string' ? x : JSON.stringify(x), 'From the file name', NOW);
const flat = (r) => r.goals.map((g) => `${g.week} ${g.text}`);

test('goal files: the template says how to fill it in, and is refused until someone has', () => {
  const t = template(NOW, 1); const d = JSON.parse(t);
  assert.deepEqual(d.weeks.map((w) => w.week), ['2027-02-01', '2027-02-08']); assert.match(d.read_me_first.join(' '), /a Monday/); assert.match(JSON.parse(template(NOW)).read_me_first.join(' '), /a Sunday/);
  assert.throws(() => read(t), /only its examples/);
  d.name = '2027 goals'; d.weeks[0].goals = ['Finish chapter 1']; // one filled in, the other example forgotten
  assert.deepEqual([read(d).name, flat(read(d)), read(d).skipped], ['2027 goals', ['2027-02-01 Finish chapter 1'], 0]);
});

test('goal files: what is exported comes back the same, with what is done and the time', () => {
  const goals = [
    { id: 'b', text: 'Later "quoted", with a comma', week: '2027-02-08', created: 1, done: null },
    { id: 'a', text: 'Ran', week: '2027-02-01', created: 2, done: new Date(2027, 0, 30, 23).getTime() }, { id: 'c', text: 'Started', week: '2027-01-31', created: 3, done: null },
  ];
  const text = writeGoals('Semester', goals, (g) => ({ a: 95.4, b: 0, c: 12 }[g.id]));
  assert.deepEqual(JSON.parse(text).weeks, [
    { week: '2027-01-31', goals: [{ goal: 'Ran', done: '2027-01-30', minutes: 95 }, { goal: 'Started', done: false, minutes: 12 }] }, { week: '2027-02-07', goals: ['Later "quoted", with a comma'] }]);
  const back = read(text);
  assert.equal(back.name, 'Semester'); assert.deepEqual(back.goals.map((g) => [g.text, g.minutes, !!g.done]), [['Ran', 95, true], ['Started', 12, false], ['Later "quoted", with a comma', 0, false]]);
  assert.equal(new Date(back.goals[0].done).getDate(), 30);
});

test('goal files: other ways to write the same are understood', () => {
  const want = ['2027-01-04 Read', '2027-01-11 Write'];
  for (const x of [
    { title: 'x', weeks: [{ week_start: '2027-01-04', tasks: ['Read'] }, { start: '2027/1/11', items: [{ title: ' Write\n' }] }] },
    { weeks: { '2027-01-04': ['Read'], '2027-01-11': 'Write' } }, { '2027-01-04': ['Read'], '2027-01-11': ['Write'] },
    [{ week: '2027-W01', goal: 'Read' }, { week: '2027-W02', goal: 'Write' }, { week: '2027-01-11', goal: 'write' }],
    'Here you go:\n```json\n{"weeks": [{"week": "2027-01-04", "goals": ["Read",]}, {"week": "2027-01-11", "goals": ["Write"]},]}\n```\nEnjoy!',
    'Week,Goal,Done,Minutes\n1/4/2027,Read,yes,30\n1/11/27,Write,,\n', '2027-01-04;Read\n2027-01-11;Write',
  ]) assert.deepEqual(flat(read(x)), want, JSON.stringify(x));
  assert.deepEqual(flat(read({ week: '2027-01-04', goals: ['Only', 'one week'] })), ['2027-01-04 Only', '2027-01-04 one week']);
  const csv = read('Week,Goal,Done,Minutes\n1/4/2027,Read,yes,30\nno date,Lost,,\n2027-02-30,No such day,,'); assert.deepEqual([csv.goals[0].done, csv.goals[0].minutes, csv.skipped, csv.name], [NOW, 30, 2, 'From the file name']);
});

test('goal files: anything else is refused in words', () => {
  assert.throws(() => read('{"weeks": ['), /not valid JSON/);
  for (const x of ['', 'Hello', '[]', '{}', 'null', { weeks: [{ goals: ['No week'] }] }, { weeks: [null, 3] }, { tags: [], sessions: [] }]) assert.throws(() => read(x), /found no weekly goals/, JSON.stringify(x));
  assert.throws(() => read(Array.from({ length: 5001 }, (_, i) => ({ week: '2027-01-04', goal: `Goal ${i}` }))), /up to 5000/);
});

test('goal files: replacing one keeps the goals that are in both', () => {
  const old = [{ id: 1, text: 'Read', week: '2027-01-03' }, { id: 2, text: 'Read', week: '2027-01-10' }, { id: 3, text: 'Moved', week: '2027-01-03' }, { id: 4, text: 'Dropped', week: '2027-01-03' }];
  const { stay, add, gone } = compare(old, [{ text: 'read', week: '2027-01-11' }, { text: 'Moved', week: '2027-02-01' }, { text: 'New', week: '2027-01-04' }, { text: 'Read', week: '2027-01-04' }]);
  assert.deepEqual(stay.map(([, t]) => t.id), [2, 3, 1]); assert.deepEqual(add.map((g) => g.text), ['New']); assert.deepEqual(gone.map((t) => t.id), [4]);
});
