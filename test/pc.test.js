import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { linkOf, sameLink, titleOf } from '../src/main/pc-links.js';
import { idOf, isBlocked, isHome, nameOf, programOf, readStoreApps } from '../src/main/pc.js';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const NOTES = 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsNotepad_11.2410.21.0_x64__8wekyb3d8bbwe\\Notepad\\Notepad.exe';

test('an app is the same one after an update, and in another folder', () => {
  assert.equal(idOf(CHROME), 'chrome.exe');
  assert.equal(idOf('C:\\Users\\a\\AppData\\Local\\Discord\\app-1.0.9001\\Discord.exe'), idOf('C:\\Users\\a\\AppData\\Local\\Discord\\app-1.0.9002\\Discord.exe'));
  assert.equal(idOf(NOTES), idOf('store:Microsoft.WindowsNotepad_8wekyb3d8bbwe'));
  assert.notEqual(idOf(NOTES), idOf('C:\\Windows\\System32\\notepad.exe'));
  assert.equal(idOf(null), '');
});
test('apps have names that people know', () => {
  assert.equal(nameOf(CHROME), 'Chrome');
  assert.equal(nameOf('C:\\Users\\a\\AppData\\Local\\slack\\app-4\\slack.exe'), 'Slack');
  assert.equal(nameOf(NOTES), 'WindowsNotepad');
  assert.equal(nameOf('store:SpotifyAB.SpotifyMusic_zpdnekdrzrea0'), 'SpotifyMusic');
});
test('blocking goes by the app, and never takes the PC away', () => {
  const st = (blockMode, list) => ({ blockMode, blockList: list, allowList: list });
  assert.equal(isBlocked(CHROME, st('block', ['D:\\Apps\\Chrome.exe'])), true);
  assert.equal(isBlocked(NOTES, st('block', ['store:Microsoft.WindowsNotepad_8wekyb3d8bbwe'])), true);
  assert.equal(isBlocked(CHROME, st('block', [])), false);
  assert.equal(isBlocked(CHROME, st('allow', [])), true);
  assert.equal(isBlocked(CHROME, st('allow', [CHROME])), false);
  assert.equal(isBlocked(CHROME, st('off', [CHROME])), false);
  for (const f of ['C:\\Windows\\explorer.exe', 'C:\\Windows\\System32\\Taskmgr.exe', 'C:\\Windows\\ImmersiveControlPanel\\SystemSettings.exe', 'C:\\Users\\a\\AppData\\Local\\Programs\\Ripen\\Ripen.exe']) assert.equal(isBlocked(f, st('allow', [])), false, f);
  assert.equal(isHome('C:\\Windows\\explorer.exe'), true); assert.equal(isHome(CHROME), false);
});
test('the Start menu: programs yes, uninstallers and parts of Windows no', () => {
  assert.equal(programOf({ target: CHROME }), CHROME);
  assert.equal(programOf({ target: 'C:\\Users\\a\\AppData\\Local\\Discord\\Update.exe', args: '--processStart Discord.exe' }), 'C:\\Users\\a\\AppData\\Local\\Discord\\Discord.exe');
  for (const target of ['C:\\Program Files\\X\\unins000.exe', 'C:\\Program Files\\X\\Uninstall X.exe', 'C:\\Program Files\\X\\X Setup.exe', 'C:\\Windows\\System32\\cmd.exe', 'C:\\Program Files\\X\\manual.pdf', '']) assert.equal(programOf({ target }), null, target);
});
test('the list of Store apps, whether there are none, one or many', () => {
  const one = '{"Name":"Spotify","AppID":"SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"}';
  const is = [{ name: 'Spotify', path: 'store:SpotifyAB.SpotifyMusic_zpdnekdrzrea0' }];
  assert.deepEqual(readStoreApps(one), is); assert.deepEqual(readStoreApps(`[${one}]`), is);
  assert.deepEqual(readStoreApps(''), []); assert.deepEqual(readStoreApps('Get-StartApps : not found'), []);
});
test('the address field gives a link, but a search that is being typed does not', () => {
  assert.equal(linkOf('youtube.com/watch?v=abc'), 'https://youtube.com/watch?v=abc');
  assert.equal(linkOf('https://www.reddit.com/r/all'), 'https://www.reddit.com/r/all');
  assert.equal(linkOf('localhost:8088/x'), 'https://localhost:8088/x');
  for (const t of ['how to cook rice', 'minecraft', '', null, 'e.g. this']) assert.equal(linkOf(t), null, String(t));
  assert.ok(sameLink('https://www.reddit.com/r/all/', 'reddit.com/r/all'));
  assert.ok(!sameLink('reddit.com/r/all', 'reddit.com/r/a')); assert.ok(!sameLink(null, null));
});
test('the title of a page comes without the browser around it', () => {
  const page = 'Lecture 5 - MIT 6.002 - YouTube';
  for (const [t, is = page] of [[`${page} - Google Chrome`], [`${page} - Google Chrome (Incognito)`], [`${page} - Google Chrome - Ann`], [`${page} and 3 more pages - Personal - Microsoft\u200b Edge`], [`${page} — Mozilla Firefox`], [`${page} - Brave`], [`(12) ${page} - Google Chrome`], ['Notes - Draft', 'Notes - Draft'], ['', '']]) assert.equal(titleOf(t), is, t);
});
test('the Mac app has nothing of Windows in it', () => {
  const build = fs.readFileSync(new URL('../build/package-mac.mjs', import.meta.url), 'utf8');
  const skip = [...build.matchAll(/\/(\^.+?\$)\/[,\]]/g)].map((m) => new RegExp(m[1]));
  const out = (f) => skip.some((r) => r.test(f)) || /^\/(dist|dist-win)/.test(f);
  for (const f of ['/src/main/native/pc-x64.node', '/src/main/native/pc.c', '/src/main/tray.ico']) assert.ok(out(f), f);
  for (const f of ['/src/main/native/place-arm64.node', '/src/main/pc.js', '/src/main/mac.js']) assert.ok(!out(f), f);
});
