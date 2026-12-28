// Coming forward, going back, and the wallpaper that matches the page.
import { nativeImage, screen } from 'electron';
import { my } from '../core.js';
import { lower, showMain, tell, toggleMain } from '../windows.js';

export const desktop = {
  show: showMain, back: lower, toggleMain,
  /** Where the mouse is in the window. macOS doesn't tell a window behind another app that the mouse moves over it. */
  mouse() { if (!my.win || my.win.isDestroyed()) return null; const p = screen.getCursorScreenPoint(); const b = my.win.getContentBounds(); return { x: p.x - b.x, y: p.y - b.y }; },
  /** The theme or light and dark have changed: a plain wallpaper in the new color, until there is a picture. macOS chooses black or white for the menu bar text by the wallpaper. */
  tint({ key, rgb }) {
    if (!my.wallpaper.on) return;
    const [r, g, b] = rgb.map((v) => Math.min(255, Math.max(0, Math.round(v)))); const size = { width: 320, height: 200 };
    const image = nativeImage.createFromBitmap(Buffer.alloc(size.width * size.height * 4, Buffer.from([b, g, r, 255])), size);
    my.wallpaper.picture(image.toJPEG(95), String(key)).catch((e) => tell({ wallpaper: { error: e.message } }));
  },
  /** The home page is at rest, without its clock and buttons: take the picture for the wallpaper. */
  async still(key) {
    if (!my.wallpaper.on || !my.win) return;
    const image = await my.win.webContents.capturePage();
    if (!image.isEmpty()) setTimeout(() => my.wallpaper.picture(image.toJPEG(95), String(key)).catch((e) => tell({ wallpaper: { error: e.message } })));
  },
};
