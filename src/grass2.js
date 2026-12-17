// Grass v2 (grass demo, 17.12): the island's meadow as clumps of 3D blades (three kinds: low, main, tall stems with
// seed heads) over a dense carpet of cards (bunches of grass painted by code on a canvas at start: lush, tall with
// seed heads, dry, low clover). Where it is lush or dry, tall or short, thick or bare comes from noise fields over
// the island. The island is cut into square chunks (one instanced mesh per kind and chunk): off-screen chunks are
// culled, and far ones draw fewer instances (each blade has its own random number; the shader sinks the ones past
// the distance threshold into the ground smoothly, no popping).
import * as THREE from 'three';
import { U, patch } from './shaders.js';

export const GRASS2 = {
  // (0.0.82) the defaults are the build chosen on 18.12 (demo a5): the game's «Реализм»
  blades: 80, clump: 10, clumpR: 0.4, low: 0.24, stems: 0, cards: 17.5, cardSize: 1.2, planes: 3, a2c: 1, uc: 1, bump: 0.1,
  cupShare: 0.65, cupPlace: 1, cupTilt: 25, cupSpread: 2.5, cupPetals: 4, trim: 1,
  height: 1, dry: 0.8, field: 1, bare: 0.1,
  root: 0.55, back: 0.6, jitter: 1,
  lodNear: 10, lodFar: 30, lodMin: 0.12, cardNear: 12, cardFar: 55, cardMin: 0.25,
};
const CH = 16; // chunk size, m
// the undercoat's uniforms: shared by the terrain materials once hooked; a rebuild of the grass only swaps the values
const UCU = { tUCt: { value: null }, tUCm: { value: null }, tUCr: { value: null }, uUCb: { value: new THREE.Vector4() }, uUCk: { value: 0 }, uUCn: { value: 0 } };

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
function rng(seed) { let s = seed >>> 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- geometry (unit height: y 0..1, scaled per instance; 'sway' = y^2 for the game's wind) ----------
function bladeGeo(w, segs, tipCol, rootCol, curve) {
  const pos = [], col = [], sw = [], nor = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, ww = w * (1 - t) * 0.5, bend = curve * t * t, c = rootCol.clone().lerp(tipCol, t);
    if (i < segs) { pos.push(-ww, t, bend, ww, t, bend); col.push(c.r, c.g, c.b, c.r, c.g, c.b); sw.push(t * t, t * t); nor.push(0, 1, 0, 0, 1, 0); }
    else { pos.push(0, t, bend); col.push(c.r, c.g, c.b); sw.push(1); nor.push(0, 1, 0); }
  }
  for (let i = 0; i < segs - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const l = (segs - 1) * 2; idx.push(l, l + 1, l + 2);
  return mkGeo(pos, col, sw, nor, idx);
}
// a thin stem with a seed head: a spike of two crossed diamonds on the top fifth
function stemGeo() {
  const pos = [], col = [], sw = [], nor = [], idx = [];
  const g0 = new THREE.Color('#4f6b2c'), g1 = new THREE.Color('#b9b07a'), hd = new THREE.Color('#d9cc98');
  const v = (x, y, z, c) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); sw.push(y * y); nor.push(0, 1, 0); return pos.length / 3 - 1; };
  const S = 4;
  for (let i = 0; i <= S; i++) { const t = (i / S) * 0.82, w = 0.012 * (1 - t * 0.5), c = g0.clone().lerp(g1, t / 0.82); v(-w / 2, t, 0, c); v(w / 2, t, 0, c); }
  for (let i = 0; i < S; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (const ang of [0, Math.PI / 2]) {
    const cx = Math.cos(ang), cz = Math.sin(ang), w = 0.016;
    const b = v(0, 0.8, 0, g1), l = v(-w * cx, 0.9, -w * cz, hd), r = v(w * cx, 0.9, w * cz, hd), t = v(0, 1, 0, hd);
    idx.push(b, r, l, l, r, t);
  }
  return mkGeo(pos, col, sw, nor, idx);
}
// a card: three crossed upright planes (0, 60, 120 deg), two rows high (for the wind's bend), uv over one atlas cell
// (a2) the cross: upright planes crossing at the middle. trim: the planes narrow towards the top (the painted bunch
// leaves the upper corners empty: fewer see-through pixels to test)
function cardGeo(np = 3, trim = 0) {
  const pos = [], col = [], sw = [], nor = [], uv = [], idx = [];
  for (let k = 0; k < np; k++) {
    const a = k * Math.PI / np, cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5, b = pos.length / 3;
    for (let r = 0; r <= 2; r++) {
      const y = r / 2, wk = 1 - trim * 0.2 * y; // the top 20% narrower when trimmed
      for (const s of [-1, 1]) { pos.push(cx * s * wk, y, cz * s * wk); col.push(1, 1, 1); sw.push(y * y); nor.push(0, 1, 0); uv.push(0.5 + s * 0.5 * wk, y); }
    }
    for (let r = 0; r < 2; r++) { const a0 = b + r * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  }
  const g = mkGeo(pos, col, sw, nor, idx); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
// (a2) the cup: petals set round a small circle (spread, in card widths), each leaning outward (tilt) and arching a
// little more at the top, like an opening bud: seen from above they show their faces, not their edges.
// The lean is given for the card's usual proportions (height ~0.7 of the width)
function cupGeo(np = 4, tiltDeg = 25, spread = 0.08, trim = 0) {
  const pos = [], col = [], sw = [], nor = [], uv = [], idx = [];
  const t = Math.tan(tiltDeg * Math.PI / 180) * 0.7, w = 0.62;
  for (let k = 0; k < np; k++) {
    const a = k * 2 * Math.PI / np + 0.3, dx = Math.cos(a), dz = Math.sin(a), tx = -dz, tz = dx, b = pos.length / 3;
    for (let r = 0; r <= 2; r++) {
      const y = r / 2, out = spread + t * y + t * 0.35 * y * y, wk = (1 - trim * 0.2 * y) * (1 + 0.25 * y);
      for (const s of [-1, 1]) { pos.push(dx * out + tx * s * w * 0.5 * wk, y, dz * out + tz * s * w * 0.5 * wk); col.push(1, 1, 1); sw.push(y * y); nor.push(0, 1, 0); uv.push(0.5 + s * 0.5 * Math.min(1, wk), y); }
    }
    for (let r = 0; r < 2; r++) { const a0 = b + r * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  }
  const g = mkGeo(pos, col, sw, nor, idx); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
function mkGeo(pos, col, sw, nor, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx); return g;
}

// ---------- the atlas: 2 x 2 cells of grass bunches painted by code (no image files) ----------
// cell 0 lush green, 1 tall with seed heads, 2 dry, 3 low clover and weeds. Transparent background.
export function makeGrassAtlas(cellPx) {
  const S = cellPx, cv = document.createElement('canvas'); cv.width = S * 4; cv.height = S * 2;
  const g = cv.getContext('2d'), R = rng(90210);
  const hsl = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
  // one blade: a tapered quadratic stroke from its base up, filled with a base-to-tip gradient
  const blade = (ox, oy, x0, len, ang, curve, w0, cb, ct) => {
    const bx = ox + x0, by = oy + S, tx = bx + Math.sin(ang) * len, ty = by - Math.cos(ang) * len;
    const mx = (bx + tx) / 2 + curve * len, my = (by + ty) / 2;
    const N = 10, L = [], Rr = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, x = (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * mx + t * t * tx, y = (1 - t) * (1 - t) * by + 2 * (1 - t) * t * my + t * t * ty;
      const dx = 2 * (1 - t) * (mx - bx) + 2 * t * (tx - mx), dy = 2 * (1 - t) * (my - by) + 2 * t * (ty - my), dl = Math.hypot(dx, dy) || 1;
      const w = w0 * (1 - t * 0.92) * 0.5; L.push([x - dy / dl * w, y + dx / dl * w]); Rr.push([x + dy / dl * w, y - dx / dl * w]);
    }
    const gr = g.createLinearGradient(bx, by, tx, ty); gr.addColorStop(0, cb); gr.addColorStop(1, ct);
    g.fillStyle = gr; g.beginPath(); g.moveTo(L[0][0], L[0][1]);
    for (const p of L) g.lineTo(p[0], p[1]); for (let i = Rr.length - 1; i >= 0; i--) g.lineTo(Rr[i][0], Rr[i][1]);
    g.closePath(); g.fill();
    return [tx, ty];
  };
  const baseX = () => S * (0.5 + (R() + R() + R() - 1.5) * 0.33);
  const cells = [[0, 0], [1, 0], [0, 1], [1, 1]]; // cell c at column c % 2, row (top) 1 - floor(c / 2): uv row floor(c / 2) from the bottom
  const org = (c) => [(c % 4) * S, (1 - Math.floor(c / 4)) * S]; // cell c at column c % 4, row (top) 1 - floor(c / 4)
  // 0: lush green, dark at the back, lighter in front
  { const [ox, oy] = org(0);
    for (let i = 0; i < 80; i++) { const f = i / 80, h = 78 + R() * 22, l = 20 + f * 16 + R() * 6;
      blade(ox, oy, baseX(), S * (0.45 + R() * 0.5), (R() - 0.5) * 0.7, (R() - 0.5) * 0.25, S * (0.016 + R() * 0.02), hsl(h + 10, 45, l * 0.55), hsl(h, 50, l)); } }
  // 1: tall, olive blades and stems with seed heads (spikes and loose panicles)
  { const [ox, oy] = org(1);
    for (let i = 0; i < 46; i++) { const f = i / 46, h = 62 + R() * 26, l = 24 + f * 16 + R() * 6;
      blade(ox, oy, baseX(), S * (0.4 + R() * 0.45), (R() - 0.5) * 0.7, (R() - 0.5) * 0.3, S * (0.014 + R() * 0.016), hsl(h + 15, 40, l * 0.55), hsl(h, 42, l)); }
    for (let i = 0; i < 7; i++) {
      const x0 = baseX(), ang = (R() - 0.5) * 0.45, len = S * (0.78 + R() * 0.2);
      const [tx, ty] = blade(ox, oy, x0, len, ang, (R() - 0.5) * 0.12, S * 0.006, hsl(80, 30, 28), hsl(50, 30, 50));
      const hl = S * (0.12 + R() * 0.08), spike = R() < 0.55;
      // the head: a slim spike of tiny spikelets, or a loose panicle of short hairs with tiny grains
      for (let k = 0; k < 14; k++) {
        const t = k / 13, x = tx - Math.sin(ang) * hl * t, y = ty + Math.cos(ang) * hl * t;
        g.fillStyle = hsl(44 + R() * 10, 28 + R() * 10, 38 + R() * 10);
        if (spike) { g.beginPath(); g.ellipse(x + (k % 2 ? 1 : -1) * S * 0.003, y, S * 0.0032, S * 0.007, ang + (k % 2 ? 0.4 : -0.4), 0, 6.283); g.fill(); }
        else if (k % 2 === 0) { const sx = (k % 4 ? 1 : -1) * S * (0.012 + 0.03 * (1 - t)); g.strokeStyle = hsl(50, 25, 48); g.lineWidth = Math.max(1, S * 0.0025); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + sx * 0.5, y - S * 0.004, x + sx, y - S * 0.018); g.stroke(); g.beginPath(); g.ellipse(x + sx, y - S * 0.018, S * 0.003, S * 0.006, sx > 0 ? 0.5 : -0.5, 0, 6.283); g.fill(); }
      }
    } }
  // 2: dry, straw and brown, a few broken over, green only low down
  { const [ox, oy] = org(2);
    for (let i = 0; i < 70; i++) { const f = i / 70, h = 36 + R() * 16, l = 34 + f * 22 + R() * 8, br = R() < 0.18;
      const x0 = baseX(), len = S * (0.35 + R() * 0.5), ang = (R() - 0.5) * 0.8;
      const [tx, ty] = blade(ox, oy, x0, br ? len * 0.6 : len, ang, (R() - 0.5) * 0.3, S * (0.012 + R() * 0.016), hsl(70, 30, l * 0.5), hsl(h, 38 + R() * 18, l));
      if (br) blade(tx - ox, ty - oy - S, 0, len * 0.35, ang + (R() < 0.5 ? 1.6 : -1.6), 0.1, S * 0.01, hsl(h, 35, l), hsl(h, 40, l + 6));
    } }
  // 3: low clover and weeds among short blades
  { const [ox, oy] = org(3);
    for (let i = 0; i < 34; i++) { const h = 85 + R() * 20, l = 22 + R() * 14; blade(ox, oy, baseX(), S * (0.25 + R() * 0.35), (R() - 0.5) * 0.9, (R() - 0.5) * 0.3, S * (0.014 + R() * 0.012), hsl(h + 10, 40, l * 0.55), hsl(h, 45, l)); }
    for (let i = 0; i < 16; i++) {
      const x0 = baseX(), len = S * (0.18 + R() * 0.3), ang = (R() - 0.5) * 0.9;
      const [tx, ty] = blade(ox, oy, x0, len, ang, (R() - 0.5) * 0.2, S * 0.006, hsl(100, 30, 22), hsl(100, 35, 30));
      const l = 24 + R() * 12, r = S * (0.02 + R() * 0.012);
      for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + (k - 1) * 2.1 + ang; g.fillStyle = hsl(112, 35, l + (k === 1 ? 4 : 0)); g.beginPath(); g.ellipse(tx + Math.cos(a) * r * 0.9, ty + Math.sin(a) * r * 0.9, r, r * 0.8, a, 0, 6.283); g.fill(); }
      if (R() < 0.25) { g.fillStyle = R() < 0.5 ? 'hsl(330,35%,82%)' : 'hsl(60,20%,92%)'; g.beginPath(); g.arc(tx, ty - r * 1.6, r * 0.9, 0, 6.283); g.fill(); }
    } }
  // 4, 5 (a2): fans for the cups: blades spread from the bottom middle (each petal leans outward like them): lush, dry
  for (const [c, dry] of [[4, false], [5, true]]) {
    const [ox, oy] = org(c);
    for (let i = 0; i < 70; i++) {
      const f = i / 70, l = (dry ? 34 : 20) + f * (dry ? 22 : 16) + R() * 6, h = dry ? 36 + R() * 16 : 78 + R() * 22;
      const ang = (R() - 0.5) * 1.5, x0 = S * (0.5 + (R() - 0.5) * 0.18);
      blade(ox, oy, x0, S * (0.4 + R() * 0.52) * (1 - 0.25 * Math.abs(ang)), ang, ang * 0.12 + (R() - 0.5) * 0.15, S * (0.014 + R() * 0.018),
        dry ? hsl(70, 30, l * 0.5) : hsl(h + 10, 45, l * 0.55), dry ? hsl(h, 40 + R() * 15, l) : hsl(h, 50, l));
    }
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true;
  return { tex, canvas: cv };
}

// ---------- the material: the game's grass (wind, gusts, campfire, torch, hidden under the tent) + v2 bits ----------
function grassMat(opts, uni) {
  const m = patch(new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true, side: THREE.DoubleSide }, opts.mat || {})), 'grass', 0.55,
    Object.assign({ GUST: '', NOFLIP: '', HIDECAMP: '', G2: '' }, opts.defs || {}));
  const ob = m.onBeforeCompile;
  m.onBeforeCompile = (sh) => {
    ob(sh);
    sh.uniforms.uGL = opts.lod; sh.uniforms.uGR = uni.uGR; sh.uniforms.uGMoon = uni.uGMoon; sh.uniforms.uGI = uni.uGI;
    sh.vertexShader = 'attribute float aRnd;\nattribute float aCell;\nuniform vec3 uGL, uGR;\nuniform vec2 uGI;\nvarying float vGH;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGH = position.y;
        {
          // far off: thinner (each instance's own threshold, sunk into the ground smoothly)
          vec3 ip_ = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float dc_ = distance(ip_.xz, cameraPosition.xz);
          float th_ = 1.0 - smoothstep(uGL.x, uGL.y, dc_) * (1.0 - uGL.z);
          float kf_ = clamp((th_ - aRnd) / 0.12, 0.0, 1.0);
          if (uGI.y > 0.0) kf_ *= clamp((smoothstep(uGI.x, uGI.y, dc_) - aRnd * 0.85) / 0.15, 0.0, 1.0); // only beyond a distance (the ring demo)
          transformed.y *= kf_; transformed.xz *= mix(0.4, 1.0, kf_);
          // each blade's own small quick tremble over the wind's waves
          float jw_ = uGR.z * (0.25 + uWind) * position.y * position.y * 0.012;
          transformed.x += sin(uTime * (5.0 + aRnd * 4.0) + aRnd * 61.0) * jw_;
          transformed.z += sin(uTime * (4.3 + aRnd * 3.0) + aRnd * 37.0) * jw_;
        }`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        #if defined(G2C) && defined(USE_MAP)
          vMapUv = vMapUv * vec2(0.25, 0.5) + vec2(mod(aCell, 4.0), floor(aCell / 4.0 + 0.01)) * vec2(0.25, 0.5);
        #endif`);
    sh.fragmentShader = 'uniform vec3 uGR;\nuniform vec4 uGMoon;\nvarying float vGH;\n' + sh.fragmentShader
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
        diffuseColor.rgb *= mix(1.0 - uGR.x, 1.0, smoothstep(0.0, 0.4, vGH)); // dark at the roots, in the thick of it`)
      .replace(/#include <opaque_fragment>(?![\s\S]*#include <opaque_fragment>)/, `{
          // against the sun or the moon the upper blades let the light through
          vec3 vd_ = normalize(vWp - cameraPosition);
          float bs_ = pow(max(dot(vd_, uSunDir), 0.0), 4.0) * uSunVis * uSunOcc;
          float bm_ = pow(max(dot(vd_, uGMoon.xyz), 0.0), 4.0) * uGMoon.w;
          outgoingLight += diffuseColor.rgb * (uSunCol * bs_ + vec3(0.55, 0.65, 0.9) * bm_) * uGR.y * smoothstep(0.35, 1.0, vGH);
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => opts.key;
  return m;
}

export function createGrass2(world, Q, scene, P0 = {}) {
  const P = Object.assign({}, GRASS2, P0);
  const { H, N, islandE, trunks, rockList, stoneTop } = world, rockReach = world.rockReach || [];
  const group = new THREE.Group(); group.name = 'grass2'; scene.add(group);
  const uni = { uGR: { value: new THREE.Vector3() }, uGMoon: { value: new THREE.Vector4() }, uGI: { value: new THREE.Vector2(P.cardIn || 0, P.cardIn2 || 0) } };
  const lodB = { value: new THREE.Vector3() }, lodC = { value: new THREE.Vector3() };
  const atlas = makeGrassAtlas(Q.atlas >= 512 ? 512 : 256);
  const matB = grassMat({ key: 'grass2', lod: lodB }, uni);
  // TBOOST (0.0.82): the torch x3.5 on the cards, as on the leaves
  const matC = grassMat({ key: 'grass2c', lod: lodC, defs: { G2C: '', CARD: '', TBOOST: '', TVERT: '' }, mat: { map: atlas.tex, alphaTest: 0.5, alphaToCoverage: !!Q.bloom && P.a2c > 0.5 } }, uni);
  const geoB = bladeGeo(0.04, 4, new THREE.Color('#c3c865'), new THREE.Color('#3d6a26'), 0.1), geoS = stemGeo(), geoC = cardGeo(P.planes >= 3 ? 3 : 2, P.trim), geoU = cupGeo(Math.round(P.cupPetals), P.cupTilt, P.cupSpread / 100 / 0.6, P.trim);
  // (0.0.88) the half-width of each base shape, for hiding round the fire pit by the tuft's edge (HIDECAMP)
  const halfW = (g) => { g.computeBoundingBox(); const b = g.boundingBox; return Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z).toFixed(3); };
  matB.defines.PITK = halfW(geoB); matC.defines.PITK = Math.max(+halfW(geoC), +halfW(geoU)).toFixed(3);
  // (0.0.88) is (x, z) on a stone (its real shape)? cheap reach test first, the shape only near one
  const onStone = (x, z, pad = 0) => rockReach.some(([a, b, rr]) => Math.hypot(a - x, b - z) < rr + pad) && stoneTop(x, z) > H(x, z) + 0.01;
  const cardHalf = +Math.max(+halfW(geoC), +halfW(geoU));

  // ---- the fields: 0..1 over the island ----
  const fields = (x, z) => {
    const s = 1 / Math.max(0.2, P.field), h = H(x, z);
    const a = N.n2(x * 0.035 * s + 11.3, z * 0.035 * s), b = N.n2(x * 0.11 * s, z * 0.11 * s + 7.7), c = N.n2(x * 0.32 * s + 3.1, z * 0.32 * s - 2.4);
    // thick and bare: big soft patches, smaller holes; thinner on the sandy rim
    const dens = cl(0.85 + 0.2 * a + 0.12 * b + 0.08 * c - P.bare * 1.2 * sm(-0.15, -0.45, a + 0.5 * c)) * sm(0.3, 0.55, h);
    // dry: higher ground, the sandy rim, near stones; lush in the low damp hollows
    let rk = 9; for (const [rx, rz, r] of rockList) { const q = Math.hypot(rx - x, rz - z) / r; if (q < rk) rk = q; }
    const dry = cl((0.25 + 0.35 * b + 0.2 * a + 0.45 * sm(1.2, 2.6, h) + 0.35 * sm(0.75, 0.4, h) + 0.25 * sm(2.5, 1.2, rk) - 0.3 * sm(1.1, 0.7, h) * sm(0.45, 0.6, h)) * P.dry);
    const tall = cl(0.9 + 0.3 * a - 0.2 * c + 0.1 * b, 0.35, 1.4) * P.height;
    return { dens, dry, tall, rk, h };
  };
  const okAt = (x, z, mask = false) => {
    if (islandE(x, z) > 0.97) return null;
    const h = H(x, z); if (h < 0.3 + N.n2(x * 0.4, z * 0.4) * 0.1) return null;
    let rk = 9; for (const [rx, rz, r] of rockList) { const q = Math.hypot(rx - x, rz - z) / r; if (q < rk) rk = q; }
    // (0.0.87) by a stone only where the stone really is (its shape), not in a circle round it: an elongated stone left a
    // bare ring along its narrow sides; the circle stays for the logs
    const nearSt = rk < 2.2 && rockReach.some(([a, b, rr]) => Math.hypot(a - x, b - z) < rr + 0.05);
    if (mask) return h; // (0.0.87) the undercoat runs on under the stones (its 25 cm cells left a bare green halo round them)
    if (trunks.some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r * 0.8) || (rk < 0.72 && !nearSt) || ((rk < 1.3 || nearSt) && stoneTop(x, z) > h - 0.02)) return null;
    return h;
  };

  // ---- the island's box ----
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let x = -120; x <= 160; x += 2) for (let z = world.zc0 - 70; z <= world.zc0 + 70; z += 2) if (islandE(x, z) < 1) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const chunks = [];
  const R = rng(4242 + Math.round(P.field * 100));
  const dummy = new THREE.Object3D(), col = new THREE.Color(), q = new THREE.Quaternion(), ax = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let area = 0, nB = 0, nS = 0, nC = 0, nU = 0; const clumps = [];
  const green = () => col.setHSL(0.235 + (R() - 0.5) * 0.05, 0.5, 0.42 + R() * 0.16).multiplyScalar(2.2);
  const straw = () => col.setHSL(0.12 + (R() - 0.5) * 0.04, 0.42, 0.6 + R() * 0.12).multiplyScalar(2.0);
  for (let cx = x0; cx < x1; cx += CH) for (let cz = z0; cz < z1; cz += CH) {
    // the grassy share of the chunk
    let ok = 0; for (let i = 0; i < 64; i++) if (okAt(cx + R() * CH, cz + R() * CH) !== null) ok++;
    if (!ok) continue;
    const A = CH * CH * ok / 64; area += A;
    const lists = { b: [], s: [], c: [], u: [] };
    const tryN = Math.round(A * P.blades / Math.max(1, P.clump) * 1.6);
    for (let t = 0; t < tryN; t++) {
      const x = cx + R() * CH, z = cz + R() * CH, h = okAt(x, z); if (h === null) continue;
      const F = fields(x, z); if (R() > F.dens) continue;
      const nb = Math.max(1, Math.round(P.clump * (0.5 + R()))), rad = P.clumpR * (0.6 + R() * 0.8); clumps.push([x, z, rad]);
      for (let k = 0; k < nb; k++) {
        const a = R() * 6.283, rr = rad * Math.sqrt(R()), bx = x + Math.cos(a) * rr, bz = z + Math.sin(a) * rr;
        if (onStone(bx, bz, 0.05)) continue; // (0.0.88) a blade of the clump's edge on a stone
        const lowB = R() < P.low, hs = (lowB ? 0.1 + R() * 0.12 : 0.24 + R() * 0.32) * F.tall * (1 - 0.35 * rr / Math.max(0.01, rad)) * (0.5 + 0.5 * sm(0.72, 1.25, F.rk));
        // leaning out of the clump's middle
        ax.set(-Math.sin(a), 0, Math.cos(a)); q.setFromAxisAngle(ax, (0.12 + 0.3 * rr / Math.max(0.01, rad)) * (0.6 + R() * 0.6));
        dummy.quaternion.setFromAxisAngle(up, R() * 6.283).premultiply(q);
        dummy.position.set(bx, H(bx, bz) - 0.03, bz); dummy.scale.set(0.8 + R() * 0.6, hs, 1); dummy.updateMatrix();
        const dk = cl(F.dry + (R() - 0.5) * 0.5);
        const c = R() < dk * 0.75 ? straw() : green(); if (dk > 0.3 && c.g > c.r) c.lerp(new THREE.Color(1.15, 1.05, 0.55).multiplyScalar(1.6), (dk - 0.3) * 0.5);
        lists.b.push([dummy.matrix.clone(), c.clone(), R()]);
      }
      // the tall stems with seed heads: more where it is dry and tall
      const sp = P.stems / Math.max(1, P.blades / P.clump) * (0.3 + 1.4 * sm(0.2, 0.8, F.dry * 0.6 + F.tall * 0.5));
      for (let k = 0; k < 4 && R() < sp; k++) {
        const a = R() * 6.283, rr = rad * Math.sqrt(R()), bx = x + Math.cos(a) * rr, bz = z + Math.sin(a) * rr;
        ax.set(R() - 0.5, 0, R() - 0.5).normalize(); q.setFromAxisAngle(ax, R() * 0.22);
        dummy.quaternion.setFromAxisAngle(up, R() * 6.283).premultiply(q);
        dummy.position.set(bx, H(bx, bz) - 0.03, bz); const hs = (0.7 + R() * 0.45) * Math.max(0.6, F.tall); dummy.scale.set(1, hs, 1); dummy.updateMatrix();
        lists.s.push([dummy.matrix.clone(), col.setHSL(0.13 + R() * 0.04, 0.35, 0.45 + R() * 0.15).multiplyScalar(1.2).clone(), R()]);
      }
    }
    // the carpet of cards
    const tryC = Math.round(A * P.cards * 1.5);
    for (let t = 0; t < tryC; t++) {
      const x = cx + R() * CH, z = cz + R() * CH, h = okAt(x, z); if (h === null) continue;
      const F = fields(x, z); if (R() > F.dens * 1.1) continue;
      // which bunch: dry where dry, tall with heads where tall, clover now and then in the lush low parts
      const u = R(); let cell = 0;
      if (u < F.dry * 0.85) cell = 2; else if (u < F.dry * 0.85 + (F.tall - 0.45) * 0.6) cell = 1; else if (R() < 0.18 * (1 - F.dry)) cell = 3;
      const sz = P.cardSize * (0.5 + R() * 0.35), hs = (cell === 3 ? 0.16 : cell === 1 ? 0.55 : 0.4) * (0.75 + R() * 0.5) * (cell === 3 ? 1 : F.tall) * (0.5 + 0.5 * sm(0.72, 1.25, F.rk));
      ax.set(R() - 0.5, 0, R() - 0.5).normalize(); q.setFromAxisAngle(ax, R() * 0.15);
      dummy.quaternion.setFromAxisAngle(up, R() * 6.283).premultiply(q);
      // (0.0.88) a card by a stone: its edge (8 points round it) must not lie on the stone; made smaller till it fits,
      // dropped if not even at half size
      let szF = sz;
      if (rockReach.some(([a, b, rr]) => Math.hypot(a - x, b - z) < rr + sz * cardHalf + 0.05)) {
        const hitsAt = (k) => { for (let j = 0; j < 8; j++) { const aa = j * 0.785, e = szF * cardHalf * k; if (onStone(x + Math.cos(aa) * e, z + Math.sin(aa) * e)) return true; } return false; };
        while (szF > sz * 0.5 && hitsAt(1)) szF *= 0.85;
        if (szF <= sz * 0.5 && hitsAt(1)) continue;
      }
      dummy.position.set(x, H(x, z) - 0.02, z); dummy.scale.set(szF, hs * (0.6 + 0.4 * szF / sz), szF); dummy.updateMatrix();
      const v = (0.85 + R() * 0.3) * 2.2; col.setRGB(v, v, v); if (cell !== 2) col.lerp(new THREE.Color(1.1 * v, 1.0 * v, 0.6 * v), F.dry * 0.5);
      // (a2) a cross or a cup: by chance in the given share, or by the place (tall and dry stand up as crosses, low
      // lush ones and clover spread as cups)
      const pc = P.cupPlace > 0.5 ? cl(P.cupShare * (cell === 3 ? 1.6 : cell === 1 ? 0.35 : cell === 2 ? 0.6 : 1.25) * (1.25 - 0.4 * F.tall)) : P.cupShare;
      if (R() < pc) lists.u.push([dummy.matrix.clone(), col.clone(), R(), cell === 2 ? 5 : 4]);
      else lists.c.push([dummy.matrix.clone(), col.clone(), R(), cell]);
    }
    const mk = (list, geo, mat, cards) => {
      if (!list.length) return null;
      list.sort((p, q2) => p[2] - q2[2]); // nearest-first survivors: the smallest numbers stay farthest
      const m = new THREE.InstancedMesh(geo.clone(), mat, list.length);
      const rnd = new Float32Array(list.length), cel = new Float32Array(list.length);
      list.forEach((it, i) => { m.setMatrixAt(i, it[0]); m.setColorAt(i, it[1]); rnd[i] = it[2]; cel[i] = it[3] || 0; });
      m.geometry.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 1));
      m.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cel, 1));
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere(); m.boundingSphere.radius += 1.5;
      m.receiveShadow = !!Q.shadows; m.castShadow = false; m.userData.n = list.length; m.userData.cards = cards;
      group.add(m); return m;
    };
    const ch = { x: cx + CH / 2, z: cz + CH / 2, b: mk(lists.b, geoB, matB, false), s: mk(lists.s, geoS, matB, false), c: mk(lists.c, geoC, matC, true), u: mk(lists.u, geoU, matC, true) };
    nB += lists.b.length; nS += lists.s.length; nC += lists.c.length + lists.u.length; nU += lists.u.length;
    chunks.push(ch);
  }
  // ---- the undercoat (17.12): the ground under the grass (no more flat 0.5 m triangles seen between the clumps) ----
  // a seamless 1 m tile of a thatch of short strokes (R: the green's shade, G: the straw rank: more strokes turn to
  // straw the drier it is), a mask over the island's box (R: grass here, G: dry) and the dark ground at the clumps'
  // roots (a finer mask); the terrain shader mixes them over its own grass colour (applyUndercoat)
  const uc = P.noUC ? { k: { value: 0 } } : (() => {
    const T = 512, cv = document.createElement('canvas'); cv.width = cv.height = T; const g = cv.getContext('2d');
    g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, T, T);
    const Rt = rng(777);
    for (let i = 0; i < 9000; i++) {
      const x = Rt() * T, y = Rt() * T, L = T * (0.015 + Rt() * 0.035), a = Rt() * Math.PI, lw = Rt() < 0.7 ? 1.2 : 2;
      const r = Math.round(40 + Rt() * 200), gg = Math.round(10 + Rt() * 245), bb = Math.round(150 + Rt() * 105);
      g.strokeStyle = `rgb(${r},${gg},${bb})`; g.lineWidth = lw; g.lineCap = 'round';
      for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) { if (x + ox < -L || x + ox > T + L || y + oy < -L || y + oy > T + L) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * L, y + oy + Math.sin(a) * L); g.stroke(); }
    }
    const tile = new THREE.CanvasTexture(cv); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.colorSpace = THREE.NoColorSpace; tile.anisotropy = 4;
    // the mask: 25 cm cells
    const MW = Math.max(4, Math.ceil((x1 - x0 + CH) / 0.25)), MH = Math.max(4, Math.ceil((z1 - z0 + CH) / 0.25));
    const md = new Uint8Array(MW * MH * 4);
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
      const x = x0 + (i + 0.5) * 0.25, z = z0 + (j + 0.5) * 0.25, h = okAt(x, z, true), o = (j * MW + i) * 4;
      if (h === null) continue;
      const F = fields(x, z); md[o] = Math.round(255 * Math.min(1, 0.35 + F.dens)); md[o + 1] = Math.round(255 * F.dry); md[o + 3] = 255;
    }
    const mask = new THREE.DataTexture(md, MW, MH, THREE.RGBAFormat); mask.magFilter = THREE.LinearFilter; mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;
    // the roots: soft dark blobs at the clumps, 5 cm cells
    const RW = Math.min(4096, Math.ceil((x1 - x0 + CH) / 0.05)), RH = Math.min(4096, Math.ceil((z1 - z0 + CH) / 0.05));
    const rc = document.createElement('canvas'); rc.width = RW; rc.height = RH; const rg = rc.getContext('2d');
    const sx = RW / (x1 - x0 + CH), sz = RH / (z1 - z0 + CH);
    for (const [x, z, r] of clumps) {
      const px = (x - x0) * sx, pz = (z - z0) * sz, pr = Math.max(1.5, (r + 0.06) * sx);
      const gr = rg.createRadialGradient(px, pz, 0, px, pz, pr); gr.addColorStop(0, 'rgba(255,0,0,0.85)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
      rg.fillStyle = gr; rg.beginPath(); rg.arc(px, pz, pr, 0, 6.283); rg.fill();
    }
    const roots = new THREE.CanvasTexture(rc); roots.colorSpace = THREE.NoColorSpace; roots.flipY = false;
    for (const t of [UCU.tUCt.value, UCU.tUCm.value, UCU.tUCr.value]) if (t) t.dispose();
    UCU.tUCt.value = tile; UCU.tUCm.value = mask; UCU.tUCr.value = roots; UCU.uUCb.value.set(x0, z0, x1 - x0 + CH, z1 - z0 + CH); UCU.uUCk.value = P.uc;
    return { k: UCU.uUCk };
  })();
  // the terrain's materials get the undercoat (their own key, so the game's terrain programs are not touched)
  function applyUndercoat(mats) {
    for (const m of mats) {
      if (m.userData.uc) continue; m.userData.uc = true;
      const ob = m.onBeforeCompile, key0 = m.customProgramCacheKey();
      m.onBeforeCompile = (sh) => {
        ob(sh);
        Object.assign(sh.uniforms, UCU);
        sh.fragmentShader = 'uniform sampler2D tUCt, tUCm, tUCr;\nuniform vec4 uUCb;\nuniform float uUCk, uUCn;\n' + sh.fragmentShader.replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
          float ucB_ = 0.0; vec2 ucG_ = vec2(0.0);
          {
            vec2 mu_ = (vWp.xz - uUCb.xy) / uUCb.zw;
            float in_ = step(0.0, mu_.x) * step(mu_.x, 1.0) * step(0.0, mu_.y) * step(mu_.y, 1.0);
            vec4 mk_ = texture2D(tUCm, mu_);
            float pres_ = mk_.r * in_ * uUCk;
            if (pres_ > 0.003) {
              float dry_ = mk_.g, root_ = texture2D(tUCr, mu_).r * in_;
              vec4 t1_ = texture2D(tUCt, vWp.xz), t2_ = texture2D(tUCt, mat2(0.8, -0.6, 0.6, 0.8) * vWp.xz * 0.73 + 0.37);
              float sh_ = (t1_.r + t2_.r) - 1.0, st_ = max(t1_.g, t2_.g * 0.9);
              float m1_ = texture2D(tNoise, vWp.xz * 0.31).r - 0.5, m2_ = texture2D(tNoise, vWp.xz * 0.09 + 0.3).g - 0.5;
              // the grid's own tone per vertex made the flat triangles: towards one grass tone, varied by smooth noise instead
              vec3 base_ = mix(diffuseColor.rgb, vec3(0.117, 0.216, 0.034) * (1.0 + 0.25 * m2_), 0.75);
              vec3 c_ = base_ * (1.0 + 0.8 * sh_) * (1.0 + 0.3 * m2_ + 0.18 * m1_);
              float lb_ = dot(base_, vec3(0.3, 0.59, 0.11));
              vec3 straw_ = vec3(1.35, 1.12, 0.5) * lb_ * 1.6;
              float sk_ = (1.0 - smoothstep(0.0, 0.03, (1.0 - (0.12 + 0.7 * dry_)) - st_)) * step(0.05, st_);
              c_ = mix(c_, straw_ * (0.85 + 0.3 * sh_), sk_ * 0.9);
              c_ = mix(c_, c_ * 0.75 + straw_ * 0.25, dry_ * 0.4);
              c_ *= 1.0 - 0.3 * root_;
              // far off: the average tone only (no shimmering strokes)
              float fd_ = smoothstep(25.0, 60.0, distance(vWp, cameraPosition));
              vec3 avg_ = base_ * (1.0 + 0.1 * m2_) * (1.0 - 0.3 * root_); avg_ = mix(avg_, avg_ * 0.75 + straw_ * 0.25, dry_ * 0.45);
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(c_, avg_, fd_), pres_);
              // (a2) the bump: the strokes' height (B) as a slope, near only
              float e_ = 1.0 / 512.0;
              float b0_ = texture2D(tUCt, vWp.xz).b, bx_ = texture2D(tUCt, vWp.xz + vec2(e_, 0.0)).b, bz_ = texture2D(tUCt, vWp.xz + vec2(0.0, e_)).b;
              ucG_ = vec2(b0_ - bx_, b0_ - bz_) * 6.0; ucB_ = pres_ * uUCn * (1.0 - fd_);
            }
          }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (ucB_ > 0.001) normal = normalize(normal + (viewMatrix * vec4(ucG_.x, 0.0, ucG_.y, 0.0)).xyz * ucB_);`);
      };
      m.customProgramCacheKey = () => key0 + '+uc'; m.needsUpdate = true;
    }
  }
  const layers = { b: true, s: true, c: true };
  const stats = { area, blades: nB, stems: nS, cards: nC, cups: nU, drawn: 0, verts: 0 };
  const vb = geoB.attributes.position.count, vs = geoS.attributes.position.count, vc = geoC.attributes.position.count, vu = geoU.attributes.position.count;
  const fr = new THREE.Frustum(), pm = new THREE.Matrix4();
  function update(cam) {
    uni.uGR.value.set(P.root, P.back, P.jitter); if (!P.noUC) { uc.k.value = P.uc; UCU.uUCn.value = P.bump; } uni.uGI.value.set(P.cardIn || 0, P.cardIn2 || 0);
    const md = U.uMoonDir ? U.uMoonDir.value : null;
    if (md) uni.uGMoon.value.set(md.x, md.y, md.z, (U.uNight ? U.uNight.value : 0) * (U.uMoonVis ? U.uMoonVis.value : 0) * 0.35);
    lodB.value.set(P.lodNear, P.lodFar, P.lodMin); lodC.value.set(P.cardNear, P.cardFar, P.cardMin);
    // per chunk: how many instances survive at its distance (the shader thins the rest smoothly)
    cam.updateMatrixWorld(); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
    let drawn = 0, verts = 0;
    for (const ch of chunks) {
      const d = Math.max(0, Math.hypot(ch.x - cam.position.x, ch.z - cam.position.z) - CH * 0.71);
      for (const [k, near, far, mn, vv] of [['b', P.lodNear, P.lodFar, P.lodMin, vb], ['s', P.lodNear * 1.5, P.lodFar * 1.5, P.lodMin, vs], ['c', P.cardNear, P.cardFar, P.cardMin, vc], ['u', P.cardNear, P.cardFar, P.cardMin, vu]]) {
        const m = ch[k]; if (!m) continue;
        m.visible = !!layers[k === 'u' ? 'c' : k];
        const f = Math.min(1, 1 - sm(near, far, d) * (1 - mn) + 0.12);
        m.count = Math.max(0, Math.ceil(m.userData.n * f));
        if (m.visible && fr.intersectsSphere(m.boundingSphere)) { drawn += m.count; verts += m.count * vv; }
      }
    }
    stats.drawn = drawn; stats.verts = verts;
  }
  function dispose() {
    scene.remove(group);
    group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of [matB, matC]) m.dispose(); for (const g of [geoB, geoS, geoC, geoU]) g.dispose(); atlas.tex.dispose(); if (!P.noUC) uc.k.value = 0; // the terrain keeps the hook; zero = off
  }
  return { group, P, update, dispose, stats, layers, atlas, applyUndercoat, uc, matC, fields, UCU, a2c: (on) => { matC.alphaToCoverage = !!Q.bloom && on; matC.needsUpdate = true; } };
}
