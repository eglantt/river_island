import { drawFlower, FLOWER_KINDS } from './flowers.js';
// screenshots only: the six flower heads on a background (3 x 2)
window.render = (bg, S = 400) => {
  const c = document.createElement('canvas'); c.width = S * 3; c.height = S * 2; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  FLOWER_KINDS.forEach((k, i) => g.drawImage(drawFlower(k, S), (i % 3) * S, Math.floor(i / 3) * S));
  return c.toDataURL('image/jpeg', 0.93);
};
window.ready = true;
