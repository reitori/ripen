// What Ripen asks of the system it runs on, under the same names on each: mac.js for macOS, pc.js for Windows.
// An app is known by its path: "/Applications/Dia.app" on a Mac, "C:\...\chrome.exe" on Windows.
import { isWin } from './core.js';
import * as mac from './mac.js';
import * as pc from './pc.js';

export const { frontApp, returnTo, installedApps, isBlocked, nameOf, isHome, drive } = isWin ? pc : mac;
