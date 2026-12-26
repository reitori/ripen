// Keeps a window in the chosen theme. The main window and the floating timer both use it.
import { app } from './state.js';
import { applyTheme, systemIsLight } from './theme.js';
import { cmd } from './ui.js';

let worn = '';
const wanted = () => `${app.s.themeStamp}|${app.s.settings.appearance}|${systemIsLight()}`;
export const themeChanged = () => wanted() !== worn;
/** Change to the chosen theme if it, or light and dark, is different now. Returns true when it was. */
export async function followTheme() {
  if (!themeChanged()) return false;
  const now = wanted();
  await applyTheme(await cmd('theme'), app.s.settings.appearance);
  worn = now;
  return true;
}
