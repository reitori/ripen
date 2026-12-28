// Asking the person for a file.
import { app, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { my } from './core.js';

const over = () => (my.desk || !my.win ? [] : [my.win]); // a dialog attached to the desktop would be behind the other windows
export const save = async (name, data) => {
  const r = await dialog.showSaveDialog(...over(), { defaultPath: path.join(app.getPath('documents'), name) });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, data);
  return r.filePath;
};
export const openFile = async (extensions) => {
  const r = await dialog.showOpenDialog(...over(), { properties: ['openFile'], filters: [{ name: extensions.join(', '), extensions }] });
  return r.canceled ? null : r.filePaths[0];
};
