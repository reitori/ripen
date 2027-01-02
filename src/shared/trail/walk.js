// The side view uses local coordinates, with the fox's feet at (0, 0).
// One stride lasts 1.08 s. A planted foot travels at the speed of the path.
const tau = 2 * Math.PI;
const stride = 56;
function foot(phase) {
  const u = phase % 1;
  if (u < .5) return [stride * (.25 - u), 0];
  const step = (u - .5) * 2;
  return [-14 * Math.cos(Math.PI * step), -8 * Math.sin(Math.PI * step)];
}

function fox(c, time, walking) {
  const phase = time / 1080 % 1;
  const swing = walking ? Math.cos(tau * phase) : 0;
  const lift = walking ? 2 * Math.cos(2 * tau * phase) : 0;
  const path = (color, d) => { c.fillStyle = color; c.fill(new Path2D(d)); };
  const oval = (color, x, y, w, h) => {
    c.beginPath(); c.ellipse(x, y, w, h, 0, 0, tau); c.fillStyle = color; c.fill();
  };
  const line = (color, width, ...xy) => {
    c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.stroke();
  };
  const dark = '#202d37'; const cream = '#fff0cd'; const orange = '#dc5623';
  c.lineCap = c.lineJoin = 'round';
  oval('#422b2545', -4, 1, 29, 4);
  c.save();
  c.translate(-8, -31 + lift); c.rotate(.13 * swing);
  path('#bd421e', 'M2 0Q-22 -19 -46 -6Q-53 -2 -63 -8C-60 19 -22 29 2 5Z');
  path(cream, 'M-63 -8Q-55 -2 -47 -6L-39 -4L-45 0L-35 4L-42 7L-34 17Q-59 15 -63 -8');
  c.restore();
  for (const side of [1, 0]) {
    const [x, y] = walking ? foot(phase + side * .5) : [side ? 8 : -7, 0];
    // Bend the knee forward as the heel rises.
    const hip = -32 + lift;
    const bend = Math.sqrt(Math.max(0, 16 ** 2 - ((x * x + (y - 5 - hip) ** 2) / 4)));
    line(side ? '#26323b' : '#324960', 10, 0, hip, x / 2 + bend, (y + hip) / 2 - 3, x, y - 6);
    line('#f3ae47', 9, x, y - 10, x, y - 9);
    line('#633621', 9, x, y - 7, x + 6, y - 4);
    line(dark, 3, x - 4, y, x + 10, y);
  }
  c.save(); c.translate(0, lift);
  // Pack, rolled blanket, straps and jacket.
  path('#143d45','M-16 -64Q-33 -68 -35 -53L-37 -37Q-37 -29 -28 -28L-12 -27Z');
  path('#277d7e','M-18 -60L-31 -60L-35 -33L-18 -34Z');
  line('#d29958', 4, -26, -61, -30, -34);
  line('#a84925', 12, -34, -63, -16, -61);
  oval('#f58c49', -34, -63, 6, 6); oval('#9a4121', -34, -63, 3, 3);
  path('#1a646e','M7 -66Q-14 -71 -16 -55L-24 -28Q-9 -20 13 -26L17 -55Z');
  path('#348b89','M6 -61L15 -54L11 -31L-3 -30Z');
  line('#183e48', 4, -16, -60, -7, -43, -7, -29);
  // Head, ears, cheek and neckerchief.
  c.translate(0, walking ? Math.sin(2 * tau * phase) : 0);
  path('#e46127','M-13 -80L-19 -103Q-8 -100 3 -91L14 -91L25 -105L24 -82L32 -73L43 -70Q35 -54 10 -56L-10 -59L-21 -68L-14 -68L-20 -75Z');
  path('#733621','M-16 -99L-11 -82L-2 -90Z M19 -90L23 -99L23 -86Z');
  path(cream,'M-15 -68Q-3 -69 0 -76L2 -71Q10 -75 20 -68L41 -70Q36 -53 6 -55L-7 -59Z');
  oval(dark, 41, -70, 4, 3.5);
  oval(dark, 20, -76, 2.6, 3.5);
  oval(cream, 21, -77, .8, 1);
  line('#87381b', 2, 15, -81, 20, -82);
  oval('#ec8a59', 11, -70, 5, 2.4);
  path('#b42d1d','M-10 -60L-48 -57L-43 -52L-51 -47L-15 -51Z');
  line('#bc301b', 9, -14, -59, 13, -52);
  line('#fc5730', 7, -12, -61, 14, -55);
  // Ochre felt hat.
  path('#d27c16','M-17 -89Q-14 -105 1 -106Q14 -107 21 -88Z');
  path('#ffbc38','M-17 -89Q-14 -106 -1 -106Q8 -105 11 -89Z');
  line('#773e25', 5, -15, -91, 20, -89);
  line('#ac521b', 6, -24, -87, 32, -84);
  line('#ffb832', 4, -23, -88, 32, -85);
  // Pole and front arm, swinging opposite the nearer leg.
  const hand = 17 - 9 * swing;
  const [tip, up] = walking ? foot(phase + .5) : [0, 0];
  line('#6b3d29', 3, hand + 2, -50, 20 + tip, up - lift);
  line(dark, 5, hand + 2, -50, hand + 1, -39);
  line('#10495b', 13, -7, -49, hand - 12, -36, hand, -41);
  line('#247988', 10, -7, -50, hand - 12, -38, hand, -42);
  oval('#362a27', hand, -42, 5.8, 5);
  c.restore();
}

// An opaque strip that tiles along the slope. Build the texture once per resize.
function meadow(width, height) {
  const cv = document.createElement('canvas');
  cv.width = width; cv.height = height;
  const c = cv.getContext('2d');
  let seed = 123;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const band = (y, color, grain) => {
    c.fillStyle = color; c.beginPath(); c.moveTo(0, height);
    for (let x = 0; x <= width; x += 2) c.lineTo(x, y + grain * (rand() + Math.sin(4 * tau * x / width) * .5));
    c.lineTo(width, height); c.fill();
  };
  band(27, '#738c3e', 6); band(36, '#b0aa4e', 5); band(41, '#f5d394', 3);
  band(65, '#958e37', 7); band(75, '#426733', 13); band(104, '#134538', 17);
  for (let i = 0; i < width * 8; i++) {
    const x = width * rand(); const y = 26 + rand() * (height - 26);
    c.fillStyle = rand() < .5 ? '#fff4ad38' : '#05193024';
    c.fillRect(x, y, 1 + rand() * 6, 1 + rand() * 2);
    if (y < 80) continue;
    c.fillStyle = ['#164942', '#396635', '#698938', '#12443e'][i % 4];
    c.beginPath(); c.ellipse(x, y, 2 + rand() * 4, 7 + rand() * 12, rand() - .5, 0, tau); c.fill();
    if (rand() > .94) {
      c.fillStyle = i % 2 ? '#ffbc31' : '#fff1b2';
      for (let j = 0; j < 5; j++) {
        c.beginPath(); c.arc(x + 3 * Math.cos(j * tau / 5), y - 16 + 3 * Math.sin(j * tau / 5), 2.4, 0, tau); c.fill();
      }
    }
  }
  return cv;
}

export class Walk {
  constructor(canvas) {
    this.canvas = canvas;
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)');
    this.resize = new ResizeObserver(() => this.paint());
    this.resize.observe(canvas);
    this.visible = new IntersectionObserver(([entry]) => { this.seen = entry.isIntersecting; this.paint(); });
    this.visible.observe(canvas);
    this.reduce.addEventListener('change', this.paint);
    document.addEventListener('visibilitychange', this.paint);
  }
  sync(state) { this.state = state; this.paint(); }
  paint = () => {
    clearTimeout(this.timer);
    if (!this.seen || !this.state || document.hidden || this.active === false) return;
    const cv = this.canvas; const dpr = Math.min(2, devicePixelRatio);
    const w = cv.clientWidth; const h = cv.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(1.55, h / 330, w / 365);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr) || !this.strip) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      this.strip = meadow(1024, Math.ceil(h / scale + 200));
    }
    const s = this.state;
    const moving = s.phase === 'focus' && !s.pausedAt && !this.reduce.matches;
    const time = s.phase === 'focus' ? (s.pausedAt ?? Date.now()) - s.startedAt - s.pausedMs : 0;
    const c = cv.getContext('2d');
    c.resetTransform(); c.clearRect(0, 0, cv.width, cv.height);
    c.scale(dpr, dpr); c.translate(w / 2, h * .72); c.scale(scale, scale);
    c.save(); c.rotate(-Math.min(.06, .12 * h / w));
    const distance = this.reduce.matches ? 0 : time / 1080 * stride;
    for (let x = -Math.ceil(w / scale / 2048) * 1024 - distance % 1024; x < w / scale; x += 1024) c.drawImage(this.strip, x, -53, 1025, this.strip.height);
    c.restore();
    fox(c, time, moving);
    if (moving) this.timer = setTimeout(this.paint, 1000 / 24);
  };
  destroy() {
    clearTimeout(this.timer);
    this.resize.disconnect(); this.visible.disconnect();
    this.reduce.removeEventListener('change', this.paint);
    document.removeEventListener('visibilitychange', this.paint);
  }
}
