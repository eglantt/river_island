import * as THREE from 'three';
import { BF_SPECIES, BF_SIZE, butterflyAtlas, butterflyModel, DF_KINDS, dragonflyWingAtlas, dragonflyModel } from './insects.js';

// a white table for the insect models (screenshots only)
const W = 1600, H = 900;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
document.body.style.margin = 0; document.body.appendChild(renderer.domElement);
const atlasB = butterflyAtlas(), atlasD = dragonflyWingAtlas();

let BG = '#f4f3f0';
function scene0() {
  const s = new THREE.Scene(); s.background = new THREE.Color(BG);
  s.add(new THREE.HemisphereLight('#ffffff', '#d8d4cc', 1.6));
  const d = new THREE.DirectionalLight('#ffffff', 1.8); d.position.set(0.3, 1, 0.5); s.add(d);
  return s;
}
function shot(s, cam) { renderer.render(s, cam); return renderer.domElement.toDataURL('image/jpeg', 0.93); }

window.render = (mode, bg) => {
  BG = bg || '#f4f3f0';
  const s = scene0();
  if (mode === 'bf_top' || mode === 'bf_under') {
    const under = mode === 'bf_under';
    BF_SPECIES.forEach((k, i) => {
      const m = butterflyModel(k, atlasB);
      m.scale.setScalar(0.068 / BF_SIZE[k]); // all drawn at one size here (the real ones differ: the blue is small)
      m.rotation.y = Math.PI / 2;          // head up in the picture
      if (under) m.rotation.x = Math.PI;   // seen from below
      m.position.set((i - 2) * 0.072, 0, 0);
      for (const w of Object.values(m.userData.wings)) w.rotation.x = 0;
      s.add(m);
    });
    const cam = new THREE.OrthographicCamera(-0.19, 0.19, 0.107, -0.107, 0.01, 10); cam.position.set(0, 1, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
    return shot(s, cam);
  }
  if (mode === 'bf_side') {
    BF_SPECIES.forEach((k, i) => {
      const m = butterflyModel(k, atlasB); m.scale.setScalar(0.07 / BF_SIZE[k]);
      const w = m.userData.wings, up = i % 2 ? 1.25 : 0.5; // closed over the back / half open
      w.foreR.rotation.x = -up; w.hindR.rotation.x = -up * 0.95; w.foreL.rotation.x = up; w.hindL.rotation.x = up * 0.95;
      m.rotation.set(0.15, 0.6 + i * 0.35, 0); m.position.set((i - 2) * 0.085, 0, 0); s.add(m);
    });
    const cam = new THREE.PerspectiveCamera(30, W / H, 0.01, 10); cam.position.set(0, 0.11, 0.42); cam.lookAt(0, 0.012, 0);
    return shot(s, cam);
  }
  if (mode === 'df_top') {
    DF_KINDS.forEach((k, i) => {
      const m = dragonflyModel(i, atlasD, 0.07); m.rotation.y = Math.PI / 2; m.position.set((i - 1.5) * 0.125, 0, 0); s.add(m);
    });
    const cam = new THREE.OrthographicCamera(-0.25, 0.25, 0.14, -0.14, 0.01, 10); cam.position.set(0, 1, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0.01);
    return shot(s, cam);
  }
  if (mode === 'df_side') {
    DF_KINDS.forEach((k, i) => {
      const m = dragonflyModel(i, atlasD, 0.07); m.rotation.set(0.2, 0.6 + i * 0.5, 0); m.position.set((i - 1.5) * 0.14, 0, 0);
      m.userData.wings.forEach((w, j) => { w.rotation.x = (j % 2 ? 1 : -1) * (j < 2 ? 0.25 : -0.1); });
      s.add(m);
    });
    const cam = new THREE.PerspectiveCamera(30, W / H, 0.01, 10); cam.position.set(0, 0.15, 0.5); cam.lookAt(0, -0.005, 0);
    return shot(s, cam);
  }
  if (mode === 'atlas') {
    const c = document.createElement('canvas'); c.width = 1280; c.height = 1024; const g = c.getContext('2d');
    g.fillStyle = '#f4f3f0'; g.fillRect(0, 0, 1280, 1024);
    g.drawImage(atlasB.image, 0, 0); g.drawImage(atlasD.image, 0, 512, 1024, 512);
    return c.toDataURL('image/jpeg', 0.93);
  }
};
window.ready = true;
