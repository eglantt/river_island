import * as THREE from 'three';
import { oakBark, poplarBark, willowBark, deadBark, birchBark, birchDark, spruceBark } from './bark.js';
import { leafGeo } from './foliage.js';
// screenshots only (not in the build): injected into the game page; grows the game's own tree models (world demoKit)
// and photographs them with the new bark on white and black. The birch: every other 1.2 m repeat mirrored left to
// right; near the ground the dark patches grow and merge into the foot (field texture, threshold by height).
const tex = (cv, srgb = true) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
let B = null;
function barks() {
  if (B) return B;
  const o = oakBark(), p = poplarBark(), w = willowBark(), d = deadBark(), b = birchBark(), bd = birchDark();
  const W = 512, fcv = document.createElement('canvas'); fcv.width = W; fcv.height = W * 2; const g = fcv.getContext('2d'), id = g.createImageData(W, W * 2);
  for (let i = 0; i < W * W * 2; i++) { const v = Math.max(0, Math.min(255, b.field[i] * 255)); id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0);
  B = { oak: o, poplar: p, willow: w, dead: d, birch: { col: tex(b.col), dark: tex(bd), field: tex(fcv, false) } };
  for (const k of ['oak', 'poplar', 'willow', 'dead']) B[k] = { col: tex(B[k].col), nrm: tex(B[k].nrm, false) };
  return B;
}
function barkMat(kind) {
  const b = barks();
  if (kind !== 'birch') return new THREE.MeshLambertMaterial({ map: b[kind].col, normalMap: b[kind].nrm, normalScale: new THREE.Vector2(0.8, 0.8) });
  const m = new THREE.MeshLambertMaterial({ map: b.birch.col });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDark = { value: b.birch.dark }; sh.uniforms.uField = { value: b.birch.field };
    sh.vertexShader = 'varying float vH;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.y;');
    sh.fragmentShader = 'uniform sampler2D uDark, uField; varying float vH;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 uv0 = vMapUv * vec2(1.0, 0.5); float rep = floor(uv0.y);
      vec2 uvm = vec2(mod(rep, 2.0) > 0.5 ? -uv0.x : uv0.x, uv0.y);          // every other repeat mirrored
      vec2 gx = dFdx(uv0), gy = dFdy(uv0), gm = vec2(mod(rep, 2.0) > 0.5 ? -1.0 : 1.0, 1.0);
      vec3 cw = textureGrad(map, uvm, gx * gm, gy * gm).rgb, cd = textureGrad(uDark, uv0, gx, gy).rgb;
      float f = textureGrad(uField, uvm, gx * gm, gy * gm).r;
      float thr = 0.56 - 0.4 * smoothstep(1.9, 0.1, vH), e = f - thr, grow = step(0.002, 0.56 - thr);
      float k = smoothstep(-0.004, 0.012, e) * grow, z = smoothstep(-0.09, -0.02, e) * (1.0 - k) * grow;
      vec3 cc = mix(cw, cw * 0.62, z * 0.7); cc = mix(cc, cd, k);
      diffuseColor.rgb *= cc;`);
  };
  return m;
}
const LG = { birch: leafGeo(0.1, 0.045, 'oak'), oak: leafGeo(0.14, 0.055, 'oak'), willow: leafGeo(0.16, 0.038, 'willow'), poplar: leafGeo(0.1, 0.045, 'oak') };
window.treeShots = (kinds, bgs, W, H) => {
  const I = window.__island, R = I.renderer, kit = I.world.demoKit(), out = {};
  const prevSize = R.getSize(new THREE.Vector2()), prevExp = R.toneMappingExposure; R.toneMappingExposure = 1.0;
  for (const kind of kinds) {
    const parts = kit.grow(kind, kind === 'poplar' ? 16 : 0), grp = new THREE.Group();
    for (const p of parts) {
      if (p.leaves) {
        const L = LG[kind] || LG.birch, im = new THREE.InstancedMesh(L, new THREE.MeshLambertMaterial({ vertexColors: !!L.attributes.color, side: THREE.DoubleSide }), p.leaves.length);
        p.leaves.forEach(([m, c], i) => { im.setMatrixAt(i, new THREE.Matrix4().fromArray(m.elements)); im.setColorAt(i, new THREE.Color(c.r, c.g, c.b)); });
        grp.add(im);
      } else if (p.map) grp.add(new THREE.Mesh(p.geo, barkMat(kind)));
      else grp.add(new THREE.Mesh(p.geo, new THREE.MeshLambertMaterial({ vertexColors: true })));
    }
    const box = new THREE.Box3().setFromObject(grp), sz = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    for (const bg of bgs) {
      const sc = new THREE.Scene(); sc.background = new THREE.Color(bg); sc.add(grp);
      sc.add(new THREE.HemisphereLight(0xe4ecff, 0x6a5c48, 1.3)); const dl = new THREE.DirectionalLight(0xfff4e6, 2.4); dl.position.set(-6, 10, 8); sc.add(dl);
      R.setSize(W, H, false);
      const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 500);
      // the whole tree
      const d = Math.max(sz.y / 2 / Math.tan(15 * Math.PI / 180), sz.x / 2 / Math.tan(15 * Math.PI / 180) * H / W) * 1.08;
      cam.position.set(ctr.x, ctr.y, ctr.z + d); cam.lookAt(ctr); R.render(sc, cam);
      out[`${kind}_${bg}_full`] = R.domElement.toDataURL('image/jpeg', 0.92);
      // the lower trunk, close
      cam.fov = 36; cam.position.set(0.4, 1.5, 5.2); cam.lookAt(0, 1.4, 0); cam.updateProjectionMatrix(); R.render(sc, cam);
      out[`${kind}_${bg}_near`] = R.domElement.toDataURL('image/jpeg', 0.92);
      sc.remove(grp);
    }
  }
  R.setSize(prevSize.x, prevSize.y, false); R.toneMappingExposure = prevExp;
  return out;
};

// the spruce: one of the game's forest spruce models (its own instanced trunk and foliage geometry and the game's
// foliage material), the trunk with the new bark; the trunk has no UVs, so here they come from the position (around:
// angle, along: height; 0.6 m a tile, as the island's trees)
window.spruceShots = (bgs, W, H, vi) => {
  const I = window.__island, R = I.renderer, out = {}, cv = spruceBark(), t = tex(cv);
  const set = I.world.meshes.con[Math.min(vi, I.world.meshes.con.length - 1)], tm = set[0], fm = set[1];
  const bm = new THREE.MeshLambertMaterial({ map: t });
  bm.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vOP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
    sh.fragmentShader = 'varying vec3 vOP;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 uvp = vec2(atan(vOP.z, vOP.x) / 6.2832 * 3.0, vOP.y / 0.6);
      if (mod(floor(uvp.y), 2.0) > 0.5) uvp.y = -uvp.y;   // every other repeat mirrored top to bottom (no seam: the same row meets itself)
      diffuseColor.rgb *= textureGrad(map, uvp, vec2(dFdx(uvp.x), abs(dFdx(vOP.y / 0.6))) * step(abs(dFdx(uvp.x)), 1.0), vec2(dFdy(uvp.x), abs(dFdy(vOP.y / 0.6))) * step(abs(dFdy(uvp.x)), 1.0)).rgb;`);
  };
  bm.defines = { USE_UV: '', USE_MAP: '' };
  const mk = (src, mat) => { const m = new src.constructor(src.geometry, mat, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; return m; };
  const grp = new THREE.Group(); grp.add(mk(tm, bm)); grp.add(mk(fm, fm.material));
  const prevSize = R.getSize(new THREE.Vector2()), prevExp = R.toneMappingExposure; R.toneMappingExposure = 1.0;
  tm.geometry.computeBoundingBox(); fm.geometry.computeBoundingBox();
  const box = fm.geometry.boundingBox.clone().union(tm.geometry.boundingBox), sz = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  for (const bg of bgs) {
    const sc = new THREE.Scene(); sc.background = new THREE.Color(bg); sc.add(grp);
    sc.add(new THREE.HemisphereLight(0xe4ecff, 0x6a5c48, 1.3)); const dl = new THREE.DirectionalLight(0xfff4e6, 2.4); dl.position.set(-6, 10, 8); sc.add(dl);
    R.setSize(W, H, false);
    const cam = new THREE.PerspectiveCamera(30, W / H, 0.05, 500);
    const d = Math.max(sz.y / 2 / Math.tan(15 * Math.PI / 180), sz.x / 2 / Math.tan(15 * Math.PI / 180) * H / W) * 1.08;
    cam.position.set(ctr.x, ctr.y, ctr.z + d); cam.lookAt(ctr); R.render(sc, cam); out[`spruce_${bg}_full`] = R.domElement.toDataURL('image/jpeg', 0.92);
    cam.fov = 36; cam.position.set(0.3, 1.5, 4.2); cam.lookAt(0, 1.4, 0); cam.updateProjectionMatrix(); R.render(sc, cam); out[`spruce_${bg}_near`] = R.domElement.toDataURL('image/jpeg', 0.92);
    sc.remove(grp);
  }
  R.setSize(prevSize.x, prevSize.y, false); R.toneMappingExposure = prevExp;
  out.tex = cv.toDataURL('image/jpeg', 0.92);
  return out;
};
