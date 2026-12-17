// Grass v3 (grass demo, 17.12): a ring of 3D blades around the player, as in most games now (Ghost of Tsushima,
// Breath of the Wild). The blades are not laid over the whole island: two fixed grids of slots (a dense near one, a
// coarse far one) ride with the camera, snapped to their own spacing, and the vertex shader puts each slot's blade
// at a fixed spot of the world (the same world cell always gives the same blade), reading where the meadow is thick
// or bare, dry or lush, tall or low and the ground's height from one map of the island. Clumps come from a hashed
// grid of clump centres (the same formula darkens the ground at their roots in the undercoat). Far off the blades
// grow wider, lower and fewer and give way to the undercoat. The grass bends away from the player's feet and slowly
// straightens again (a trail of the last positions).
import * as THREE from 'three';
import { U, patch } from './shaders.js';

export const GRASS3 = {
  blades: 80, clump: 10, clumpR: 0.4, low: 0.3, height: 1, dry: 0.8, field: 1, bare: 0.1,
  rNear: 10, rFar: 25, wFar: 2.4, hFar: 0.75, farMin: 0.2, uc: 1, bump: 0.35,
  root: 0.55, back: 0.6, jitter: 1, trample: 1, trampleR: 0.6,
};
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
function rng(seed) { let s = seed >>> 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// a blade: unit height, the root at 0; normals up (the game's grass light)
function bladeGeo(segs, w, curve) {
  const pos = [], col = [], sw = [], nor = [], idx = [];
  const tip = new THREE.Color('#c3c865'), root = new THREE.Color('#3d6a26');
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, ww = w * (1 - t) * 0.5, bend = curve * t * t, c = root.clone().lerp(tip, t);
    if (i < segs) { pos.push(-ww, t, bend, ww, t, bend); col.push(c.r, c.g, c.b, c.r, c.g, c.b); sw.push(t * t, t * t); nor.push(0, 1, 0, 0, 1, 0); }
    else { pos.push(0, t, bend); col.push(c.r, c.g, c.b); sw.push(1); nor.push(0, 1, 0); }
  }
  for (let i = 0; i < segs - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const l = (segs - 1) * 2; idx.push(l, l + 1, l + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx); return g;
}

// the shared GLSL: hashes and the nearest clump centre (blades and the undercoat's roots use the same)
const G3LIB = `
float g3h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 g3h2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
// (centre xz, distance / its radius, its radius)
vec4 g3clump(vec2 p, float C, float R) {
  vec2 c0 = floor(p / C); float bd = 1e9; vec2 bc = vec2(0.0); float br = R;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = c0 + vec2(float(i), float(j));
    vec2 cc = (c + g3h2(c * 1.37 + 17.0)) * C;
    float r = R * (0.6 + 0.8 * g3h(c + 5.3));
    float d = length(p - cc) / r;
    if (d < bd) { bd = d; bc = cc; br = r; }
  }
  return vec4(bc, bd, br);
}
vec3 g3hsl(float h, float s, float l) {
  vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return l + s * (k - 0.5) * (1.0 - abs(2.0 * l - 1.0));
}`;

export function createGrass3(world, Q, scene, P0 = {}) {
  const P = Object.assign({}, GRASS3, P0);
  const { H, N, islandE, trunks, rockList, stoneTop } = world;
  const group = new THREE.Group(); group.name = 'grass3'; scene.add(group);

  // ---- the island's meadow map (25 cm cells): R thick (0 = no grass), G dry, B tall, A ground height ----
  const fields = (x, z) => {
    const s = 1 / Math.max(0.2, P.field), h = H(x, z);
    const a = N.n2(x * 0.035 * s + 11.3, z * 0.035 * s), b = N.n2(x * 0.11 * s, z * 0.11 * s + 7.7), c = N.n2(x * 0.32 * s + 3.1, z * 0.32 * s - 2.4);
    let rk = 9; for (const [rx, rz, r] of rockList) { const q = Math.hypot(rx - x, rz - z) / r; if (q < rk) rk = q; }
    const dens = cl(0.85 + 0.2 * a + 0.12 * b + 0.08 * c - P.bare * 1.2 * sm(-0.15, -0.45, a + 0.5 * c)) * sm(0.3, 0.55, h);
    const dry = cl((0.25 + 0.35 * b + 0.2 * a + 0.45 * sm(1.2, 2.6, h) + 0.35 * sm(0.75, 0.4, h) + 0.25 * sm(2.5, 1.2, rk) - 0.3 * sm(1.1, 0.7, h) * sm(0.45, 0.6, h)) * P.dry);
    const tall = cl(0.9 + 0.3 * a - 0.2 * c + 0.1 * b, 0.35, 1.4) * (0.5 + 0.5 * sm(0.72, 1.25, rk));
    return { dens, dry, tall, rk, h };
  };
  const okAt = (x, z) => {
    if (islandE(x, z) > 0.97) return null;
    const h = H(x, z); if (h < 0.3 + N.n2(x * 0.4, z * 0.4) * 0.1) return null;
    let rk = 9; for (const [rx, rz, r] of rockList) { const q = Math.hypot(rx - x, rz - z) / r; if (q < rk) rk = q; }
    if (trunks.some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r * 0.8) || rk < 0.72 || (rk < 1.3 && stoneTop(x, z) > h - 0.02)) return null;
    return h;
  };
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let x = -120; x <= 160; x += 2) for (let z = world.zc0 - 70; z <= world.zc0 + 70; z += 2) if (islandE(x, z) < 1) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  x0 -= 2; z0 -= 2; x1 += 2; z1 += 2;
  const CS = 0.25, MW = Math.ceil((x1 - x0) / CS), MH = Math.ceil((z1 - z0) / CS);
  const md = new Uint16Array(MW * MH * 4), hf = THREE.DataUtils.toHalfFloat;
  let area = 0;
  for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
    const x = x0 + (i + 0.5) * CS, z = z0 + (j + 0.5) * CS, o = (j * MW + i) * 4, h = okAt(x, z);
    const F = h === null ? null : fields(x, z);
    md[o] = hf(F ? F.dens : 0); md[o + 1] = hf(F ? F.dry : 0); md[o + 2] = hf(F ? F.tall : 0); md[o + 3] = hf(H(x, z));
    if (F) area += CS * CS;
  }
  const map = new THREE.DataTexture(md, MW, MH, THREE.RGBAFormat, THREE.HalfFloatType);
  map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const box = new THREE.Vector4(x0, z0, x1 - x0, z1 - z0);

  // ---- uniforms ----
  const C = Math.sqrt(P.clump / Math.max(1, P.blades)); // clump spacing: blades per clump / blades per m2
  const uni = {
    tG3m: { value: map }, uG3b: { value: box },
    uG3k: { value: new THREE.Vector4(C, P.clumpR, P.height, P.low) },
    uG3r: { value: new THREE.Vector4(P.rNear, P.rFar, P.wFar, P.hFar) }, uG3f: { value: new THREE.Vector4(P.farMin, P.trample, P.trampleR, 0) },
    uG3T: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -1e4, 0)) },
    uGR: { value: new THREE.Vector3() }, uGMoon: { value: new THREE.Vector4() },
  };
  // the two rings: [spacing, slot radius, blade geometry, far?]
  const keepNear = 0.55; // about how many slots grow a blade
  const sN = Math.sqrt(keepNear / Math.max(5, P.blades)), sF = Math.max(0.16, sN * 2.3);
  const rings = [];
  function ring(s, rIn, rOut, geo, far) {
    const offs = [];
    const n = Math.ceil(rOut / s) + 1;
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const d = Math.hypot(i, j) * s; if (d <= rOut + s && d >= rIn - s * 2) offs.push(i, j); }
    const g = geo.clone(); g.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(offs), 2));
    const mat = makeMat(far, s);
    const m = new THREE.InstancedMesh(g, mat, offs.length / 2);
    m.frustumCulled = false; m.receiveShadow = !!Q.shadows; m.castShadow = false;
    group.add(m); rings.push({ m, s, mat, far });
    return offs.length / 2;
  }
  function makeMat(far, s) {
    const m = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'grass', 0.55, { GUST: '', NOFLIP: '', HIDECAMP: '', G3: '' });
    const ob = m.onBeforeCompile;
    const ringU = { uG3s: { value: new THREE.Vector4(s, 0, 0, far ? 1 : 0) } };
    m.userData.ringU = ringU;
    m.onBeforeCompile = (sh) => {
      ob(sh);
      Object.assign(sh.uniforms, uni, ringU);
      sh.vertexShader = `attribute vec2 aOff;
uniform sampler2D tG3m; uniform vec4 uG3b, uG3k, uG3r, uG3f, uG3s; uniform vec4 uG3T[8]; uniform vec3 uGR;
varying float vGH;
vec3 g3Root; float g3H; vec3 g3Tint; mat3 g3M; float g3On;
${G3LIB}
` + sh.vertexShader
        .replace('#include <color_vertex>', `#include <color_vertex>
          {
            // this slot's world cell (the grid is snapped to the spacing, so a cell keeps its blade as we move)
            float s = uG3s.x;
            vec2 cell = uG3s.yz + aOff;
            vec2 hh = g3h2(cell), hk = g3h2(cell + 41.7);
            vec2 wp = (cell + hh) * s;
            float dc = distance(wp, cameraPosition.xz);
            vec2 mu = (wp - uG3b.xy) / uG3b.zw;
            vec4 mp = texture2D(tG3m, mu);
            float inside = step(0.0, mu.x) * step(mu.x, 1.0) * step(0.0, mu.y) * step(mu.y, 1.0);
            // the ring: the near grid fades out over its last 3 m, the far one fades in there and thins out to the end
            float rN = uG3r.x, rF = uG3r.y, fk = smoothstep(rN, rF, dc);
            float ringK = uG3s.w < 0.5 ? 1.0 - smoothstep(rN - 3.0, rN, dc) : smoothstep(rN - 3.0, rN, dc) * (1.0 - smoothstep(rF - 6.0, rF, dc) * (1.0 - uG3f.x));
            // clumps: thick at the middle, thinner to the rim, a little between them
            vec4 ck = g3clump(wp, uG3k.x, uG3k.y);
            float cd = min(ck.z, 1.5);
            float clumpK = mix(1.0 - smoothstep(0.7, 1.0, cd), 1.0, uG3s.w * 0.6) + 0.15;
            g3On = step(hk.x, mp.r * clumpK * ringK) * inside;
            // the blade: height (lower at the clump's rim; some low ones), lean out of the clump's middle, turned
            float low = step(hk.y, uG3k.w);
            float hgt = (low > 0.5 ? 0.1 + hh.x * 0.12 : 0.24 + hh.y * 0.32) * mp.b * uG3k.z * (1.0 - 0.35 * min(cd, 1.0)) * mix(1.0, uG3r.w, fk);
            float wid = mix(1.0, uG3r.z, fk) * (0.8 + 0.6 * hk.x) * (uG3s.w > 0.5 ? 1.6 : 1.0);
            vec2 rad = wp - ck.xy; float rl = length(rad); rad = rl > 1e-4 ? rad / rl : vec2(1.0, 0.0);
            float lean = (0.12 + 0.3 * min(cd, 1.0)) * (0.6 + 0.6 * hh.x);
            // the player's feet: bend away, then straighten slowly (a trail of the last positions)
            vec2 tb = vec2(0.0); float tk = 0.0;
            for (int i = 0; i < 8; i++) {
              vec4 T = uG3T[i]; vec2 dv = wp - T.xy; float dl = length(dv);
              float k = (1.0 - smoothstep(uG3f.z * 0.3, uG3f.z, dl)) * T.w;
              if (k > tk) { tk = k; tb = dl > 1e-4 ? dv / dl : vec2(1.0, 0.0); }
            }
            tk *= uG3f.y;
            vec2 ld = normalize(rad * lean + tb * tk * 1.3 + vec2(1e-4));
            float la = min(1.35, lean + tk * 1.3);
            float yaw = hk.x * 6.2832, cy = cos(yaw), sy = sin(yaw);
            mat3 Ry = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
            vec3 ax = vec3(ld.y, 0.0, -ld.x); float ca = cos(la), sa = sin(la);
            // rotation about ax by la (Rodrigues), tilting "up" toward ld
            mat3 Kx = mat3(0.0, ax.z, -ax.y, -ax.z, 0.0, ax.x, ax.y, -ax.x, 0.0);
            mat3 Rl = mat3(1.0) + sa * Kx + (1.0 - ca) * Kx * Kx;
            g3M = Rl * Ry * mat3(wid, 0.0, 0.0, 0.0, hgt, 0.0, 0.0, 0.0, hgt);
            g3Root = vec3(wp.x, mp.a - 0.03, wp.y); g3H = hgt;
            // colour: green, or straw where it is dry (a share of the blades), a little yellower with the dryness
            float dk = clamp(mp.g + (hh.y - 0.5) * 0.5, 0.0, 1.0);
            vec3 green = g3hsl(0.235 + (hk.y - 0.5) * 0.05, 0.5, 0.42 + hh.x * 0.16) * 2.2;
            vec3 straw = g3hsl(0.12 + (hk.x - 0.5) * 0.04, 0.42, 0.6 + hk.y * 0.12) * 2.0;
            vec3 tint = step(hk.y, dk * 0.75) > 0.5 ? straw : mix(green, vec3(1.15, 1.05, 0.55) * 1.6, max(0.0, dk - 0.3) * 0.5);
            #ifdef USE_COLOR
              vColor.rgb *= tint;
            #endif
          }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGH = position.y;
          transformed = g3On > 0.5 ? g3Root + g3M * position : vec3(g3Root.x, -50.0, g3Root.z);
          if (g3On > 0.5) {
            float jw = uGR.z * (0.25 + uWind) * position.y * position.y * 0.012 * g3H * 2.5;
            transformed.x += sin(uTime * 5.3 + g3Root.x * 37.0) * jw; transformed.z += sin(uTime * 4.4 + g3Root.z * 29.0) * jw;
          }`)
        .replace('vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n  float Hs = WH * length(instanceMatrix[1].xyz);', 'vec3 root = g3Root;\n  float Hs = WH * max(g3H, 0.01);')
        .replace('vec2 o = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;', 'vec2 o = g3Root.xz;');
      sh.fragmentShader = 'uniform vec3 uGR;\nuniform vec4 uGMoon;\nvarying float vGH;\n' + sh.fragmentShader
        .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
          diffuseColor.rgb *= mix(1.0 - uGR.x, 1.0, smoothstep(0.0, 0.4, vGH));`)
        .replace(/#include <opaque_fragment>(?![\s\S]*#include <opaque_fragment>)/, `{
            vec3 vd_ = normalize(vWp - cameraPosition);
            float bs_ = pow(max(dot(vd_, uSunDir), 0.0), 4.0) * uSunVis * uSunOcc;
            float bm_ = pow(max(dot(vd_, uGMoon.xyz), 0.0), 4.0) * uGMoon.w;
            outgoingLight += diffuseColor.rgb * (uSunCol * bs_ + vec3(0.55, 0.65, 0.9) * bm_) * uGR.y * smoothstep(0.35, 1.0, vGH);
          }
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'grass3' + (far ? 'f' : 'n');
    return m;
  }
  const slotsN = ring(sN, 0, P.rNear + 0.5, bladeGeo(4, 0.04, 0.1), false);
  const slotsF = ring(sF, P.rNear - 3, P.rFar + 0.5, bladeGeo(2, 0.04, 0.06), true);

  // ---- the undercoat: the thatch tile, the meadow map, the clumps' roots from the same formula ----
  const tile = (() => {
    const T = 512, cv = document.createElement('canvas'); cv.width = cv.height = T; const g = cv.getContext('2d');
    g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, T, T);
    const Rt = rng(777);
    for (let i = 0; i < 9000; i++) {
      const x = Rt() * T, y = Rt() * T, L = T * (0.015 + Rt() * 0.035), a = Rt() * Math.PI, lw = Rt() < 0.7 ? 1.2 : 2;
      const r = Math.round(40 + Rt() * 200), gg = Math.round(10 + Rt() * 245), bb = Math.round(150 + Rt() * 105);
      g.strokeStyle = `rgb(${r},${gg},${bb})`; g.lineWidth = lw; g.lineCap = 'round';
      for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) { if (x + ox < -L || x + ox > T + L || y + oy < -L || y + oy > T + L) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * L, y + oy + Math.sin(a) * L); g.stroke(); }
    }
    // B: the strokes' height (for the bump); soften it a little
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
    return t;
  })();
  const ucU = { tUCt: { value: tile }, uUCk: { value: P.uc }, uUCn: { value: P.bump } };
  function applyUndercoat(mats) {
    for (const m of mats) {
      if (m.userData.uc3) continue; m.userData.uc3 = true;
      const ob = m.onBeforeCompile, key0 = m.customProgramCacheKey();
      m.onBeforeCompile = (sh) => {
        ob(sh);
        Object.assign(sh.uniforms, ucU, { tG3m: uni.tG3m, uG3b: uni.uG3b, uG3k: uni.uG3k });
        sh.fragmentShader = `uniform sampler2D tUCt, tG3m;\nuniform vec4 uG3b, uG3k;\nuniform float uUCk, uUCn;\n${G3LIB}\n` + sh.fragmentShader
          .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
          float ucB_ = 0.0; vec2 ucG_ = vec2(0.0);
          {
            vec2 mu_ = (vWp.xz - uG3b.xy) / uG3b.zw;
            float in_ = step(0.0, mu_.x) * step(mu_.x, 1.0) * step(0.0, mu_.y) * step(mu_.y, 1.0);
            vec4 mk_ = texture2D(tG3m, mu_);
            float pres_ = clamp(mk_.r * 3.0, 0.0, 1.0) * in_ * uUCk;
            if (pres_ > 0.003) {
              float dry_ = mk_.g;
              vec4 ck_ = g3clump(vWp.xz, uG3k.x, uG3k.y);
              float root_ = (1.0 - smoothstep(0.2, 0.75, ck_.z)) * mk_.r;
              vec4 t1_ = texture2D(tUCt, vWp.xz), t2_ = texture2D(tUCt, mat2(0.8, -0.6, 0.6, 0.8) * vWp.xz * 0.73 + 0.37);
              float sh_ = (t1_.r + t2_.r) - 1.0, st_ = max(t1_.g, t2_.g * 0.9);
              float m1_ = texture2D(tNoise, vWp.xz * 0.31).r - 0.5, m2_ = texture2D(tNoise, vWp.xz * 0.09 + 0.3).g - 0.5;
              // the grid's own tone per vertex made flat triangles: towards one grass tone, varied by smooth noise
              vec3 base_ = mix(diffuseColor.rgb, vec3(0.117, 0.216, 0.034) * (1.0 + 0.25 * m2_), 0.75);
              vec3 c_ = base_ * (1.0 + 0.8 * sh_) * (1.0 + 0.3 * m2_ + 0.18 * m1_);
              float lb_ = dot(base_, vec3(0.3, 0.59, 0.11));
              vec3 straw_ = vec3(1.35, 1.12, 0.5) * lb_ * 1.6;
              float sk_ = (1.0 - smoothstep(0.0, 0.03, (1.0 - (0.12 + 0.7 * dry_)) - st_)) * step(0.05, st_);
              c_ = mix(c_, straw_ * (0.85 + 0.3 * sh_), sk_ * 0.9);
              c_ = mix(c_, c_ * 0.75 + straw_ * 0.25, dry_ * 0.4);
              c_ *= 1.0 - 0.32 * root_;
              float fd_ = smoothstep(25.0, 60.0, distance(vWp, cameraPosition));
              vec3 avg_ = base_ * (1.0 + 0.1 * m2_) * (1.0 - 0.32 * root_); avg_ = mix(avg_, avg_ * 0.75 + straw_ * 0.25, dry_ * 0.45);
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(c_, avg_, fd_), pres_);
              // the bump: the strokes' height (B) as a slope, near only
              float e_ = 1.0 / 512.0;
              float b0_ = texture2D(tUCt, vWp.xz).b, bx_ = texture2D(tUCt, vWp.xz + vec2(e_, 0.0)).b, bz_ = texture2D(tUCt, vWp.xz + vec2(0.0, e_)).b;
              ucG_ = vec2(b0_ - bx_, b0_ - bz_) * 6.0; ucB_ = pres_ * uUCn * (1.0 - fd_);
            }
          }`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (ucB_ > 0.001) normal = normalize(normal + (viewMatrix * vec4(ucG_.x, 0.0, ucG_.y, 0.0)).xyz * ucB_);`);
      };
      m.customProgramCacheKey = () => key0 + '+uc3'; m.needsUpdate = true;
    }
  }

  // ---- per frame ----
  const trail = []; let trailT = 0, lastP = null;
  const stats = { area, slotsN, slotsF, sN, sF, verts: 0 };
  const vN = rings[0].m.geometry.attributes.position.count, vF = rings[1].m.geometry.attributes.position.count;
  function update(cam, dt, walking) {
    uni.uG3k.value.set(Math.sqrt(P.clump / Math.max(1, P.blades)), P.clumpR, P.height, P.low);
    uni.uG3r.value.set(P.rNear, P.rFar, P.wFar, P.hFar); uni.uG3f.value.set(P.farMin, P.trample, P.trampleR, 0);
    uni.uGR.value.set(P.root, P.back, P.jitter); ucU.uUCk.value = P.uc; ucU.uUCn.value = P.bump;
    const md2 = U.uMoonDir ? U.uMoonDir.value : null;
    if (md2) uni.uGMoon.value.set(md2.x, md2.y, md2.z, (U.uNight ? U.uNight.value : 0) * (U.uMoonVis ? U.uMoonVis.value : 0) * 0.35);
    for (const r of rings) r.mat.userData.ringU.uG3s.value.set(r.s, Math.floor(cam.position.x / r.s), Math.floor(cam.position.z / r.s), r.far ? 1 : 0);
    // the feet: a trail of positions (every 0.2 s), each fading out over ~4 s
    const fx = cam.position.x, fz = cam.position.z, gh = H(fx, fz);
    const onFoot = walking && cam.position.y - gh < 2.2;
    trailT += dt;
    if (onFoot && (trailT > 0.2 || !lastP || Math.hypot(fx - lastP[0], fz - lastP[1]) > 0.25)) { trail.unshift([fx, fz, 0]); trailT = 0; lastP = [fx, fz]; if (trail.length > 7) trail.pop(); }
    for (const t of trail) t[2] += dt;
    const T = uni.uG3T.value;
    T[0].set(fx, fz, 0, onFoot ? 1 : 0);
    for (let i = 1; i < 8; i++) { const t = trail[i - 1]; if (t) T[i].set(t[0], t[1], 0, Math.max(0, 1 - t[2] / 4)); else T[i].set(0, 0, 0, 0); }
    stats.verts = slotsN * vN + slotsF * vF;
  }
  function dispose() {
    scene.remove(group);
    for (const r of rings) { r.m.geometry.dispose(); r.mat.dispose(); }
    map.dispose(); tile.dispose(); ucU.uUCk.value = 0;
  }
  return { group, P, update, dispose, stats, applyUndercoat, fields, rings };
}
