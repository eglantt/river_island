import * as THREE from 'three';
import { U } from './shaders.js';

// Water effects of the birds (from the bird lab): droplets that fly up and fall back, expanding rings on the
// surface and short-lived foam patches where something hits the water. One pool each, shared by all birds; the
// colour follows the light of the scene (no white sparks at night).
export function createWaterFx(scene, Q) {
  const lite = Q && Q.shadows === 0;           // «Low»: half the droplets
  // ---------- rings and foam: one instanced quad per ring ----------
  const RN = 48;
  const geo = new THREE.PlaneGeometry(2, 2); geo.rotateX(-Math.PI / 2);
  const iA = new THREE.InstancedBufferAttribute(new Float32Array(RN), 1).setUsage(THREE.DynamicDrawUsage);
  const iW = new THREE.InstancedBufferAttribute(new Float32Array(RN), 1).setUsage(THREE.DynamicDrawUsage);
  const iF = new THREE.InstancedBufferAttribute(new Float32Array(RN), 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iA', iA); geo.setAttribute('iW', iW); geo.setAttribute('iF', iF);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uAmb: U.uAmb, uSunCol: U.uSunCol, uSunVis: U.uSunVis },
    vertexShader: `attribute float iA, iW, iF; varying vec2 vUv; varying float vA, vW, vF;
      void main(){ vUv = uv * 2.0 - 1.0; vA = iA; vW = iW; vF = iF; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv; varying float vA, vW, vF; uniform vec3 uAmb, uSunCol; uniform float uSunVis;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ float r = length(vUv);
        float ring = smoothstep(1.0, 1.0 - vW, r) * smoothstep(1.0 - 2.5 * vW, 1.0 - vW, r);
        float foam = vF * smoothstep(1.0, 0.2, r) * (0.55 + 0.45 * h(floor(vUv * 18.0)));
        float a = vA * max(ring, foam); if (a < 0.01) discard;
        vec3 c = clamp(uAmb * 1.25 + uSunCol * uSunVis * 0.55, 0.0, 1.0) * vec3(0.93, 0.97, 1.0);
        gl_FragColor = vec4(c, a); }`,
  });
  const rings = new THREE.InstancedMesh(geo, mat, RN); rings.frustumCulled = false; rings.renderOrder = 3; rings.count = RN; scene.add(rings);
  const R = Array.from({ length: RN }, () => ({ t: 1, life: 1, x: 0, z: 0, r0: 0, r1: 0, a0: 0, foam: 0 }));
  const m4 = new THREE.Matrix4();
  let ri = 0;
  // a ring from radius r0 to r1 over `life` s, alpha a0; foam > 0: a foam patch instead of a thin line
  function ring(x, z, r0, r1, life, a0, foam = 0) {
    const q = R[ri++ % RN]; Object.assign(q, { t: 0, life, x, z, r0, r1, a0, foam, y: 0.004 + (ri % 7) * 0.0004 });
  }
  // ---------- droplets ----------
  const DN = lite ? 260 : 520;
  const dP = new Float32Array(DN * 3).fill(-50), dV = new Float32Array(DN * 3), dL = new Uint8Array(DN);
  const dG = new THREE.BufferGeometry(); dG.setAttribute('position', new THREE.BufferAttribute(dP, 3).setUsage(THREE.DynamicDrawUsage));
  const dM = new THREE.PointsMaterial({ color: 0xf2f8ff, size: 0.03, transparent: true, opacity: 0.9, depthWrite: false });
  const drops = new THREE.Points(dG, dM); drops.frustumCulled = false; drops.renderOrder = 3; scene.add(drops);
  let di = 0, live = 0;
  const rnd = Math.random;
  // n droplets from (x, y, z): speed up `up`, spread `side`, a push along (dx, dz)
  function spray(x, y, z, n, up = 1.4, side = 0.6, dx = 0, dz = 0) {
    if (lite) n = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const j = di++ % DN, a = rnd() * Math.PI * 2, r = side * (0.3 + rnd());
      dP[j * 3] = x + (rnd() - 0.5) * 0.1; dP[j * 3 + 1] = y + 0.01; dP[j * 3 + 2] = z + (rnd() - 0.5) * 0.1;
      dV[j * 3] = Math.cos(a) * r + dx; dV[j * 3 + 1] = up * (0.5 + rnd() * 0.8); dV[j * 3 + 2] = Math.sin(a) * r + dz;
      if (!dL[j]) live++; dL[j] = 1;
    }
  }
  // a splash: droplets, now and then a small foam ring
  function splash(x, z, k, dx = 0, dz = 0) {
    spray(x, 0, z, Math.ceil(9 * k), 1.0 + 0.6 * k, 0.45 + 0.25 * k, dx, dz);
    if (k > 0.6) ring(x, z, 0.04, 0.22 + 0.12 * k, 0.9, 0.45, 0.6);
  }
  function update(dt) {
    // light colour of the droplets
    const a = U.uAmb.value, s = U.uSunCol.value, v = U.uSunVis.value;
    dM.color.setRGB(Math.min(1, a.r * 1.3 + s.r * v * 0.6), Math.min(1, a.g * 1.3 + s.g * v * 0.6), Math.min(1, a.b * 1.3 + s.b * v * 0.6));
    if (live) {
      live = 0;
      for (let j = 0; j < DN; j++) {
        if (!dL[j]) continue;
        dV[j * 3 + 1] -= 9.8 * dt;
        dP[j * 3] += dV[j * 3] * dt; dP[j * 3 + 1] += dV[j * 3 + 1] * dt; dP[j * 3 + 2] += dV[j * 3 + 2] * dt;
        if (dP[j * 3 + 1] < 0) { dL[j] = 0; dP[j * 3 + 1] = -50; } else live++;
      }
      dG.attributes.position.needsUpdate = true;
    }
    drops.visible = live > 0;
    let any = false;
    for (let i = 0; i < RN; i++) {
      const q = R[i];
      if (q.t < 1) { q.t += dt / q.life; }
      if (q.t >= 1) { iA.array[i] = 0; m4.makeScale(0, 0, 0); rings.setMatrixAt(i, m4); continue; }
      any = true;
      const e = 1 - (1 - q.t) * (1 - q.t), r = q.r0 + (q.r1 - q.r0) * e;
      m4.makeScale(r, 1, r).setPosition(q.x, q.y, q.z); rings.setMatrixAt(i, m4);
      iA.array[i] = q.a0 * (1 - q.t) * (1 - q.t); iW.array[i] = q.foam ? 0.2 : 0.035 + 0.03 * (1 - q.t); iF.array[i] = q.foam;
    }
    rings.visible = any;
    rings.instanceMatrix.needsUpdate = true; iA.needsUpdate = true; iW.needsUpdate = true; iF.needsUpdate = true;
  }
  function dispose() { scene.remove(rings, drops); geo.dispose(); mat.dispose(); dG.dispose(); dM.dispose(); }
  return { ring, spray, splash, update, dispose };
}
