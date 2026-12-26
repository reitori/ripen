// Builds Ripen for this Mac and puts it in the Applications folder: npm run app
// An app that was built on the same Mac opens without any warning from macOS.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const run = (cmd, ...args) => { try { return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const stop = (why) => { console.error(`\n${why}\n`); process.exit(1); };

if (process.platform !== 'darwin') stop('Ripen can only be put in the Applications folder of a Mac. "npm start" runs it on other systems.');
if (run('pgrep', '-x', 'Ripen')) stop('Ripen is open. Quit it (Command Q), then run this again.');

// Asked from macOS, because a Node.js for Intel says x64 on every Mac.
const arch = run('sysctl', '-n', 'hw.optional.arm64') === '1' ? 'arm64' : 'x64';
console.log(`Building Ripen for ${arch === 'arm64' ? 'Apple silicon' : 'Intel'}. The first time takes a few minutes, because it downloads Electron.`);
execFileSync(process.execPath, [path.join(import.meta.dirname, 'package-mac.mjs'), arch], { stdio: 'inherit' });

const built = path.join(import.meta.dirname, '../dist', `Ripen-darwin-${arch}`, 'Ripen.app');
const canWrite = (dir) => { try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; } };
const folder = canWrite('/Applications') ? '/Applications' : path.join(os.homedir(), 'Applications');
const app = path.join(folder, 'Ripen.app');
fs.mkdirSync(folder, { recursive: true });
fs.rmSync(app, { recursive: true, force: true }); // only the app: sessions and settings are kept elsewhere
execFileSync('ditto', [built, app]);
console.log(`\nDone. Ripen is in ${folder}.`);
if (!process.env.CI) execFileSync('open', [app]);
