// Puts the two apps that package-mac.mjs made into one that runs on every Mac,
// and that into a disk image to send to someone. Works on any system.
// RCODESIGN, HFSPLUS and DMG are the paths to rcodesign and to the two tools of
// https://github.com/mozilla/libdmg-hfsplus. It also needs mkfs.hfsplus.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e9 });
const { RCODESIGN = 'rcodesign', HFSPLUS = 'hfsplus', DMG = 'dmg' } = process.env;
const [arm, intel] = ['arm64', 'x64'].map((arch) => path.join(dist, `Ripen-darwin-${arch}`, 'Ripen.app'));
const stage = path.join(dist, 'dmg'); const app = path.join(stage, 'Ripen.app');

fs.rmSync(stage, { recursive: true, force: true });
fs.cpSync(arm, app, { recursive: true, verbatimSymlinks: true });
const isCode = (f) => { const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, 0); fs.closeSync(fd); return b.readUInt32LE(0) === 0xfeedfacf; };
const cpu = (f) => { const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(8); fs.readSync(fd, b, 0, 8, 0); fs.closeSync(fd); return b.readUInt32LE(4); };
let joined = 0;
(function merge(dir) {
  for (const e of fs.readdirSync(path.join(intel, dir), { withFileTypes: true })) {
    const at = path.join(dir, e.name); const [a, b, to] = [arm, intel, app].map((x) => path.join(x, at));
    if (e.isSymbolicLink() || e.name === '_CodeSignature') continue;
    if (e.isDirectory()) { merge(at); continue; }
    if (!fs.existsSync(a)) { fs.copyFileSync(b, to); continue; }
    if (isCode(b) && cpu(a) !== cpu(b)) { const mode = fs.statSync(a).mode; run(RCODESIGN, 'macho-universal-create', '--output', to, a, b); fs.chmodSync(to, mode); joined += 1; continue; }
    if (!isCode(b) && !fs.readFileSync(a).equals(fs.readFileSync(b))) throw new Error(`${at} is not the same for both kinds of Mac.`);
  }
})('.');
run(RCODESIGN, 'sign', app);

fs.symlinkSync('/Applications', path.join(stage, 'Applications'));
fs.copyFileSync(path.join(import.meta.dirname, 'read-me-first.txt'), path.join(stage, 'Read Me First.txt'));
const raw = path.join(dist, 'raw.img'); const out = path.join(dist, 'Ripen.dmg');
const size = Number(String(run('du', '-sm', '--apparent-size', stage)).split('\t')[0]);
fs.rmSync(raw, { force: true }); fs.rmSync(out, { force: true });
run('truncate', '-s', `${size + 60}M`, raw);
run('mkfs.hfsplus', '-v', 'Ripen', raw);
// One by one, because the tool's own way to add a folder follows links.
(function put(dir) {
  for (const e of fs.readdirSync(path.join(stage, dir), { withFileTypes: true })) {
    const from = path.join(stage, dir, e.name); const to = path.posix.join('/', dir, e.name);
    if (e.isSymbolicLink()) { run(HFSPLUS, raw, 'symlink', to, fs.readlinkSync(from)); continue; }
    run(HFSPLUS, raw, e.isDirectory() ? 'mkdir' : 'add', ...(e.isDirectory() ? [to] : [from, to]));
    run(HFSPLUS, raw, 'chmod', e.isDirectory() || fs.statSync(from).mode & 0o100 ? '755' : '644', to);
    if (e.isDirectory()) put(path.join(dir, e.name));
  }
})('.');
run('fsck.hfsplus', '-n', '-f', raw);
run(DMG, 'build', raw, out);
fs.rmSync(raw);
console.log(out, `${Math.round(fs.statSync(out).size / 1e6)} MB, ${joined} files for both kinds of Mac`);
