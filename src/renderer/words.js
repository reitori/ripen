// Ripen runs on Macs and on Windows. Most words are the same, and where they aren't, `here` picks.
import { app } from './state.js';

export const here = (mac, windows) => (app.s?.isWin ? windows : mac);
/** The computer, as in "your Mac". */
export const computer = () => here('Mac', 'PC');
/** A shortcut with the key for commands, such as "Command T". */
export const command = (key) => here(`Command ${key}`, `Ctrl+${key}`);
