// The tomato people: plump, with a soft leaf cap, sparkling eyes and round cheeks. Finished ones are awake
// and pleased, each in its own mood. The ones that were given up are still green, and asleep.
// Colors: body, shade, light, leaf, stem, face, cheek, and `stripes` for a striped one.
const TURN = Math.PI * 2;
const SHAPES = [[1, 1], [1.02, 0.94], [0.96, 1.03]]; // round, squat, tall
const at = (c, x, y, turn, draw) => { c.save(); c.translate(x, y); c.rotate(turn); draw(); c.restore(); };
const oval = (c, x, y, w, h) => { c.beginPath(); c.ellipse(x, y, w, h, 0, 0, TURN); c.fill(); };

function outline(c, r) {
  c.beginPath();
  c.moveTo(0, -r * 0.84);
  c.bezierCurveTo(r * 0.4, -r * 1.02, r, -r * 0.7, r, r * 0.08);
  c.bezierCurveTo(r, r * 0.66, r * 0.56, r * 0.97, 0, r * 0.97);
  c.bezierCurveTo(-r * 0.56, r * 0.97, -r, r * 0.66, -r, r * 0.08);
  c.bezierCurveTo(-r, -r * 0.7, -r * 0.4, -r * 1.02, 0, -r * 0.84);
  c.closePath();
}

function skin(c, r, k) {
  c.save();
  outline(c, r); c.clip();
  const g = c.createRadialGradient(-r * 0.3, -r * 0.42, r * 0.1, 0, 0, r * 1.25);
  g.addColorStop(0, k.light); g.addColorStop(0.42, k.body); g.addColorStop(1, k.shade);
  c.fillStyle = g; c.fillRect(-r * 1.1, -r * 1.1, r * 2.2, r * 2.2);
  if (k.stripes) {
    c.globalAlpha = 0.6; c.strokeStyle = k.stripes; c.lineCap = 'round';
    for (const x of [-0.95, -0.6, -0.22, 0.22, 0.6, 0.95]) { c.lineWidth = r * (0.15 - Math.abs(x) * 0.06); c.beginPath(); c.moveTo(x * r * 0.4, -r * 0.8); c.quadraticCurveTo(x * r * 1.32, -r * 0.1, x * r * 0.62, r * 0.98); c.stroke(); }
    c.globalAlpha = 1;
  }
  c.fillStyle = 'rgba(255,255,255,.55)';
  at(c, -r * 0.62, -r * 0.34, 0.6, () => oval(c, 0, 0, r * 0.08, r * 0.17));
  c.restore();
}

/** Five round leaves that hang over the head, and a stem that bends to one side. */
function cap(c, r, k, flower) {
  at(c, 0, -r * 0.8, 0, () => {
    c.strokeStyle = k.stem; c.lineCap = 'round'; c.lineWidth = r * 0.13;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-r * 0.01, -r * 0.14, -r * 0.13, -r * 0.21); c.stroke();
    c.fillStyle = k.leaf;
    for (const [turn, long] of [[-1.32, 0.62], [1.32, 0.62], [-0.66, 0.5], [0.66, 0.5], [0, 0.38]]) {
      at(c, 0, 0, turn, () => {
        c.beginPath(); c.moveTo(0, -r * 0.09); c.bezierCurveTo(r * 0.2, r * 0.02, r * 0.17, r * long * 0.86, 0, r * long); c.bezierCurveTo(-r * 0.17, r * long * 0.86, -r * 0.2, r * 0.02, 0, -r * 0.09); c.fill();
      });
    }
    if (!flower) return;
    at(c, r * 0.42, -r * 0.02, 0.3, () => {
      c.fillStyle = '#FFD966'; for (let i = 0; i < 5; i++) at(c, 0, 0, (i / 5) * TURN, () => oval(c, 0, -r * 0.13, r * 0.085, r * 0.12));
      c.fillStyle = '#F29B38'; oval(c, 0, 0, r * 0.075, r * 0.075);
    });
  });
}

const EYE = 0.37; const LOOK = 0.14; // how far apart the eyes are, and how low
function eye(c, r, side, how) {
  const x = side * r * EYE; const y = r * LOOK;
  if (how === 'open') {
    oval(c, x, y, r * 0.1, r * 0.13);
    c.save(); c.fillStyle = '#fff'; oval(c, x - r * 0.03, y - r * 0.05, r * 0.042, r * 0.042); oval(c, x + r * 0.035, y + r * 0.045, r * 0.02, r * 0.02); c.restore();
    return;
  }
  c.beginPath();
  if (how === 'glad') c.arc(x, y + r * 0.05, r * 0.11, Math.PI * 1.08, -Math.PI * 0.08); else c.arc(x, y - r * 0.03, r * 0.11, Math.PI * 0.1, Math.PI * 0.9);
  c.stroke();
}
function mouth(c, r, how) {
  const y = r * 0.3;
  if (how === 'open') {
    c.beginPath(); c.moveTo(-r * 0.13, y); c.quadraticCurveTo(0, y + r * 0.03, r * 0.13, y); c.bezierCurveTo(r * 0.13, y + r * 0.24, -r * 0.13, y + r * 0.24, -r * 0.13, y); c.closePath(); c.fill();
    c.save(); c.clip(); c.fillStyle = '#FF8E8E'; oval(c, 0, y + r * 0.19, r * 0.09, r * 0.07); c.restore();
  } else if (how === 'cat') {
    c.beginPath(); c.arc(-r * 0.065, y, r * 0.065, 0, Math.PI); c.stroke(); c.beginPath(); c.arc(r * 0.065, y, r * 0.065, 0, Math.PI); c.stroke();
  } else if (how === 'small') oval(c, 0, y + r * 0.06, r * 0.045, r * 0.055);
  else { c.beginPath(); c.arc(0, y - r * 0.05, r * 0.12, Math.PI * 0.18, Math.PI * 0.82); c.stroke(); }
}

const AWAKE = [['open', 'open', 'smile'], ['glad', 'glad', 'open'], ['open', 'glad', 'smile'], ['open', 'open', 'open', true], ['open', 'open', 'cat'], ['glad', 'glad', 'cat']];
const ASLEEP = [['shut', 'shut', 'small'], ['shut', 'shut', 'smile'], ['shut', 'shut', 'cat']];

export const tomato = {
  faces: (kind) => (kind === 'done' ? AWAKE : ASLEEP).length,
  draw(c, r, k, kind, { face }) {
    const moods = kind === 'done' ? AWAKE : ASLEEP;
    const [left, right, lips, flower] = moods[face % moods.length];
    c.save();
    c.translate(0, r * 0.04); // room for the stem
    c.scale(...SHAPES[face % SHAPES.length]);
    skin(c, r, k);
    cap(c, r, k, flower);
    c.fillStyle = k.cheek;
    oval(c, -r * 0.62, r * 0.36, r * 0.14, r * 0.095); oval(c, r * 0.62, r * 0.36, r * 0.14, r * 0.095);
    c.fillStyle = k.face; c.strokeStyle = k.face; c.lineCap = 'round'; c.lineWidth = Math.max(0.8, r * 0.065);
    eye(c, r, -1, left); eye(c, r, 1, right); mouth(c, r, lips);
    c.restore();
  },
};
