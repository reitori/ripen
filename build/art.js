import { PAINTERS } from '../src/renderer/pieces.js';
window.draw = (pieces) => {
const art = {};
const canvas = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
for (const n of [32, 64, 128, 256, 512, 1024]) {
  const cv = canvas(n); const c = cv.getContext('2d'); const u = n / 1024;
  c.scale(u, u);
  c.beginPath(); c.roundRect(100, 100, 824, 824, 186); c.clip();
  // One tomato in front of an evening sky and two soft hills.
  const g = c.createLinearGradient(0, 100, 0, 924); g.addColorStop(0, '#FFE3CF'); g.addColorStop(1, '#FFB3A8'); c.fillStyle = g; c.fillRect(0, 0, 1024, 1024);
  c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.moveTo(0, 780); c.quadraticCurveTo(260, 660, 560, 790); c.quadraticCurveTo(800, 880, 1024, 740); c.lineTo(1024, 1024); c.lineTo(0, 1024); c.fill();
  c.save(); c.translate(512, 566); PAINTERS.tomato.draw(c, 296, pieces.done, 'done', { face: 0 }); c.restore();
  art[`build/icon-${n}.png`] = cv.toDataURL();
}
for (const [name, n] of [['src/main/trayTemplate.png', 18], ['src/main/trayTemplate@2x.png', 36]]) {
  const cv = canvas(n); const c = cv.getContext('2d'); c.scale(n / 18, n / 18); c.lineCap = 'round'; c.lineJoin = 'round';
  c.lineWidth = 1.5; c.beginPath(); c.ellipse(9, 10.6, 6.6, 5.9, 0, 0, 7); c.stroke();
  c.lineWidth = 1.4; c.beginPath(); c.moveTo(9, 6.4); c.lineTo(9.6, 2.2); c.moveTo(5.6, 6); c.quadraticCurveTo(7.6, 5.8, 9, 7.4); c.quadraticCurveTo(10.4, 5.8, 12.4, 6); c.stroke();
  art[name] = cv.toDataURL();
}
return art;
};
