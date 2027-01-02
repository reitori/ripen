// Coordinates are in the plane of the trail, with the ground at y=0.
const tau = 2 * Math.PI;
const stride = 68;
const cycle = 1160;
// During stance the boot travels with the trail. On the return the heel lifts first.
function foot(phase) {
  const u = phase % 1;
  if (u < .5) return [stride * (.25 - u), 0, 0];
  const step = (u - .5) * 2;
  const lift = Math.sin(Math.PI * step);
  return [-stride / 4 * Math.cos(Math.PI * step), -9 * lift, .52 * lift * Math.cos(Math.PI * step)];
}

function fox(c, torso, time, walking) {
  const phase = time / cycle % 1;
  const hip = walking ? -46 + 1.5 * Math.cos(2 * tau * phase) : -47;
  const fill = (color, path) => { c.fillStyle = color; c.fill(new Path2D(path)); };
  const stroke = (color, width, ...points) => {
    c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.stroke();
  };
  c.lineCap = c.lineJoin = 'round';
  c.fillStyle = '#46291242'; c.beginPath(); c.ellipse(-9, .4, 30, 2.6, 0, 0, tau); c.fill();

  // Far arm. Plant the pole with the opposite boot, then swing it forward.
  const [tx, ty] = walking ? foot(phase) : [10, 0, 0];
  const tip = 26 + tx;
  const hand = 36 + tx * .47;
  const palm = ty * .35 - Math.sqrt(55 ** 2 - (tip - hand) ** 2);
  const elbow = 15 + tx * .23;
  stroke('#493129', 1.65, tip, ty, hand, palm);
  stroke('#ffe0a2', .55, tip - .6, ty - 5, hand - .6, palm);
  stroke('#283538', 3, hand, palm + 4, hand, palm - 6);
  stroke('#142e32', 13, 5, hip - 27, elbow, hip - 9, hand - 4, palm + 1);
  stroke('#2b5554', 10, 5, hip - 29, elbow, hip - 10, hand - 5, palm);
  stroke('#789080', 2, elbow, hip - 13, hand - 5, palm - 3);
  stroke('#703a24', 6, hand - 3, palm + 1, hand + 1, palm);
  stroke('#f2a261', 4.3, hand - 3, palm - 1, hand + 1, palm - 1);

  // Solve the two equal leg segments to keep the plant foot fixed as the body rises.
  for (const far of [true, false]) {
    const [x, y, roll] = walking ? foot(phase + (far ? .5 : 0)) : [far ? 10 : -8, 0, 0];
    const ankle = y - 6;
    const span = Math.hypot(x, ankle - hip);
    const bend = Math.sqrt(Math.max(0, 21.5 ** 2 - span ** 2 / 4)) / span;
    const kneeX = x / 2 + (ankle - hip) * bend;
    const kneeY = (hip + ankle) / 2 - x * bend;
    const cloth = far ? '#142d35' : '#284a50';
    const light = far ? '#295056' : '#51706b';
    stroke('#14292f', 13, 0, hip, kneeX, kneeY);
    stroke(cloth, 12, -.7, hip, kneeX - .7, kneeY);
    stroke(light, 2.3, -4, hip, kneeX - 4, kneeY - 3);
    stroke('#182e34', 8.8, kneeX, kneeY, x, ankle - 1);
    stroke(cloth, 7.3, kneeX - .5, kneeY, x - .5, ankle - 2);
    stroke(light, 1.6, kneeX - 3.3, kneeY + 1, x - 3, ankle - 5);
    stroke('#0f222878', 1.7, kneeX - 4, kneeY - 4, kneeX + 2, kneeY - 2);
    c.save(); c.translate(x, ankle); c.rotate(roll);
    fill('#663822', 'M-4 -4L3 -5L5 0Q12 1 11 5L-5 5Z');
    fill(far ? '#844723' : '#a85d2c', 'M-4 -4L3 -4L3 0L8 2L0 2L-4 0Z');
    stroke('#c9863c', 3, -3, -5, 3, -5);
    stroke('#ecbb76', 1, -3, -5, 2, -5);
    stroke('#242423', 2.1, -4, 5, 7, 5, 11, 4);
    c.restore();
  }
  c.save(); c.translate(0, hip);
  c.rotate(walking ? .027 * Math.sin(tau * phase) : 0);
  fill('#1c343a', 'M-17 -5L16 -5L9 9L-9 9Z');
  c.drawImage(torso, -65, -69, 114, 76);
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
  // Fine broken strokes soften the meadow edge against the painted hills.
  for (let i = 0; i < width * 28; i++) {
    const x = width * rand(); const y = 28 + rand() * (height - 28);
    c.fillStyle = rand() < .5 ? '#ffe6a82e' : '#192f3121';
    c.fillRect(x, y, 1 + rand() * 2.5, 1 + rand() * (y > 80 ? 4 : .4));
  }
  return cv;
}

export class Walk {
  constructor(canvas) {
    this.canvas = canvas;
    this.torso = new Image();
    this.torso.onload = this.paint;
    this.torso.src = new URL('./fox.png', import.meta.url).href;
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
    c.rotate(-Math.min(.06, .12 * h / w));
    const distance = this.reduce.matches ? 0 : time / cycle * stride;
    for (let x = -Math.ceil(w / scale / 2048) * 1024 - distance % 1024; x < w / scale; x += 1024) c.drawImage(this.strip, x, -53, 1025, this.strip.height);
    if (this.torso.naturalWidth) fox(c, this.torso, time, s.phase === 'focus' && !this.reduce.matches);
    if (moving) this.timer = setTimeout(this.paint, 1000 / 24);
  };
  destroy() {
    clearTimeout(this.timer);
    this.torso.onload = null;
    this.resize.disconnect(); this.visible.disconnect();
    this.reduce.removeEventListener('change', this.paint);
    document.removeEventListener('visibilitychange', this.paint);
  }
}
