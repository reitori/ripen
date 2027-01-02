// Both timers use the same print. Each moving detail is a small window onto
// that print, so it keeps its original brushwork and stays aligned on resize.
export function fujiMotion() {
  const box = document.createElement('div');
  box.className = 'fuji-motion';
  box.setAttribute('aria-hidden', 'true');
  const add = (detail) => {
    const layer = document.createElement('span');
    layer.className = detail;
    box.append(layer);
    return layer;
  };
  add('bough');
  add('boat');
  add('wake');
  // Perspective makes the ripples wider toward the viewer. Offset the phases
  // so that the crest travels down the lake instead of sliding it as one piece.
  for (const [i, top] of [90.6, 91.5, 92.7, 94.2, 96, 98.1].entries()) {
    const band = add('wave');
    band.style.setProperty('--y', top + 'cqh');
    band.style.height = (1.25 + i * .3) + '%';
    band.style.setProperty('--drift', (.25 + i * .13) + 'cqw');
    band.style.animationDelay = (-4.8 + i * .71) + 's';
  }
  add('water');
  add('sunlight');
  for (let i = 0; i < 7; i++) add('petal');
  return box;
}
