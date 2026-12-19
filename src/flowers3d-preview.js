import * as THREE from 'three';
import { drawFlower, drawLeaf, FLOWER_KINDS, FLOWER_SIZE, CUP, FLOWER_STEM } from './flowers.js';
// screenshots only (not in the build): the six flowers as models - head, stem, leaves - on white and black; per flower
// the whole plant from the side, the head at 3/4 and the head from above
const tex = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
function headGeo(kind, r) {
  const rings = 14, seg = 64, pos = [], uv = [], idx = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) {
    const t = i / rings, a = j / seg * Math.PI * 2;
    pos.push(Math.cos(a) * t * r, CUP[kind](t) * r, Math.sin(a) * t * r); uv.push(0.5 + 0.5 * t * Math.cos(a), 0.5 - 0.5 * t * Math.sin(a));
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a leaf: a strip bent along its length and a little across, base at the origin, pointing +y
function leafGeo(w, l, bend) {
  const g = new THREE.PlaneGeometry(w, l, 2, 6); g.translate(0, l / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i), t = y / l; p.setZ(i, bend * l * t * t + Math.abs(x) * 0.25); }
  g.computeVertexNormals(); return g;
}
const backDark = (m) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'if (!gl_FrontFacing) outgoingLight *= 0.72;\n#include <opaque_fragment>'); }; return m; };
function flower(kind) {
  const grp = new THREE.Group(), r = FLOWER_SIZE[kind] / 2, H = (FLOWER_STEM[kind][0] + FLOWER_STEM[kind][1]) / 2;
  const green = new THREE.Color(kind === 'cornflower' ? 0x7f9a70 : 0x4f7d32);
  // the stem: a gentle curve; the head on top, tilted a little
  const tilt = kind === 'poppy' ? 0.12 : 0.3;
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.01, H * 0.35, 0.005), new THREE.Vector3(0.02, H * 0.7, -0.004), new THREE.Vector3(0.024 + Math.sin(tilt) * 0.01, H, 0)];
  const stem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, kind === 'cosmos' ? 0.0022 : 0.0017, 6), new THREE.MeshLambertMaterial({ color: green }));
  grp.add(stem);
  const head = new THREE.Group(); head.position.copy(pts[3]); head.rotation.z = -tilt; grp.add(head);
  const hm = new THREE.Mesh(headGeo(kind, r), backDark(new THREE.MeshLambertMaterial({ map: tex(drawFlower(kind, 512)), alphaTest: 0.45, side: THREE.DoubleSide })));
  hm.position.y = r * 0.08; head.add(hm);
  // under the head: the cornflower's scaly green involucre, the poppy's seed capsule standing in the cup, small sepals
  if (kind === 'cornflower') { const inv = new THREE.Mesh(new THREE.SphereGeometry(r * 0.38, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.MeshLambertMaterial({ color: 0x6f8a52 })); inv.scale.y = 1.25; inv.rotation.x = Math.PI; inv.position.y = r * 0.02; head.add(inv); }
  if (kind === 'poppy') {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.12, r * 0.32, 12), new THREE.MeshLambertMaterial({ color: 0x9aa878 })); cap.position.y = r * 0.24; head.add(cap);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.17, r * 0.04, 12), new THREE.MeshLambertMaterial({ color: 0x7c7460 })); lid.position.y = r * 0.42; head.add(lid);
  } else { const cal = new THREE.Mesh(new THREE.ConeGeometry(r * 0.22, r * 0.3, 8), new THREE.MeshLambertMaterial({ color: green })); cal.rotation.x = Math.PI; cal.position.y = -r * 0.1; head.add(cal); }
  // leaves: basal ones round the foot, and on the stem where the species has them
  const lm = backDark(new THREE.MeshLambertMaterial({ map: tex(drawLeaf(kind, 256)), alphaTest: 0.4, side: THREE.DoubleSide }));
  const L = { cosmos: [0.03, 0.09], buttercup: [0.06, 0.06], geranium: [0.08, 0.08], daisy: [0.035, 0.07], cornflower: [0.012, 0.09], poppy: [0.04, 0.11] }[kind];
  const basal = { cosmos: 0, buttercup: 4, geranium: 3, daisy: 5, cornflower: 2, poppy: 4 }[kind], onStem = { cosmos: 5, buttercup: 1, geranium: 2, daisy: 2, cornflower: 4, poppy: 1 }[kind];
  for (let i = 0; i < basal; i++) { const m = new THREE.Mesh(leafGeo(L[0], L[1], 0.35), lm); m.rotation.set(1.05, i / basal * Math.PI * 2 + 0.4, 0, 'YXZ'); grp.add(m); }
  for (let i = 0; i < onStem; i++) {
    const t = 0.25 + i / Math.max(1, onStem) * 0.5, p = new THREE.CatmullRomCurve3(pts).getPoint(t), k = kind === 'buttercup' || kind === 'geranium' ? 0.6 : 0.8;
    const m = new THREE.Mesh(leafGeo(L[0] * k, L[1] * k, 0.25), lm); m.position.copy(p); m.rotation.set(0.75, i * 2.4, 0, 'YXZ'); grp.add(m);
  }
  return { grp, head, r, H };
}
window.render = (bg, W = 300, Hh = 300) => {
  const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(W, Hh); R.outputColorSpace = THREE.SRGBColorSpace;
  const out = document.createElement('canvas'); out.width = W * 6; out.height = Hh * 3; const g = out.getContext('2d');
  FLOWER_KINDS.forEach((kind, col) => {
    const sc = new THREE.Scene(); sc.background = new THREE.Color(bg);
    sc.add(new THREE.HemisphereLight(0xe8f0ff, 0x6a5c48, 1.6)); const dl = new THREE.DirectionalLight(0xfff4e6, 2.2); dl.position.set(-0.4, 1, 0.6); sc.add(dl);
    const f = flower(kind); sc.add(f.grp); f.grp.updateMatrixWorld(true);
    const hp = new THREE.Vector3(); f.head.getWorldPosition(hp);
    const cam = new THREE.PerspectiveCamera(30, W / Hh, 0.002, 10);
    const views = [
      () => { cam.position.set(0.02, f.H * 0.5, f.H * 2.2); cam.lookAt(0.02, f.H * 0.5, 0); },
      () => { const d = f.r * 9; cam.position.set(hp.x + d * 0.6, hp.y + d * 0.55, hp.z + d * 0.6); cam.lookAt(hp.x, hp.y + f.r * 0.15, hp.z); },
      () => { cam.position.set(hp.x, hp.y + f.r * 8.5, hp.z + 0.0001); cam.lookAt(hp); },
    ];
    views.forEach((v, row) => { v(); cam.updateMatrixWorld(); R.render(sc, cam); g.drawImage(R.domElement, col * W, row * Hh); });
  });
  return out.toDataURL('image/jpeg', 0.92);
};
window.ready = true;
