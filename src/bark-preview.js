import { oakBark, poplarBark, willowBark, deadBark, birchBark, birchStrip } from './bark.js';
// screenshots only: the bark tiles side by side, and a birch trunk strip with its foot
window.render = () => {
  const t0 = performance.now();
  const set = [oakBark(), poplarBark(), willowBark(), deadBark()], bir = birchBark();
  const c2 = document.createElement('canvas'); c2.width = 4 * 522 + 512; c2.height = 1024; const g2 = c2.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, c2.width, 1024);
  set.forEach((t, i) => { g2.drawImage(t.col, i * 522, 0); g2.drawImage(t.col, i * 522, 512); });
  g2.drawImage(bir.col, 4 * 522, 0);
  const st = birchStrip(bir, 512, 3072, 900);
  const c3 = document.createElement('canvas'); c3.width = 256; c3.height = 1536; c3.getContext('2d').drawImage(st, 0, 0, 256, 1536);
  return { full: c2.toDataURL('image/jpeg', 0.92), birch: c3.toDataURL('image/jpeg', 0.92), birchfull: st.toDataURL('image/jpeg', 0.92), ms: performance.now() - t0 };
};
window.ready = true;
