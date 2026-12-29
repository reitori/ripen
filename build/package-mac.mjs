// Builds Ripen.app for Apple silicon and Intel Macs, on any system. To build for
// one of them: node build/package-mac.mjs arm64 (or x64).
// It signs without a developer certificate ("ad hoc"), which macOS needs in
// order to run it at all. A Mac does that with its own codesign. Other systems need
// the rcodesign tool, and RCODESIGN may name the path to it.
// ELECTRON_ZIPS may name a folder with Electron's own release zips.
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const out = path.join(root, 'dist');
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e8 });
fs.rmSync(out, { recursive: true, force: true });

function sign(app) {
  if (process.platform !== 'darwin' || process.env.RCODESIGN) { run(process.env.RCODESIGN || 'rcodesign', ['sign', app]); return; }
  run('xattr', ['-cr', app]); // a source folder that came from a browser is marked as a download, and so are the files copied from it
  // The native part lies outside the places where codesign looks by itself, so it goes first.
  const native = path.join(app, 'Contents/Resources/app.asar.unpacked/src/main/native');
  for (const f of fs.readdirSync(native)) if (f.endsWith('.node')) run('codesign', ['--force', '--sign', '-', path.join(native, f)]);
  run('codesign', ['--force', '--deep', '--sign', '-', app]);
  run('codesign', ['--verify', '--deep', '--strict', app]);
}

for (const arch of process.argv[2]?.split(',') || ['arm64', 'x64']) {
  const [dir] = await packager({
    dir: root, out, arch, platform: 'darwin', overwrite: true, quiet: true, name: 'Ripen', appBundleId: 'local.ripen.app',
    appVersion: pkg.version, buildVersion: pkg.version, icon: path.join(root, 'build/icon.icns'), appCategoryType: 'public.app-category.productivity',
    electronVersion: pkg.devDependencies.electron, electronZipDir: process.env.ELECTRON_ZIPS, asar: { unpack: '**/*.node' }, // macOS loads these from disk
    prune: true, darwinDarkModeSupport: true,
    ignore: [/^\/(test|build|dist|dist-win|docs|node_modules)($|\/)/, /^\/phone\/(test|dist|node_modules|\.wrangler)($|\/)/, /^\/\./, /^\/(README\.md|ARCHITECTURE\.md|package-lock\.json)$/,
      /^\/src\/main\/(native\/pc[^/]*|tray\.ico)$/], // these are for Windows
    extendInfo: { NSAppleEventsUsageDescription: 'Ripen adds finished focus sessions to Calendar, and asks your browser which page is open, if you turn these on.', NSHumanReadableCopyright: '' },
  });
  const app = path.join(dir, 'Ripen.app');
  // Ripen speaks English only, so the other languages' menu files can go.
  for (const base of [path.join(app, 'Contents/Resources'), path.join(app, 'Contents/Frameworks/Electron Framework.framework/Versions/A/Resources')]) {
    for (const f of fs.readdirSync(base)) if (f.endsWith('.lproj') && !/^en(_US)?\.lproj$/.test(f)) fs.rmSync(path.join(base, f), { recursive: true });
  }
  // Electron and the parts of Chromium in it ask for their licenses to come along.
  for (const f of ['LICENSE', 'LICENSES.chromium.html']) fs.copyFileSync(path.join(dir, f), path.join(app, 'Contents/Resources', f === 'LICENSE' ? 'LICENSE.electron.txt' : f));
  sign(app);
  const zip = path.join(out, `Ripen for ${arch === 'arm64' ? 'Apple silicon' : 'Intel'} Macs.zip`);
  run('zip', ['-qry', zip, 'Ripen.app'], dir);
  console.log(zip, `${Math.round(fs.statSync(zip).size / 1e6)} MB`);
}
