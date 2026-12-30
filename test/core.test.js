import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Engine } from '../src/main/engine.js';
import { Store, mergeById } from '../src/main/store.js';
import { isBlocked, syncDrive } from '../src/main/mac.js';
import { parseCSV, readSessions, writeSessions } from '../src/shared/csv.js';
import * as S from '../src/shared/stats.js';

const MIN = 60000;
function setup(settings = {}) {
  const t = { now: new Date(2026, 11, 25, 9).getTime() };
  const saved = new Map(); const events = []; let n = 0;
  const e = new Engine({ now: () => t.now, newId: () => `s${++n}`, getSettings: () => ({ cycle: 4, shortBreak: 5, longBreak: 20, ...settings }), onSave: (s) => saved.set(s.id, s), onEvent: (x) => events.push(x) });
  return { t, e, saved, events, go: (m) => { t.now += m * MIN; e.tick(); } };
}

test('a full countdown saves one tomato with its exact planned time', () => {
  const { e, go, saved, events, t } = setup();
  const start = t.now;
  e.start({ tagId: 'a', minutes: 25 }); go(24); assert.equal(saved.size, 0);
  go(120); // the Mac slept through the end
  const s = saved.get('s1');
  assert.deepEqual([s.status, s.focusSec, s.end - start], ['done', 1500, 25 * MIN]);
  assert.equal(e.s.phase, 'done'); assert.ok(events.includes('completed'));
});
test('pausing stops the clock and does not count as focus', () => {
  const { e, go, saved } = setup();
  e.start({ minutes: 25 }); go(10); e.pause(); go(30); assert.equal(e.elapsedMs(), 10 * MIN);
  e.resume(); go(14); assert.equal(e.s.phase, 'focus'); go(1);
  const s = saved.get('s1'); assert.equal(s.focusSec, 1500); assert.equal(s.end - s.start, 55 * MIN);
});
test('giving up keeps a yellow tomato only from five minutes on', () => {
  const a = setup(); a.e.start({}); a.go(4.9); assert.equal(a.e.giveUp(), 'discarded'); assert.equal(a.saved.size, 0);
  const b = setup(); b.e.start({}); b.go(5); assert.equal(b.e.giveUp(), 'abandoned'); assert.equal(b.saved.get('s1').focusSec, 300);
  assert.equal(b.e.s.phase, 'idle'); assert.equal(b.e.s.cyclePos, 0);
});
test('keep going grows the same tomato, counting time since the bell', () => {
  const { e, go, saved } = setup();
  e.start({ minutes: 25 }); go(25); go(3); e.extend(); assert.equal(e.elapsedMs(), 28 * MIN);
  go(7); assert.equal(e.finish(), 'done');
  assert.equal(saved.size, 1); assert.equal(saved.get('s1').focusSec, 35 * 60); assert.equal(e.s.cyclePos, 1);
});
test('every fourth break is long, and ends back at the start', () => {
  const { e, go } = setup(); const kinds = [];
  for (let i = 0; i < 5; i += 1) { e.start({ minutes: 25 }); go(25); kinds.push(e.nextBreakKind()); e.startBreak(); kinds.push(e.s.breakSec / 60); go(20); assert.equal(e.s.phase, 'idle'); }
  assert.deepEqual(kinds, ['short', 5, 'short', 5, 'short', 5, 'long', 20, 'short', 5]);
});
test('a stopwatch counts up until finished', () => {
  const { e, go, saved } = setup(); e.start({ mode: 'stopwatch' }); go(42); e.finish();
  assert.deepEqual([saved.get('s1').focusSec, saved.get('s1').status], [2520, 'done']);
});
test('a running session survives a restart', () => {
  const { e, go, t } = setup(); e.start({ minutes: 25 }); go(5);
  const saved = JSON.parse(JSON.stringify(e.s)); const got = [];
  const f = new Engine({ now: () => t.now + 30 * MIN, newId: () => 'x', getSettings: () => ({ cycle: 4 }), onSave: (s) => got.push(s), onEvent() {}, saved });
  f.tick(); assert.equal(got[0].focusSec, 1500); assert.equal(got[0].id, 's1');
});

test('store recovers from a damaged file and merges by newest', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));
  const s = new Store(dir); s.upsertSession({ id: 'a', start: 1, end: 2, focusSec: 1, status: 'done' }); s.save(); s.save();
  assert.ok(fs.existsSync(`${s.file}.bak`));
  fs.writeFileSync(s.file, '{broken'); assert.equal(new Store(dir).data.sessions.length, 1);
  assert.ok(fs.readdirSync(dir).some((f) => f.includes('unreadable')));
  assert.deepEqual(mergeById([{ id: 1, updatedAt: 5 }], [{ id: 1, updatedAt: 9, deleted: true }, { id: 2 }]), [{ id: 1, updatedAt: 9, deleted: true }, { id: 2 }]);
});
test('iCloud Drive sync joins two Macs, carries deletions, and spares an unreadable file', () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));
  const drive = tmp(); const a = new Store(tmp()); const b = new Store(tmp());
  a.upsertSession({ id: 'a', start: 1, end: 2, focusSec: 1 }, 1); b.upsertSession({ id: 'b', start: 1, end: 2, focusSec: 1 }, 1);
  syncDrive(a, drive); assert.equal(syncDrive(b, drive), true); syncDrive(a, drive);
  assert.equal(a.data.sessions.length, 2);
  a.deleteSession('b', 5); syncDrive(a, drive); syncDrive(b, drive);
  assert.equal(b.data.sessions.find((x) => x.id === 'b').deleted, true);
  const f = path.join(drive, 'Ripen/ripen-data.json'); fs.writeFileSync(f, 'junk');
  assert.throws(() => syncDrive(a, drive), /left alone/); assert.equal(fs.readFileSync(f, 'utf8'), 'junk');
});
test('blocking', () => {
  const s = { blockMode: 'block', blockList: ['/Applications/Discord.app'], allowList: ['/System/Applications/Notes.app'] };
  assert.equal(isBlocked('/Applications/Discord.app', s), true); assert.equal(isBlocked('/Applications/Safari.app', s), false);
  assert.equal(isBlocked('/Applications/Safari.app', { ...s, blockMode: 'allow' }), true);
  assert.equal(isBlocked('/System/Volumes/x/Notes.app', { ...s, blockMode: 'allow' }), false);
  assert.equal(isBlocked('/System/Library/CoreServices/Finder.app', { ...s, blockMode: 'allow' }), false);
});

test('week number matches the reference calendar', () => {
  assert.equal(S.weekNumber(new Date(2026, 11, 25).getTime(), 0), 52);
  assert.equal(S.weekNumber(new Date(2026, 0, 1).getTime(), 0), 1);
  assert.equal(S.weekNumber(new Date(2026, 11, 30).getTime(), 0), 1);
});
test('focus time is split across hours and days', () => {
  const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const list = [{ tagId: 'a', start: at(24, 23, 30), end: at(25, 0, 30), focusSec: 3600, status: 'done' }, { tagId: 'b', start: at(25, 9), end: at(25, 9, 10), focusSec: 600, status: 'abandoned' }];
  const day = S.summarize(list, S.period('D', at(25, 12)), at(25, 12));
  assert.equal(day.total, 1800); assert.equal(day.avg, 1800); assert.equal(day.buckets[0].sec, 1800); assert.deepEqual([day.done, day.abandoned], [0, 1]);
  const week = S.summarize(list, S.period('W', at(25, 12)), at(25, 12));
  assert.equal(week.total, 3600); assert.equal(week.avg, 1800); assert.equal(week.done, 1);
});
test('periods survive daylight saving changes', () => {
  assert.equal(S.period('D', new Date(2026, 2, 8, 12).getTime()).buckets.length, 24);
  assert.equal(S.period('W', new Date(2026, 2, 10).getTime()).buckets.length, 7);
  assert.equal(S.period('M', new Date(2026, 10, 10).getTime()).buckets.length, 30);
});
test('formatting', () => {
  assert.deepEqual([S.fmtDur(4800), S.fmtDur(3600), S.fmtDur(1500), S.fmtLong(5400), S.fmtLong(3600)], ['1h20m', '1h', '25m', '1 hr, 30 min', '1 hr']);
  assert.equal(S.fmtTime(new Date(2026, 1, 1, 0, 5).getTime(), false), '12:05 AM');
  assert.equal(S.fmtClock(10800), '180:00');
});
test('overlapping blocks get lanes', () => {
  const r = S.lanes([{ top: 0, bottom: 10 }, { top: 5, bottom: 15 }, { top: 12, bottom: 20 }, { top: 30, bottom: 40 }]);
  assert.deepEqual(r.map((x) => [x.lane, x.of]), [[0, 2], [1, 2], [0, 2], [0, 1]]);
});

test('imports Forest, Toggl and its own export', () => {
  const f = readSessions('Start Time,End Time,Tag,Note,Tree Type,Is Success\n2026-12-01T09:00:00,2026-12-01T09:25:00,Study,"a, ""b""",Cedar,True\n2026-12-01T10:00:00,2026-12-01T10:07:00,Study,,Cedar,False\nbad,row,x,,,\n');
  assert.equal(f.sessions[0].focusSec, 1500); assert.equal(f.sessions[0].note, 'a, "b"'); assert.equal(f.sessions[1].status, 'abandoned'); assert.equal(f.skipped, 1);
  const g = readSessions('Description,Project,Start date,Start time,End date,End time,Duration\nx,Work,2026-12-01,23:50:00,2026-12-02,00:20:00,00:30:00');
  assert.equal(g.sessions[0].focusSec, 1800); assert.equal(g.sessions[0].tag, 'Work');
  const csv = writeSessions([{ start: g.sessions[0].start, end: g.sessions[0].end, focusSec: 1800, tagId: 'a', status: 'abandoned', note: 'line\n=1+1, "q"' }], () => 'T');
  const back = readSessions(csv).sessions[0];
  assert.equal(back.status, 'abandoned'); assert.equal(back.focusSec, 1800); assert.equal(back.start, g.sessions[0].start);
  assert.ok(parseCSV(writeSessions([{ start: 1, end: 2, focusSec: 60, note: '=1+1', status: 'done' }], () => 'T'))[1][5].startsWith("'="));
  assert.throws(() => readSessions('a,b\n1,2'), /start time/);
});

test('themes: pictures are embedded, bad ones are reported and kept out', async () => {
  const { loadThemes } = await import('../src/main/themes.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));
  const make = (name, json, files = {}) => { fs.mkdirSync(path.join(root, name)); fs.writeFileSync(path.join(root, name, 'theme.json'), typeof json === 'string' ? json : JSON.stringify(json)); for (const [f, v] of Object.entries(files)) fs.writeFileSync(path.join(root, name, f), v); };
  make('good', { name: 'Good', pieces: { one: 'plum', many: 'plums', done: { image: 'a.png' } }, background: { image: 'a.png' }, backgrounds: { all: [{ image: 'a.png', opacity: 0.4 }] } }, { 'a.png': 'x', 'theme.css': 'body{}' });
  make('sneaky', { pieces: { done: { image: '../good/a.png' } } });
  make('script', { background: { image: 'a.js' } }, { 'a.js': 'x' });
  make('broken', '{');
  const { themes, problems } = loadThemes(new URL('../src/themes', import.meta.url).pathname, root);
  assert.equal(themes[0].id, 'regular');
  const good = themes.find((t) => t.id === 'my:good');
  assert.ok(good.pieces.done.images[0].startsWith('data:image/png;base64,')); assert.equal(good.backgrounds.home.length, 1); assert.equal(good.css, 'body{}');
  assert.equal(problems.length, 3); assert.match(problems.join(), /outside.*|not a picture/);
  assert.ok(!themes.some((t) => /sneaky|script|broken/.test(t.id)));
});

test('themes: a picture of your own replaces the marked layer, and only that one', async () => {
  const { loadThemes, pictureFile } = await import('../src/main/themes.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'th-')); const own = fs.mkdtempSync(path.join(os.tmpdir(), 'pic-'));
  fs.mkdirSync(path.join(root, 'ink'));
  fs.writeFileSync(path.join(root, 'ink', 'a.png'), 'a');
  fs.writeFileSync(path.join(root, 'ink', 'theme.json'), JSON.stringify({ backgrounds: { home: [{ image: 'a.png' }, { image: 'a.png', slot: 'picture', opacity: 0.4 }] } }));
  const read = () => loadThemes('/nowhere', root, own).themes[0];
  assert.equal(read().pictureSlot, true); assert.equal(read().ownPicture, false);
  fs.writeFileSync(pictureFile(own, 'my:ink', 'jpg'), 'mine');
  fs.writeFileSync(pictureFile(own, 'my:ink', 'json'), JSON.stringify({ type: 'jpg', size: 'auto 84%', position: 'right bottom', blend: 'multiply' }));
  const [paper, picture] = read().backgrounds.home;
  assert.match(paper.image, /^data:image\/png/); assert.match(picture.image, /^data:image\/jpeg/); assert.equal(picture.blend, 'multiply'); assert.equal(picture.opacity, undefined);
  fs.rmSync(pictureFile(own, 'my:ink', 'jpg'));
  assert.equal(read().ownPicture, false);
});

test('themes: each has an alarm sound, and one without gets the Regular one', async () => {
  const { loadThemes } = await import('../src/main/themes.js');
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'th-'));
  const make = (id, t) => { fs.mkdirSync(path.join(user, id)); fs.writeFileSync(path.join(user, id, 'theme.json'), JSON.stringify(t)); };
  make('plain', {}); make('loud', { sound: { file: 'ding.wav', name: 'Ding' } }); fs.writeFileSync(path.join(user, 'loud', 'ding.wav'), 'x'); make('lost', { sound: { file: 'gone.mp3' } });
  const { themes, problems } = loadThemes(new URL('../src/themes', import.meta.url).pathname, user);
  const by = Object.fromEntries(themes.map((t) => [t.id, t.sound]));
  const own = themes.filter((t) => t.builtIn);
  assert.equal(new Set(own.map((t) => t.sound.file)).size, own.length); assert.equal(by.zen.name, 'Gong');
  for (const t of own) { assert.match(t.sound.file, /^data:audio\/mpeg;base64,/); }
  assert.equal(by['my:plain'], by.regular); assert.match(by['my:loud'].file, /^data:audio\/wav/); assert.deepEqual([problems.length, /gone/.test(problems[0])], [1, true]);
});

test('settings: the old built-in bell becomes the sound of the theme, and the old None mutes the alarm', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-'));
  for (const [was, alarm, now, mute] of [['bell', false, 'theme', false], ['wood', false, 'wood', false], ['none', false, 'theme', true], ['none', true, 'theme', true]]) {
    fs.writeFileSync(path.join(dir, 'ripen-data.json'), JSON.stringify({ tags: [], sessions: [], settings: { reminderSound: was, alarm } }));
    const s = new Store(dir).data.settings;
    assert.deepEqual([s.reminderSound, s.mute, s.reminder], [now, mute, true]);
  }
});

test('settings: the first shortcut moves to the harder one, a chosen one stays', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-'));
  for (const [was, now] of [['Control+Alt+R', 'Control+Alt+Command+R'], ['Alt+Control+R', 'Alt+Control+R'], ['Alt+Command+P', 'Alt+Command+P'], ['', '']]) {
    const s = new Store(dir); s.data.settings.hotkey = was; s.save();
    assert.equal(new Store(dir).data.settings.hotkey, now);
  }
});

test('themes: the field guide has a drawing and a name for every mushroom', async () => {
  const { loadThemes } = await import('../src/main/themes.js');
  const { themes, problems } = loadThemes(new URL('../src/themes', import.meta.url).pathname, '/nowhere');
  assert.deepEqual(problems, []);
  const { done, abandoned, names } = themes.find((t) => t.id === 'field-guide').pieces;
  assert.equal(done.images.length, 84);
  assert.equal(abandoned.images.length, done.images.length);
  assert.equal(names.length, done.images.length);
  assert.equal(new Set(names.map((n) => n[0])).size, names.length);
  const { plates, facts } = themes.find((t) => t.id === 'field-guide');
  assert.ok(plates.length === 2 && plates.every((p) => names.some((n) => n[0] === p)));
  assert.ok(Object.values(facts.entries).every((e) => e.badge && e.rows.length >= 3 && e.text.length));
  // Every mushroom says first whether it can be cultivated, which the list of marked ones shows too.
  assert.ok(names.every(([n]) => facts.entries[n]?.rows[0][0] === 'Cultivated'));
  assert.deepEqual(themes.filter((t) => t.marks).map((t) => [t.id, t.marks.row]), [['field-guide', 'Cultivated']]);
});

test('themes: kinds that are added later leave the sessions from before alone', async () => {
  const { kindsAt } = await import('../src/shared/finds.js');
  const { loadThemes } = await import('../src/main/themes.js');
  const { themes } = loadThemes(new URL('../src/themes', import.meta.url).pathname, '/nowhere');
  const { added, names } = themes.find((t) => t.id === 'field-guide').pieces;
  const day = new Date(2026, 11, 30).getTime();
  assert.deepEqual(added, [{ since: day, after: 51 }]);
  assert.equal(names[50][0], 'Brick cap'); // the last of the first ones, so new ones only ever go at the end
  assert.deepEqual([day - 1, day, undefined].map((at) => kindsAt(names.length, added, at)), [51, names.length, names.length]);
  assert.deepEqual([1, 5, 9].map((at) => kindsAt(40, [{ since: 4, after: 10 }, { since: 8, after: 20 }], at)), [10, 20, 40]);
  assert.equal(kindsAt(7, undefined, 1), 7);
});

test('panel: a theme file is tidied, and each session keeps its own entry', async () => {
  const { entryFor, readFacts } = await import('../src/shared/facts.js');
  const named = readFacts({ title: 'About', entries: { Morel: { badge: ['Good to eat', 'nonsense'], rows: [['Grows', 'Orchards'], ['Empty']], text: 'One paragraph', extra: 1 } } });
  assert.deepEqual(entryFor(named, 5, 'Morel'), { id: '', badge: ['Good to eat', 'plain'], quote: '', by: '', title: '', rows: [['Grows', 'Orchards']], text: ['One paragraph'], source: '' });
  for (const name of ['Toadstool', 'constructor', undefined]) assert.equal(entryFor(named, 5, name), null);
  assert.equal(entryFor(null, 5, 'Morel'), null);
  for (const bad of [null, [], {}, { entries: 'x' }]) assert.throws(() => readFacts(bad), /entries/);

  const list = (n) => readFacts({ entries: Array.from({ length: n }, (_, i) => ({ id: `k${i}`, quote: `${i}` })) });
  const seeds = Array.from({ length: 4000 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0);
  const before = seeds.map((s) => entryFor(list(40), s).id);
  const after = seeds.map((s) => entryFor(list(44), s).id);
  const counts = Object.values(Object.groupBy(before, (id) => id)).map((x) => x.length);
  assert.equal(counts.length, 40);
  assert.ok(Math.min(...counts) > 60 && Math.max(...counts) < 150, `${Math.min(...counts)} to ${Math.max(...counts)}`);
  // Four more entries take about a tenth of the sessions and leave the others alone.
  const moved = seeds.filter((_, i) => before[i] !== after[i]);
  assert.ok(moved.length > 250 && moved.length < 480, String(moved.length));
  seeds.forEach((_, i) => { if (before[i] !== after[i]) assert.ok(Number(after[i].slice(1)) >= 40); });
});

test('panel: how much of a session was finished', async () => {
  const { fmtSpan, longDate, shareDone } = await import('../src/shared/stats.js');
  const s = (o) => shareDone({ status: 'abandoned', mode: 'countdown', plannedSec: 1500, focusSec: 900, ...o });
  assert.deepEqual([s({}), s({ status: 'done', focusSec: 1500 }), s({ status: 'done', focusSec: 2100 }), s({ focusSec: 1499 }), s({ mode: 'stopwatch' }), s({ mode: 'manual' }), s({ plannedSec: 0 })], [60, 100, 100, 99, null, null, null]);
  const t = new Date(2026, 11, 25, 9, 5).getTime();
  assert.deepEqual([longDate(t), fmtSpan(t, t + 15e5), fmtSpan(t, t + 15e5, true)], ['Friday, December 25, 2026', '9:05 AM – 9:30 AM', '09:05 – 09:30']);
});

test('panel: every fact in a built-in theme belongs to a piece it has', async () => {
  const { loadThemes } = await import('../src/main/themes.js');
  const { themes } = loadThemes(new URL('../src/themes', import.meta.url).pathname, '/nowhere');
  for (const { id, facts, pieces } of themes) {
    if (!facts) continue;
    if (Array.isArray(facts.entries)) { assert.equal(new Set(facts.entries.map((e) => e.id)).size, facts.entries.length, id); assert.ok(facts.entries.every((e) => e.id), id); } else assert.deepEqual(Object.keys(facts.entries).sort(), pieces.names.map((n) => n[0]).sort(), id);
  }
});

test('deleting a session: it stays gone on every Mac, and Undo brings all of it back', () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));
  const drive = tmp(); const a = new Store(tmp()); const b = new Store(tmp());
  const whole = { id: 'a', start: 1, end: 2, focusSec: 1, status: 'done', note: 'kept' };
  // The other Mac's clock is ahead, so its copy looks newer than the moment it is deleted here.
  b.upsertSession(whole, 9000); syncDrive(b, drive); syncDrive(a, drive);
  const old = a.deleteSession('a', 100);
  assert.equal(old.note, 'kept'); assert.equal(a.deleteSession('a', 101), null); assert.equal(a.deleteSession('nothing'), null);
  syncDrive(a, drive); syncDrive(b, drive); syncDrive(a, drive);
  for (const s of [a, b]) assert.equal(s.data.sessions[0].deleted, true);
  a.upsertSession(old, 102); syncDrive(a, drive); syncDrive(b, drive);
  for (const s of [a, b]) { const { updatedAt, ...rest } = s.data.sessions[0]; assert.deepEqual(rest, whole); }
  // A session that is still running when its first part is deleted is saved again when it ends.
  a.deleteSession('a'); assert.equal(a.upsertSession({ ...whole, focusSec: 5 }).deleted, undefined);
});

test('tags: Workout turns dark red once, unless it had another color', () => {
  const load = (tags, version) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-')); fs.writeFileSync(path.join(dir, 'ripen-data.json'), JSON.stringify({ version, tags, sessions: [], settings: {} })); return new Store(dir); };
  const color = (tag, version) => load([{ id: 'workout', name: 'Workout', order: 1, updatedAt: 5, ...tag }], version).data.tags[0].color;
  assert.equal(color({ color: '#4684D4' }, 3), '#A8202B'); assert.equal(color({ color: '#4684D4' }, 4), '#4684D4');
  assert.equal(color({ color: '#62A32C' }, 3), '#62A32C'); assert.equal(color({ name: 'Reading', color: '#4684D4' }, 3), '#4684D4');
});

test('tags: Online Course becomes Course, Workout and Music join, once, and changed tags are left alone', () => {
  const load = (tags, version) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-')); fs.writeFileSync(path.join(dir, 'ripen-data.json'), JSON.stringify({ version, tags, sessions: [{ id: 'a', tagId: 'online-course', start: 1, end: 2, focusSec: 1 }], settings: {} })); return new Store(dir); };
  const course = { id: 'online-course', name: 'Online Course', color: '#CE4460', order: 3, updatedAt: 0 };
  const s = load([course], 1);
  assert.deepEqual(s.data.tags.map((t) => [t.id, t.name, t.order]), [['online-course', 'Course', 3], ['workout', 'Workout', 4], ['music', 'Music', 5]]);
  assert.equal(s.data.sessions[0].tagId, 'online-course');
  s.deleteTag('workout'); s.upsertTag({ id: 'online-course', name: 'Online Course' }); s.save();
  assert.deepEqual(new Store(path.dirname(s.file)).data.tags.map((t) => [t.name, !!t.deleted]), [['Online Course', false], ['Workout', true], ['Music', false]]);
  assert.deepEqual(load([course, { id: 'workout', name: 'Gym', order: 4 }], 2).data.tags.map((t) => t.name), ['Online Course', 'Gym', 'Music']); // from 1.4.0
  assert.equal(load([{ ...course, name: 'Biology' }], 1).data.tags[0].name, 'Biology');
  assert.equal(load([{ ...course, deleted: true }], 1).data.tags[0].name, 'Online Course');
  assert.deepEqual(load([course, { id: 'x', name: 'course', order: 9 }, { id: 'y', name: 'workout', order: 10 }], 1).data.tags.map((t) => t.name), ['Online Course', 'course', 'workout', 'Music']);
});
