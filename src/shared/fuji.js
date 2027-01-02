// Both timers use the same print. Each moving detail is a small window onto
// that print, so it keeps its original brushwork and stays aligned on resize.
export function fujiMotion() {
  const box = document.createElement('div');
  box.className = 'fuji-motion';
  box.setAttribute('aria-hidden', 'true');
  for (const detail of ['bough', 'boat', 'wake', 'water', 'sunlight', 'petal', 'petal', 'petal', 'petal']) {
    const layer = document.createElement('span');
    layer.className = detail;
    box.append(layer);
  }
  return box;
}
