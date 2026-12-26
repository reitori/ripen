// Draws the app icon and the menu bar icon. Run: npx electron build/art.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pieces } = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/themes/regular/theme.json'), 'utf8'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await w.loadFile(path.join(__dirname, 'art.html'));
  const out = await w.webContents.executeJavaScript(`window.draw(${JSON.stringify(pieces)})`);
  for (const [name, url] of Object.entries(out)) fs.writeFileSync(path.join(__dirname, '..', name), Buffer.from(url.split(',')[1], 'base64'));
  const icon = (n) => fs.readFileSync(path.join(__dirname, `icon-${n}.png`));
  const parts = [['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]].map(([t, n]) => {
    const d = icon(n); const h = Buffer.alloc(8); h.write(t, 0, 'latin1'); h.writeUInt32BE(d.length + 8, 4); return Buffer.concat([h, d]);
  });
  const all = Buffer.concat(parts); const head = Buffer.alloc(8); head.write('icns', 0, 'latin1'); head.writeUInt32BE(all.length + 8, 4);
  fs.writeFileSync(path.join(__dirname, 'icon.icns'), Buffer.concat([head, all]));
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
