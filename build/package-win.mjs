// Builds Ripen for Windows on any system: an installer, "Ripen Setup.exe". It installs for one person, without an
// administrator, on any PC with Windows 10 or 11. PCs with an ARM chip run it too, with Windows 11.
// It needs NSIS (`makensis`, from the package `nsis` on Linux or Homebrew's `makensis` on a Mac).
// ELECTRON_ZIPS may name a folder with Electron's own release zips.
// QUICK=1 makes a larger one in seconds, for trying things out. The real one takes a few minutes.
// The installer isn't signed, so Windows asks before the first start. A certificate would change that.
import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const out = path.join(root, 'dist-win');
fs.rmSync(out, { recursive: true, force: true });

const [dir] = await packager({
  dir: root, out, arch: 'x64', platform: 'win32', overwrite: true, quiet: true, name: 'Ripen',
  appVersion: pkg.version, buildVersion: pkg.version, icon: path.join(root, 'build/icon.ico'), appCopyright: 'Ripen',
  win32metadata: { CompanyName: 'Ripen', FileDescription: 'Ripen', ProductName: 'Ripen', InternalName: 'Ripen' },
  electronVersion: pkg.devDependencies.electron, electronZipDir: process.env.ELECTRON_ZIPS, asar: { unpack: '**/*.node' }, // Windows loads these from disk
  prune: true,
  ignore: [/^\/(test|build|dist|dist-win|docs|node_modules)($|\/)/, /^\/phone\/(test|dist|node_modules|\.wrangler)($|\/)/, /^\/\./, /^\/(README\.md|ARCHITECTURE\.md|package-lock\.json)$/, /^\/src\/main\/native\/(place|.*\.c$)/, /^\/src\/main\/shortcut($|\/)/],
});
// Ripen speaks English only.
for (const f of fs.readdirSync(path.join(dir, 'locales'))) if (f !== 'en-US.pak') fs.rmSync(path.join(dir, 'locales', f));
fs.renameSync(path.join(dir, 'LICENSE'), path.join(dir, 'LICENSE.electron.txt'));
const setup = path.join(out, 'Ripen Setup.exe');
execFileSync('makensis', ['-V2', '-INPUTCHARSET', 'UTF8', `-DVERSION=${pkg.version}`, ...(process.env.QUICK ? ['-DQUICK'] : []), `-DFROM=${dir}`, `-DOUT=${setup}`, `-DICON=${path.join(root, 'build/icon.ico')}`, `-DPICTURE=${path.join(root, 'build/installer.bmp')}`, path.join(root, 'build/installer.nsi')], { stdio: 'inherit' });
console.log(setup, `${Math.round(fs.statSync(setup).size / 1e6)} MB`);
