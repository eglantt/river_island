import * as THREE from 'three';
import { U } from './shaders.js';

// The hand torch (0.0.78; tuned in flashlight-demo.html, 17.12): a cold-white LED beam held in the right hand at the
// chest, following the look with a little lag. A three.js spot light that always exists (switching it on or off only
// changes its strength: no shader rebuild, no hitch) with a beam pattern drawn by code (a bright centre, a lighter
// ring, a soft edge, a faint spill), its own shadows (drawn only while it is on), a glint and a spot on the water (the
// water shader, U.uFlashP / D / C), raindrops glittering in the beam (the rain shader) and, in fog and rain, a soft
// cone of light in the air.
export const TORCH = { power: 60, angle: 19.5, soft: 0.45, ring: 0.55, spill: 0.3, kelvin: 6500, range: 80, lag: 0.5, shadows: 1, shadowQ: 1, decay: 1.0 };
// (0.0.80) decay: how the light weakens with distance. 2 is the physical inverse square (0.0.78-79): fine in the 12 m demo
// room, but the far bank (30-45 m from the island) got 1/100-1/300 of the light at 2-3 m and showed nothing. 1.2 is
// 1.0 (chosen on the 0.0.80 shots: the far bank) is closer to how the eye sees a torch at night; the strength is set so that at 2.5 m it is the same as before (DREF)
const DREF = 2.5;

export function kelvinColor(K, out) {
  const t = K / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  return out.setRGB(Math.min(255, Math.max(0, r)) / 255, Math.min(255, Math.max(0, g)) / 255, Math.min(255, Math.max(0, b)) / 255, THREE.SRGBColorSpace);
}

export function createFlashlight(scene, opts = {}) {
  const P = Object.assign({}, TORCH, opts.params || {});
  // the beam's pattern
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const beam = new THREE.CanvasTexture(cv); let beamKey = '';
  const drawBeam = () => {
    const x = cv.getContext('2d'), im = x.createImageData(S, S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const r = Math.hypot(i + 0.5 - S / 2, j + 0.5 - S / 2) / (S / 2);
      const core = Math.exp(-r * r * 9), ring = P.ring * 0.5 * Math.exp(-Math.pow((r - 0.62) / 0.09, 2)), body = 0.55 * (1 - Math.min(1, r / 0.8)) ** 0.7;
      const v = Math.min(1, Math.max(core + ring + body, P.spill * (1 - Math.min(1, r))));
      const k = (i + j * S) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = Math.round(v * 255); im.data[k + 3] = 255;
    }
    x.putImageData(im, 0, 0); beam.needsUpdate = true;
  };
  const spot = new THREE.SpotLight(0xffffff, 0, P.range, P.angle * Math.PI / 180, P.soft, 2);
  spot.map = beam; spot.castShadow = !!opts.shadows; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.02; spot.shadow.camera.near = 0.15;
  spot.shadow.autoUpdate = false; spot.shadow.intensity = 0;
  scene.add(spot, spot.target);
  // the cone in the air (fog, rain): an open cone from the lens, additive, soft at its sides and fading with distance;
  // drawn behind walls and things like any surface (depth test), never writing depth
  const coneU = { uDec: { value: 2 }, uK: { value: 0 }, uCol: { value: new THREE.Color() }, uLen: { value: 25 } };
  const cg = new THREE.ConeGeometry(1, 1, 40, 12, true); cg.translate(0, -0.5, 0); cg.rotateX(Math.PI / 2); // apex at the origin, opening along -z
  const cone = new THREE.Mesh(cg, new THREE.ShaderMaterial({
    uniforms: coneU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying float vZ; varying vec3 vN, vV; void main(){ vZ = -position.z; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uK, uLen, uDec; uniform vec3 uCol; varying float vZ; varying vec3 vN, vV;
      void main(){
        float face = pow(abs(dot(normalize(vN), normalize(vV))), 1.0); // fades to nothing at the rim seen edge-on: no hard sides
        float along = vZ; // 0 at the lens .. 1 at the far end
        float k = uK * face * smoothstep(0.0, 0.15, along) * pow(1.0 - along, 2.0) / (0.4 + along * uLen * 0.12);
        // (0.0.80) brighter further out by the square root of how much the softer falloff (uDec) lifts the light itself
        float x = max(along * uLen, 0.5);
        k *= sqrt((1.0 + x * x) / (1.0 + pow(x, uDec)) * (1.0 + pow(2.5, uDec)) / 7.25);
        gl_FragColor = vec4(uCol * k, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  cone.frustumCulled = false; cone.renderOrder = 5; cone.visible = false; scene.add(cone);

  const dir = new THREE.Vector3(0, 0, -1), look = new THREE.Vector3(), hand = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  let level = 0; // 0..1: a quick fade in / out (no pop)
  function update(dt, cam, on, env = {}) {
    Object.assign(P, env.params || {});
    const bk = P.ring + ',' + P.spill; if (bk !== beamKey) { beamKey = bk; drawBeam(); }
    level += ((on ? 1 : 0) - level) * Math.min(1, dt * 18); if (level < 0.002 && !on) level = 0;
    // the hand and the beam
    look.set(0, 0, -1).applyQuaternion(cam.quaternion);
    dir.lerp(look, P.lag > 0 ? 1 - Math.exp(-dt * (2 + (1 - P.lag) * 30)) : 1).normalize();
    if (!on && level === 0) dir.copy(look);
    hand.set(0.28, -0.32, -0.15).applyQuaternion(cam.quaternion).add(cam.position);
    spot.position.copy(hand); spot.target.position.copy(hand).add(dir); spot.target.updateMatrixWorld();
    spot.decay = P.decay; spot.intensity = P.power * level * Math.pow(DREF, P.decay - 2); spot.distance = P.range; spot.angle = P.angle * Math.PI / 180; spot.penumbra = P.soft; kelvinColor(P.kelvin, spot.color);
    const q = [512, 1024, 2048][P.shadowQ | 0] || 1024;
    if (spot.shadow.mapSize.x !== q) { spot.shadow.mapSize.set(q, q); if (spot.shadow.map) { spot.shadow.map.dispose(); spot.shadow.map = null; } }
    const sh = spot.castShadow && level > 0 && P.shadows > 0.5;
    spot.shadow.autoUpdate = sh; spot.shadow.intensity = sh ? 1 : 0; // off: the old map is not drawn and not used
    // the water and the rain shaders
    const ca = Math.cos(spot.angle), ci = Math.cos(spot.angle * (1 - P.soft));
    U.uFlashP.value.set(hand.x, hand.y, hand.z, P.power * 0.02 * level);
    // the same falloff for the water, the raindrops and the cone: f(d) = K.y / (1 + d^K.x), equal to the old 1 / (1 + d^2) at DREF
    U.uFlashK.value.set(P.decay, (1 + Math.pow(DREF, P.decay)) / (1 + DREF * DREF)); U.uFlashD.value.set(dir.x, dir.y, dir.z, ca); U.uFlashC.value.set(spot.color.r, spot.color.g, spot.color.b, ci);
    // the cone in the air: fog (a short fog distance) and rain make it
    const fogK = 1 - THREE.MathUtils.smoothstep(U.uFogFar.value, 90, 900), rainK = Math.min(1, U.uRain.value * 1.2);
    const k = Math.max(fogK, rainK * 0.55) * level * P.power / 60;
    cone.visible = k > 0.003;
    if (cone.visible) {
      const L = Math.min(P.range, 8 + 30 * (1 - fogK * 0.7)), rad = Math.tan(spot.angle * 0.9) * L;
      cone.position.copy(hand); tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir); cone.quaternion.copy(tmpQ); cone.scale.set(rad, rad, L);
      coneU.uK.value = k * 0.06; coneU.uLen.value = L; coneU.uDec.value = P.decay; coneU.uCol.value.copy(spot.color);
    }
  }
  function dispose() { scene.remove(spot, spot.target, cone); beam.dispose(); cg.dispose(); cone.material.dispose(); if (spot.shadow.map) spot.shadow.map.dispose(); U.uFlashP.value.w = 0; }
  return { spot, cone, P, update, dispose, get level() { return level; }, dir, hand };
}
