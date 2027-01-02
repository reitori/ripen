// Themes: the one in use, the person's own, and their pictures.
import { nativeImage, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { currentTheme, looks, ownThemes, pictureDir, readThemes, themeDir } from '../looks.js';
import { openFile } from '../dialogs.js';
import { pictureFile, themePreview } from '../themes.js';

export const themes = {
  theme: () => currentTheme(),
  themes({ reload } = {}) {
    if (reload) readThemes();
    return { themes: looks.themes.map(themePreview), problems: looks.problems };
  },
  async openThemes() {
    fs.mkdirSync(themeDir(), { recursive: true });
    fs.copyFileSync(path.join(ownThemes, 'README.md'), path.join(themeDir(), 'How to make a theme.md'));
    const failed = await shell.openPath(themeDir());
    if (failed) throw new Error(failed);
  },
  /** Make an editable copy, so a new theme starts from something that works. */
  async copyTheme(id) {
    const t = looks.themes.find((x) => x.id === id) || currentTheme();
    const from = t.builtIn ? path.join(ownThemes, t.id) : path.join(themeDir(), t.id.slice(3));
    let name = `My ${t.name}`; let n = 2;
    while (fs.existsSync(path.join(themeDir(), name))) name = `My ${t.name} ${n++}`;
    const to = path.join(themeDir(), name);
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) fs.writeFileSync(path.join(to, f), fs.readFileSync(path.join(from, f)));
    const file = path.join(to, 'theme.json');
    fs.writeFileSync(file, `${JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), name }, null, 2)}\n`);
    readThemes();
    shell.showItemInFolder(file);
    return `my:${name}`;
  },
  /** Put the person's own picture where the theme's picture was. */
  async choosePicture() {
    const { id } = currentTheme();
    const file = await openFile(['png', 'jpg', 'jpeg']);
    if (!file) return false;
    let im = nativeImage.createFromPath(file);
    if (im.isEmpty()) throw new Error('That picture could not be opened. Use a PNG or JPG file.');
    let { width, height } = im.getSize();
    const f = 2200 / Math.max(width, height);
    if (f < 1) { im = im.resize({ width: Math.round(width * f), height: Math.round(height * f), quality: 'best' }); ({ width, height } = im.getSize()); }
    // A cut-out keeps its clear background. Anything else is laid into the paper like ink.
    const pixels = im.toBitmap();
    let clear = 0; let looked = 0;
    for (let i = 3; i < pixels.length; i += 4 * 97) { looked += 1; if (pixels[i] < 200) clear += 1; }
    const cutOut = clear / looked > 0.02;
    themes.originalPicture();
    fs.mkdirSync(pictureDir(), { recursive: true });
    const type = cutOut ? 'png' : 'jpg';
    fs.writeFileSync(pictureFile(pictureDir(), id, type), cutOut ? im.toPNG() : im.toJPEG(90));
    fs.writeFileSync(pictureFile(pictureDir(), id, 'json'), JSON.stringify({ type, size: width / height > 0.8 ? '46% auto' : 'auto 84%', position: 'right bottom', blend: cutOut || currentTheme().mode !== 'light' ? undefined : 'multiply' }));
    readThemes();
    return true;
  },
  originalPicture() {
    for (const type of ['png', 'jpg', 'json']) fs.rmSync(pictureFile(pictureDir(), currentTheme().id, type), { force: true });
    readThemes();
  },
};
