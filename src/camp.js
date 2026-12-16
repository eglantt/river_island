import * as THREE from 'three';
import { TENT, tentGeometries } from './tent.js';
import { firePitGeometry } from './firepit.js';
import { Acc, limbGeo, curveLimbGeo, blobGeo, sm } from './world.js';
import { U, patch } from './shaders.js';
import { rng } from './noise.js';

const C = (h) => new THREE.Color(h);

// Tent (faded dark-green canvas) + campfire with flames, sparks, smoke and fire light.
export function createCamp(world, Q, scene, coarse) {
  const R = rng(4242), { H, N, islandE, trunks } = world, tmp = new THREE.Color();
  // ---- pick a flat open spot on the island ----
  const obst = trunks.concat(world.bushList || [], world.rockList || []);
  let best = null, fb = null; // fb: the roomiest flat spot, if no spot meets every margin
  // tent door faces direction fa; the fire is ~4 m in front of it and ~1.2 m off the tent axis
  // the clearing is chosen by the world right after the trees (bushes and stones keep out of it)
  const WS = world.campSpot;
  const FD = 4.6, FO = WS ? WS.fo : 1.2 * (R() < 0.5 ? -1 : 1);
  const fireAt = (bx, bz, a) => [bx + Math.cos(a) * (WS && WS.fd || FD) - Math.sin(a) * FO, bz + Math.sin(a) * (WS && WS.fd || FD) + Math.cos(a) * FO];
  // the fire keeps away from the trees: out from under the crown (~0.45 of the height) by 1.5 m more,
  // 2 m from bushes, 1 m from logs, stumps and stones; >= 0 when every margin is met
  const trees = trunks.filter((q) => q[4]);
  const fireRoom = (fx, fz, bx, bz) => {
    if (islandE(fx, fz) > 0.8) return -1e9;
    const dTr = Math.min(1e9, ...trees.map((q) => Math.hypot(q[0] - fx, q[1] - fz) - (q[4] * 0.45 + 1.5)));
    const dBu = Math.min(1e9, ...(world.bushList || []).map(([tx, tz, r]) => Math.hypot(tx - fx, tz - fz) - r - 2));
    const dOb = Math.min(1e9, ...trunks.concat(world.rockList || []).map(([tx, tz, r]) => Math.hypot(tx - fx, tz - fz) - r - 1));
    return Math.min(dTr, dBu, dOb) - Math.abs(H(fx, fz) - H(bx, bz)) * 3;
  };
  const bestFire = (bx, bz) => { let fa = 0, fs = -1e9; for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, [fx, fz] = fireAt(bx, bz, a), s = fireRoom(fx, fz, bx, bz); if (s > fs) { fs = s; fa = a; } } return [fa, fs]; };
  for (let t = 0; t < 900 && !WS; t++) {
    const x = (R() * 2 - 1) * world.irx * 0.9, z = world.zc0 + (R() * 2 - 1) * world.irz * 0.9;
    if (islandE(x, z) > 0.62) continue;
    const h = H(x, z); if (h < 0.5) continue;
    let flat = 0; for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1.5, 1.5], [-1.5, -1.5]]) flat += Math.abs(H(x + dx, z + dz) - h);
    if (flat > 1.05) continue; // no more than ~5 degrees of slope
    // clear of trees, stumps and logs (2.8 m), bushes (2.2 m) and every stone, small ones included (1.7 m: none under
    // the floor or the guy lines' pegs); the margins are measured from the edge of the obstacle
    const dist = (l) => Math.min(1e9, ...l.map(([tx, tz, r]) => Math.hypot(tx - x, tz - z) - r));
    const dT = dist(trunks), dB = dist(world.bushList || []), dR = dist(world.rockList || []);
    const clear = Math.min(dT - 2.8, dB - 2.2, dR - 1.7) + 3.2;
    const sp = Math.hypot(world.spawn[0] - x, world.spawn[1] - z);
    const [, fsc] = bestFire(x, z);
    if (!fb || Math.min(clear - 3.2, fsc) > fb.c) fb = { x, z, c: Math.min(clear - 3.2, fsc) };
    if (clear < 3.2 || sp < 3.5 || fsc < 0) continue;
    const score = -flat * 4 + Math.min(clear, 6) * 0.3 - Math.abs(sp - 9) * 0.05 + Math.min(fsc, 3) * 0.2;
    if (!best || score > best.s) best = { x, z, s: score };
  }
  if (WS) best = { x: WS.x, z: WS.z };
  if (!best) best = fb || { x: world.spawn[0] - 4, z: world.spawn[1] };
  const [fa] = WS ? [WS.fa] : bestFire(best.x, best.z), firePos = (a) => fireAt(best.x, best.z, a);
  const tentP = new THREE.Vector3(best.x, H(best.x, best.z), best.z);
  const fp = firePos(fa), fireP = new THREE.Vector3(fp[0], 0, fp[1]); fireP.y = H(fireP.x, fireP.z);
  const yaw = Math.atan2(Math.cos(fa), Math.sin(fa)); // tent local +z (door) -> direction fa
  const group = new THREE.Group(); group.visible = false; scene.add(group);

  // ---- tent (0.0.72): the dome tent of tent.js (after the photo and drawing, 17.12) with the rucksack and the rolled
  // sleeping bag inside; the door on the wide side faces the fire. Built on a flat floor, then every point is lifted to
  // the ground under it (the poles' ends go into the earth). The canvas (outer and inner side together, so they never
  // poke through each other) billows in the middle of the panels only: the corner seams with the sleeves, the door's
  // binding, the bathtub and the top are pinned; poles, sleeves, tapes, the umbrella and the gear do not move ----
  {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), { HX, HZ, H: TH, SKIRT, door: D } = TENT;
    const gl = (x, z) => H(tentP.x + x * cy + z * sy, tentP.z - x * sy + z * cy) - tentP.y; // local ground height
    const sway = (v, kind) => {
      if (kind !== 'canvas' && kind !== 'inner') return 0;
      const y = v.y, ax = Math.abs(v.x), az = Math.abs(v.z);
      let s = sm(SKIRT + 0.02, SKIRT + 0.3, y) * (1 - sm(TH * 0.78, TH * 0.95, y));
      // away from the corner seams (the diagonals in plan), scaled by the section's size at this height
      const c = Math.max(0.15, Math.hypot(ax / HX, az / HZ) / Math.SQRT2);
      s *= sm(0.0, 0.22, Math.abs(ax * HZ - az * HX) / Math.hypot(HX, HZ) / c);
      // away from the door's binding
      if (v.z > 0) { const e = Math.sqrt((v.x / D.a) ** 2 + ((y - D.y0) / (D.yT - D.y0)) ** 2); s *= sm(0.0, 0.25, Math.abs(e - 1)); }
      return s;
    };
    const G = tentGeometries({ sway, groups: { cloth: ['canvas', 'inner'], fixed: ['trim', 'gear', 'cap'] } });
    for (const g of Object.values(G)) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + gl(P.getX(i), P.getZ(i))); g.computeBoundingSphere(); }
    const cloth = new THREE.Mesh(G.cloth, patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'tent', 0.12));
    const fixed = new THREE.Mesh(G.fixed, patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'tentin', 0));
    for (const m of [cloth, fixed]) { m.castShadow = true; m.receiveShadow = true; }
    const tg = new THREE.Group(); tg.add(cloth, fixed);
    tg.position.copy(tentP);
    tg.rotation.y = yaw; // local +z (the door) -> towards the fire
    group.add(tg);
  }

  // ---- fire pit (0.0.72): firepit.js after the reference: a ring of 13 stones (~1.4 m), earth and ash with charcoal,
  // split and round firewood as a teepee, charred where the fire is; every point sits on the visible ground. The coals
  // and the charred undersides (attribute glow) smoulder at night, flickering with the flames, and go out with the fire ----
  const fireG = new THREE.Group(); fireG.position.copy(fireP); group.add(fireG);
  const PITGLOW = { value: 0 }, PITLIT = { value: 0 }; // PITLIT: on phones (no real light) the fire lights its own pit
  {
    const G = world.Hmesh || H, gy = (x, z) => G(fireP.x + x, fireP.z + z) - fireP.y;
    const { geo } = firePitGeometry({ seed: 777, gy });
    const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'pit', 0);
    const pb = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      pb(sh, r); sh.uniforms.uPitGlow = PITGLOW; sh.uniforms.uPitLit = PITLIT;
      sh.vertexShader = 'attribute float glow;\nvarying float vGlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = glow;');
      sh.fragmentShader = 'varying float vGlow;\nuniform float uPitGlow, uPitLit;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '  gl_FragColor.rgb += vec3(1.0, 0.34, 0.07) * vGlow * uPitGlow + vColor * vec3(1.0, 0.55, 0.25) * uPitLit;\n#include <dithering_fragment>');
    };
    // (0.0.74) the pit casts no shadow (as the old one; in the evening sun the teepee laid a long dark smear on the grass
    // that the firelight could not lift) and wins against the ground when far away (its earth is only 2-3 cm up)
    mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -4;
    const m = new THREE.Mesh(geo, mat); m.castShadow = false; m.receiveShadow = true; fireG.add(m);
  }
  const emberMat = new THREE.MeshBasicMaterial({ color: '#ff5a10', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const embers = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 6).scale(1, 0.25, 1), emberMat); embers.position.y = 0.04; fireG.add(embers);

  // ---- flames: crossed quads with a procedural fire shader ----
  const FU = { uFire: { value: 1 }, uFlick: { value: 1 } };
  {
    const pos = [], uv = [], sd = [], idx = [];
    for (let k = 0; k < 5; k++) { // (0.0.72) five tongues, ~1.2 m, over the wider teepee
      const a = k / 5 * Math.PI, c = Math.cos(a), s = Math.sin(a), w = 0.34, h = 1.2, b = pos.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push((u - 0.5) * 2 * w * c, 0.06 + v * h, (u - 0.5) * 2 * w * s); uv.push(u, v); sd.push(k * 0.37 + (k > 2 ? 0.11 : 0)); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('seed', new THREE.Float32BufferAttribute(sd, 1)); g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({}, FU, { uTime: U.uTime, tNoise: U.tNoise, uWind: U.uWind, uWindDir: U.uWindDir, uFireGust: U.uFireGust }),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: /* glsl */`
        attribute float seed; uniform float uFire, uWind, uTime, uFireGust; uniform vec2 uWindDir; varying vec2 vUv; varying float vSeed;
        void main(){
          vUv = uv; vSeed = seed;
          // wind load: grows as the square of the wind, more in the gusts; in a storm the flames lie down to 55-65 deg,
          // lower and longer downwind, and flicker faster
          float L = uWind * uWind * (0.6 + 0.8 * uFireGust) + 0.15 * uWind;
          vec3 p = position; p.y = 0.06 + (p.y - 0.06) * mix(0.3, 1.0, uFire) * (1.0 - 0.45 * min(L, 1.0));
          vec4 w = modelMatrix * vec4(p, 1.0);
          float k = uv.y * uv.y, fs = 1.0 + 2.0 * uWind;
          w.xz += uWindDir * k * (0.12 + 1.1 * L) + vec2(sin(uTime * 7.0 * fs + seed * 9.0), cos(uTime * 6.0 * fs + seed * 5.0)) * k * (0.04 + 0.08 * L);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tNoise; uniform float uTime, uFire, uFlick; varying vec2 vUv; varying float vSeed;
        void main(){
          vec2 p = vUv; float x = (p.x - 0.5) * 2.0;
          float n = texture2D(tNoise, vec2(p.x * 0.55 + vSeed, p.y * 0.7 - uTime * 1.4)).r * 0.6 + texture2D(tNoise, vec2(p.x * 1.3 + vSeed * 2.0, p.y * 1.5 - uTime * 2.6)).g * 0.4;
          float width = 0.95 * (1.0 - p.y) + 0.05;
          float shape = 1.0 - smoothstep(0.2, 1.0, abs(x) / width);
          float f = smoothstep(0.32, 0.72, shape * (1.12 - p.y) + (n - 0.5) * 0.75);
          f *= smoothstep(0.0, 0.06, p.y);
          vec3 c = mix(vec3(0.9, 0.18, 0.02), vec3(1.0, 0.78, 0.32), smoothstep(0.45, 1.0, f + (1.0 - p.y) * 0.25));
          gl_FragColor = vec4(c * f * 2.4 * uFire * uFlick, 1.0);
        }`,
    });
    const flames = new THREE.Mesh(g, mat); flames.renderOrder = 8; flames.frustumCulled = false; fireG.add(flames);
  }

  // ---- sparks & smoke (points) ----
  const SU = { uSmoke: { value: 0.3 }, uSmokeDark: { value: 0 }, uFireLit: { value: 0 } };
  function pts(n, kind) {
    const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seed.set([R(), R(), R(), R()], i * 4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const spark = kind === 'spark';
    const mat = new THREE.ShaderMaterial({
      uniforms: Object.assign({ uBase: { value: fireP } }, FU, SU, { uTime: U.uTime, uWind: U.uWind, uWindDir: U.uWindDir, uFireGust: U.uFireGust, uPx: U.uPx, tNoise: U.tNoise, uAmb: U.uAmb, uSunCol: U.uSunCol, uSunVis: U.uSunVis }),
      transparent: true, depthWrite: false, blending: spark ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
      vertexShader: /* glsl */`
        attribute vec4 seed; uniform vec3 uBase; uniform float uTime, uWind, uFire, uSmoke, uPx, uFireGust; uniform vec2 uWindDir; varying float vA; varying vec4 vS; varying float vH;
        void main(){
          vS = seed; vH = 9.0;
          float L = uWind * uWind * (0.6 + 0.8 * uFireGust) + 0.15 * uWind;
          ${spark ? `
            float life = fract(uTime * (0.45 + seed.x * 0.5) + seed.y);
            vec3 p = uBase + vec3((seed.z - 0.5) * 0.3, 0.15 + life * (1.2 + seed.w * 1.4) * (0.4 + uFire), (seed.w - 0.5) * 0.3);
            p.xz += uWindDir * life * life * (0.3 + 1.5 * uWind + 5.0 * L) + vec2(sin(uTime * 3.0 + seed.x * 20.0), cos(uTime * 2.6 + seed.z * 17.0)) * life * 0.15;
            p.y -= life * life * 0.8 * min(L, 1.0); // a strong wind carries them off low
            vA = (1.0 - life) * step(0.25, uFire) * uFire;
            vec4 mv = viewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(0.035 * uPx / -mv.z, 1.0, 5.0);
          ` : `
            float life = fract(uTime * 0.075 * (0.8 + seed.x * 0.5) + seed.y);
            // calm: a rising column; storm: smoke hugs the ground in a long thin tail, torn into puffs by the gusts
            float hgt = life * (3.2 + seed.w * 2.0) / (1.0 + uWind * 1.2 + 7.0 * L);
            vec3 p = uBase + vec3((seed.z - 0.5) * 0.2, 0.35 + hgt, (seed.w - 0.5) * 0.2); vH = hgt;
            p.xz += uWindDir * (pow(life, 1.4) * (0.6 + uWind * 9.0) + pow(life, 1.1) * 10.0 * L + life * uFireGust * 3.0 * uWind * uWind) + vec2(sin(uTime * 0.4 + seed.x * 9.0), cos(uTime * 0.35 + seed.z * 7.0)) * life * 0.8 * (1.0 - 0.5 * min(L, 1.0));
            float size = (0.35 + life * (1.6 + uSmoke * 1.8)) * (1.0 - 0.35 * min(L, 1.0));
            vA = smoothstep(0.0, 0.08, life) * pow(1.0 - life, 1.3 + 1.5 * L) * uSmoke * (1.0 - 0.35 * min(L, 1.0));
            vec4 mv = viewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(size * uPx / -mv.z, 1.0, 600.0);
          `}
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tNoise; uniform float uSmokeDark, uSunVis, uFireLit; uniform vec3 uAmb, uSunCol; varying float vA; varying vec4 vS; varying float vH;
        void main(){
          vec2 c = gl_PointCoord - 0.5; float r = length(c);
          ${spark ? `
            float g = smoothstep(0.5, 0.0, r);
            gl_FragColor = vec4(vec3(1.0, 0.55, 0.15) * g * vA * 2.0, 1.0);
          ` : `
            float n = texture2D(tNoise, gl_PointCoord * 0.35 + vS.xy).r;
            float a = smoothstep(0.5, 0.1, r) * (0.55 + 0.6 * n) * vA * 0.8;
            vec3 col = mix(vec3(0.78, 0.78, 0.76), vec3(0.42, 0.42, 0.42), uSmokeDark) * (uAmb * 1.25 + uSunCol * uSunVis * 0.35 + 0.04);
            col += vec3(1.0, 0.42, 0.12) * uFireLit * exp(-vH * 1.1) * 0.55; // (0.0.74) lit orange from below by the fire at night
            gl_FragColor = vec4(col, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          `}
        }`,
    });
    const p = new THREE.Points(g, mat); p.frustumCulled = false; p.renderOrder = spark ? 9 : 7; return p;
  }
  const sparks = pts(coarse ? 12 : 26, 'spark'), smoke = pts(Q.smoke, 'smoke');
  group.add(sparks, smoke);

  // ---- fire light: real point light on desktop, painted ground glow on phones ----
  let light = null, glow = null;
  const GU = { uGlow: { value: 0 } };
  if (!coarse) { light = new THREE.PointLight('#ff9a4a', 0, 14, 1.6); light.position.copy(fireP).add(new THREE.Vector3(0, 0.7, 0)); group.add(light); }
  // (0.0.74) the painted ground glow on every device again (on desktop at 35 %, with the point light; 0.0.73 had it on
  // phones only). It hugs the visible ground (1 cm up, 0.33 m mesh) and fades out inside the pit's ring, so it never lies over the
  // stones, the ash and the wood like a haze (it did in 0.0.72: 5 cm up on a 0.67 m mesh)
  {
    const n = 36, S = 12, pos = [], Gm = world.Hmesh || H;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = fireP.x + (i / n - 0.5) * S, z = fireP.z + (j / n - 0.5) * S; pos.push(x, Math.max(Gm(x, z), 0) + 0.01, z); }
    const idx = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    glow = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: Object.assign({ uC: { value: fireP } }, GU), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'uniform vec3 uC; uniform float uGlow; varying vec3 vW; void main(){ float d = length(vW.xz - uC.xz); float f = exp(-d*d*0.09) * smoothstep(0.55, 0.8, d) * uGlow; gl_FragColor = vec4(vec3(1.0,0.42,0.1)*f*0.35, 1.0); }',
    }));
    glow.renderOrder = 4; group.add(glow);
  }

  // ---- fire state ----
  let fire = 1, smokeAmt = 0.25, stormT = 0, out = false, relightT = 0, smolder = 0;
  function update(dt, t, e) {
    if (!group.visible) return;
    if (e.weather === 'storm') stormT += dt; else stormT = Math.max(0, stormT - dt * 0.5);
    let target;
    if (out) {
      target = 0; smolder = Math.max(0, smolder - dt / 150);
      if (e.weather !== 'storm' && e.rain < 0.4) { relightT += dt; if (relightT > 25) { out = false; relightT = 0; } } else relightT = 0;
    } else {
      target = 1 - 0.6 * Math.min(1, e.rain / 0.75) - 0.15 * e.storm;
      if (stormT > 75) { out = true; smolder = 1; }
    }
    fire += (target - fire) * Math.min(1, dt * (target < fire ? 0.12 : 0.05));
    const sTarget = 0.22 + 0.7 * Math.min(1, e.rain / 0.75) * (fire > 0.05 || smolder > 0 ? 1 : 0.3) + 0.45 * smolder;
    smokeAmt += (sTarget - smokeAmt) * Math.min(1, dt * 0.3);
    const wk = 1 + 1.6 * U.uWind.value * U.uWind.value * (0.6 + 0.8 * U.uFireGust.value); // the wind fans and tears the flames
    const flick = Math.max(0.35, 0.82 + (0.1 * Math.sin(t * 11.3 * (1 + U.uWind.value)) + 0.08 * Math.sin(t * 23.7 + 1.3) + 0.06 * Math.sin(t * 5.1)) * wk);
    FU.uFire.value = fire; FU.uFlick.value = flick;
    SU.uSmoke.value = smokeAmt; SU.uSmokeDark.value = Math.min(1, e.rain * 0.5 + smolder * 0.4);
    emberMat.color.setRGB(1, 0.32, 0.06).multiplyScalar((0.25 + 0.75 * Math.max(fire, smolder * 0.35) * flick) * (0.8 + 0.35 * Math.sin(t * 1.7 + 2 * Math.sin(t * 0.6)))); // the coals pulse slowly
    SU.uFireLit.value = Math.max(fire * flick, smolder * 0.2) * e.night;
    U.uFireW.value.set(fireP.x, fireP.y + 0.6, fireP.z, Math.max(fire * flick, smolder * 0.1) * e.night);
    // (0.0.74) by day the fire lights its surroundings at 20 % of the night (0.0.71: 25 %, 0.0.72: 7 %)
    const li = Math.max(fire * flick, smolder * 0.08) * (0.2 + 0.8 * e.night);
    if (light) {
      light.intensity = 5 * li;
      // a living flame: a flare lifts the light and makes it yellower, a lull drops it and makes it redder, so the shadows
      // of the tent and the stones in the firelight breathe
      const k = Math.max(-1, Math.min(1, (flick - 0.82) / 0.25));
      light.position.set(fireP.x + 0.05 * Math.sin(t * 7.3), fireP.y + 0.7 + 0.12 * k, fireP.z + 0.05 * Math.cos(t * 6.1));
      light.color.setRGB(1, 0.6 + 0.08 * k, 0.29 + 0.07 * k);
    }
    GU.uGlow.value = li * (light ? 0.35 : 1);
    // the coals and charred wood smoulder: strong at night, faint by day, and dying slowly when the fire goes out
    PITGLOW.value = Math.max(fire * flick, smolder * 0.5) * (0.12 + 0.88 * e.night) * 1.5;
    PITLIT.value = li * (light ? 0.45 : 0.9);
  }
  function setVisible(v) { group.visible = v; if (!v) U.uFireW.value.w = 0; }
  function dispose() { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); scene.remove(group); }
  return {
    update, setVisible, dispose, fireP, tentP, yaw, halfW: 1.1, halfL: 0.85,
    get state() { return { fire, smoke: smokeAmt, out }; },
    blocks: (x, z) => {
      if (!group.visible) return false;
      const dx = x - tentP.x, dz = z - tentP.z, lx = dx * Math.cos(yaw) - dz * Math.sin(yaw), lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      return (Math.abs(lx) < 1.15 && Math.abs(lz) < 0.92) || Math.hypot(x - fireP.x, z - fireP.z) < 0.75;
    },
  };
}
