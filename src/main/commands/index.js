// Everything that the windows and menus can ask for, by name: `ripen.cmd(name, arg)` in a page. Each file here holds
// what belongs together, and a new part of the app adds its own.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NOISES } from '../../shared/noises.js';
import { changed, my } from '../core.js';
import { answerLink, listBrowsers, setBrowser, tryLinks } from '../links.js';
import { addQuietShortcut, answerStill } from '../session.js';
import { syncNow } from '../sync.js';
import { installedApps } from '../system.js';
import { challenge } from './challenge.js';
import { desktop } from './desktop.js';
import { files } from './files.js';
import { goalFiles } from './goal-files.js';
import { habits } from './habits.js';
import { iphone } from './iphone.js';
import { marks } from './marks.js';
import { plans } from './plans.js';
import { records } from './records.js';
import { choices } from './settings.js';
import { skills } from './skills.js';
import { tasks } from './tasks.js';
import { themes } from './themes.js';
import { timer } from './timer.js';

const others = {
  answerStill, answerLink, listBrowsers, setBrowser, tryLinks, syncNow, addQuietShortcut,
  apps: () => installedApps(),
  /** The recording for a background noise. */
  noise(name) {
    if (name === 'off' || !NOISES.some(([id]) => id === name)) throw new Error('There is no such noise.');
    return fs.promises.readFile(fileURLToPath(new URL(`../../sounds/${name}.ogg`, import.meta.url)));
  },
  /** The tour was taken or turned down. */
  welcomed() { delete my.store.data.welcome; changed(); },
};

export const commands = {};
for (const part of [timer, choices, records, tasks, goalFiles, skills, habits, marks, files, themes, plans, iphone, desktop, challenge, others]) {
  for (const [name, run] of Object.entries(part)) {
    if (name in commands) throw new Error(`Two commands are called ${name}`);
    commands[name] = run;
  }
}
