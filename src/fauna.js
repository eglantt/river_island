import * as THREE from 'three';
import { rng } from './noise.js';
import { flockWingGeo } from './gull.js';
import { patch, U } from './shaders.js';
import { BF_SPECIES, BF_SIZE, BF_TINT, butterflyAtlas, bfWingGeo, bfBodyGeo, DF_KINDS, dfWingMaterial, dragonflyWingAtlas, dfWingGeo, dragonflyBody } from './insects.js';

const V = THREE.Vector3;
const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _l = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V(), _p = new V();

export function createFauna(world, Q, scene) {
  const R = rng(777), { H, islandE, flowerPts, reedPts, irx, irz, zc0, mz } = world;
  const group = new THREE.Group(); scene.add(group);
  // (0.0.91) the tent (from the camp's uniforms: centre, turn, ground height; its shape narrows upward, 1.1 m high):
  // butterflies pick no point in it and are pushed out of it if their way runs through
  const tentLocal = (p, pad) => {
    if (U.uCampOn.value < 0.5) return null;
    const A = U.uCampA.value, B = U.uCampB.value, dx = p.x - A.x, dz = p.z - A.y;
    const lx = dx * B.x - dz * B.y, lz = dx * B.y + dz * B.x, y = p.y - U.uTentY.value;
    const u = Math.min(1, Math.max(0, y / 1.15)), cc = Math.pow(Math.max(0, 1 - Math.pow(u, 1.8)), 0.6), hx = 1.0 * cc + pad, hz = 0.75 * cc + pad, top = 1.15 + pad;
    return (y < top && Math.abs(lx) < hx && Math.abs(lz) < hz) ? { lx, lz, y, hx, hz, top } : null;
  };
  const tentPush = (p, pad) => {
    const t = tentLocal(p, pad); if (!t) return false;
    const A = U.uCampA.value, B = U.uCampB.value; let { lx, lz } = t;
    const px = t.hx - Math.abs(lx), pz = t.hz - Math.abs(lz), py = t.top - t.y;
    if (py < Math.min(px, pz)) p.y = U.uTentY.value + t.top; else if (px < pz) lx = Math.sign(lx || 1) * t.hx; else lz = Math.sign(lz || 1) * t.hz;
    p.x = A.x + lx * B.x + lz * B.y; p.z = A.y - lx * B.y + lz * B.x;
    return true;
  };
  const randAir = (lo, hi) => {
    for (let t = 0; t < 60; t++) { const x = (R() * 2 - 1) * irx, z = zc0 + (R() * 2 - 1) * irz; if (islandE(x, z) < 0.9) { const v = new V(x, H(x, z) + lo + R() * (hi - lo), z); if (!tentLocal(v, 0.3)) return v; } }
    return new V(0, 2, zc0);
  };
  // ---------- butterflies ----------
  const NB = Q.bf;
  // (0.0.94) drawn by code in insects.js: 5 species of our parts (brimstone, cabbage white, peacock, small tortoiseshell,
  // common blue), the wing outline traced from the user's silhouette, upper and under sides; fore and hind wings beat a
  // little apart. One instanced mesh per wing (fore/hind, right/left: the left built mirrored, no negative scales) and
  // one for the bodies (greys tinted per species); the species' column of the atlas comes per instance (aSp)
  const bfMat = new THREE.MeshLambertMaterial({ map: butterflyAtlas(), alphaTest: 0.5, side: THREE.FrontSide });
  bfMat.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute float aSp;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv.x += aSp * 0.2;'); };
  bfMat.customProgramCacheKey = () => 'bfwing';
  const bfSp = new Float32Array(NB);
  const bfWingMeshes = [['fore', 1], ['fore', -1], ['hind', 1], ['hind', -1]].map(([part, side]) => {
    const g = bfWingGeo(part, side); g.setAttribute('aSp', new THREE.InstancedBufferAttribute(bfSp, 1));
    const m = new THREE.InstancedMesh(g, bfMat, NB); m.frustumCulled = false; group.add(m); return { m, fore: part === 'fore', side };
  });
  const bBody = new THREE.InstancedMesh(bfBodyGeo(), new THREE.MeshLambertMaterial({ vertexColors: true }), NB); bBody.frustumCulled = false; bBody.name = 'bfBody'; group.add(bBody);
  const bf = [];
  for (let i = 0; i < NB; i++) {
    const sp = i % BF_SPECIES.length, k = BF_SPECIES[sp]; bfSp[i] = sp; bBody.setColorAt(i, new THREE.Color(BF_TINT[k]));
    // the cell size (m): the wing reaches 195 px of 256; a fifth over the real size, so they read at a distance
    const S = BF_SIZE[k] * 1.2 * (0.9 + R() * 0.2) / 2 * 256 / 195;
    bf.push({ p: randAir(0.4, 1.5), v: new V(), tgt: randAir(0.4, 1.5), rest: 0, s: 0, ph: R() * 10, S, flower: false, yaw: 0 });
  }

  // ---------- dragonflies ----------
  const ND = Q.df;
  // (0.0.94) the models of insects.js: big eyes, thorax, a 10-segment abdomen; four kinds (blue, red, green, olive), their
  // wings with the vein net drawn by code (clear, amber at the base, brown bands, smoky). A body mesh per kind, two wing
  // meshes (fore, hind; both sides, the left mirrored - double-sided, so the mirror does no harm); the kind's row of the
  // wing atlas per instance (aKind)
  const LD = 0.07, dKind = new Float32Array(ND);
  const dwMat = dfWingMaterial(dragonflyWingAtlas()); // (0.0.95) lit, milky white
  dwMat.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute float aKind;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv.y -= aKind * 0.25;'); };
  dwMat.customProgramCacheKey = () => 'dfwing';
  // (0.0.96) four wing meshes: fore/hind x right/left, the left built mirrored (no negative scales: see dfWingGeo)
  const dWingM = [[true, 1], [true, -1], [false, 1], [false, -1]].map(([fore, side]) => { const g = dfWingGeo(fore, side); g.setAttribute('aKind', new THREE.InstancedBufferAttribute(dKind, 1)); const m = new THREE.InstancedMesh(g, dwMat, ND); m.frustumCulled = false; m.name = 'dfWing'; group.add(m); return m; });
  const dBodyM = DF_KINDS.map((_, k) => { const src = dragonflyBody(k, 1), n = Math.max(1, Math.ceil((ND - k) / DF_KINDS.length)); const m = new THREE.InstancedMesh(src.geometry, src.material, n); m.frustumCulled = false; m.name = 'dfBody'; for (let j = 0; j < n; j++) m.setMatrixAt(j, new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4)); group.add(m); return m; });
  const df = [];
  const waterSpot = () => {
    for (let t = 0; t < 80; t++) {
      const x = (R() * 2 - 1) * irx * 1.9, z = zc0 + (R() * 2 - 1) * irz * 2.4;
      const h = H(x, z); if (h < -0.1 && h > -2.2) return new V(x, 0.35 + R() * 1.1, z);
    }
    return reedPts.length ? reedPts[Math.floor(R() * reedPts.length)].clone() : new V(irx, 1, zc0);
  };
  for (let i = 0; i < ND; i++) { dKind[i] = i % DF_KINDS.length; df.push({ p: waterSpot(), v: new V(), tgt: waterSpot(), hover: R() * 2, s: 0, yaw: R() * 6, ph: R() * 10 }); }

  // ---------- birds / bats ----------
  const NBird = 14;
  const bg = flockWingGeo();
  const birdMat = new THREE.MeshBasicMaterial({ color: '#25242a', side: THREE.DoubleSide });
  // (0.0.80) bats get a lit material (the torch from either side, the wing lit through a little warm; the campfire): a
  // grey-brown membrane that shows in the beam, a dark silhouette elsewhere. The day birds keep the flat one (shapes
  // against the sky)
  const batMat = patch(new THREE.MeshLambertMaterial({ color: '#3a3029', side: THREE.DoubleSide }), 'bat', 0, { BAT: '' });
  const birds = new THREE.InstancedMesh(bg, birdMat, NBird * 2); birds.frustumCulled = false; group.add(birds);
  // (the gulls themselves live in gulls.js)
  const bd = Array.from({ length: NBird }, (_, i) => ({ off: new V((R() - 0.5) * 26, (R() - 0.5) * 8, (R() - 0.5) * 26), ph: R() * 10, p: new V(), prev: new V() }));

  // ---------- fish ----------
  // a roach-sized fish (~36 cm): spindle body, dark back, silver flanks, white belly; forked tail, dorsal, pectoral,
  // pelvic and anal fins; the rear of the body with the tail is a separate piece that beats side to side
  const fish = new THREE.Group(), fishTail = new THREE.Group(); fish.visible = false; group.add(fish);
  {
    const L = 0.36, cut = 0.38; // body runs x = -L/2 (tail) .. +L/2 (snout); the tail piece is the rear `cut` share
    const prof = (t) => { // t 0 = tail end .. 1 = snout: half height, half width, centre height
      const hh = 0.006 + 0.05 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.02)), 0.75) * (t < 0.2 ? 0.55 + 2.25 * t : 1);
      return [hh, hh * 0.48, 0.004 * Math.sin(Math.PI * t)];
    };
    const cBack = new THREE.Color('#3b4a40'), cSide = new THREE.Color('#b9c2c4'), cBelly = new THREE.Color('#eef0ea'), cFin = new THREE.Color('#9a6a4a'), cTailC = new THREE.Color('#5a5f58');
    const bodyPart = (t0, t1, xOff) => {
      const NR = 10, NS = 12, pos = [], col = [], idx = [];
      for (let i = 0; i <= NR; i++) {
        const t = t0 + (t1 - t0) * i / NR, [hh, hw, cy] = prof(t), x = -L / 2 + t * L - xOff;
        for (let j = 0; j <= NS; j++) {
          const a = j / NS * Math.PI * 2, cy2 = Math.cos(a), sz = Math.sin(a);
          pos.push(x, cy + cy2 * hh, sz * hw);
          const c = cy2 > 0.35 ? cBack.clone().lerp(cSide, Math.max(0, (0.75 - cy2) / 0.4)) : cy2 > -0.5 ? cSide : cSide.clone().lerp(cBelly, Math.min(1, (-0.5 - cy2) / 0.3));
          if (t > 0.86 && Math.abs(sz) > 0.4 && cy2 > 0.0 && cy2 < 0.5) c.lerp(new THREE.Color('#141414'), t > 0.885 && t < 0.905 ? 0.9 : 0); // the eye
          col.push(c.r, c.g, c.b);
        }
      }
      for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) { const a = i * (NS + 1) + j, b = a + NS + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    const finGeo = (pts, c) => { const pos = [], col = []; for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) { pos.push(...p); col.push(c.r, c.g, c.b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g; };
    const bodyM = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x777777 });
    const finM = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const xc = -L / 2 + cut * L; // the joint
    fish.add(new THREE.Mesh(bodyPart(cut - 0.02, 1, 0), bodyM));
    fishTail.position.set(xc, 0, 0); fish.add(fishTail);
    fishTail.add(new THREE.Mesh(bodyPart(0, cut, xc), bodyM));
    const tx = -L / 2 - xc; // tail end in the tail piece's frame
    fishTail.add(new THREE.Mesh(finGeo([[tx + 0.01, 0, 0], [tx - 0.035, 0.05, 0], [tx - 0.075, 0.07, 0], [tx - 0.045, 0.012, 0], [tx - 0.03, 0, 0], [tx - 0.045, -0.012, 0], [tx - 0.075, -0.065, 0], [tx - 0.035, -0.045, 0]], cTailC), finM));
    const dx0 = -L / 2 + 0.5 * L, [hd] = prof(0.5);
    fish.add(new THREE.Mesh(finGeo([[dx0 + 0.03, hd - 0.004, 0], [dx0 + 0.01, hd + 0.045, 0], [dx0 - 0.035, hd + 0.005, 0], [dx0 - 0.03, hd - 0.004, 0]], cTailC), finM)); // dorsal
    const ax0 = -L / 2 + 0.3 * L, [ha] = prof(0.3);
    fishTail.add(new THREE.Mesh(finGeo([[ax0 - xc + 0.02, -ha + 0.004, 0], [ax0 - xc - 0.005, -ha - 0.03, 0], [ax0 - xc - 0.03, -ha + 0.002, 0]], cFin), finM)); // anal
    for (const sd of [-1, 1]) {
      const px0 = -L / 2 + 0.78 * L, [hp, wp] = prof(0.78), qx = -L / 2 + 0.52 * L, [hq, wq] = prof(0.52);
      fish.add(new THREE.Mesh(finGeo([[px0, -hp * 0.55, sd * wp * 0.8], [px0 - 0.045, -hp * 0.75, sd * (wp + 0.03)], [px0 - 0.035, -hp * 0.85, sd * wp * 0.6]], cFin), finM)); // pectoral
      fish.add(new THREE.Mesh(finGeo([[qx, -hq * 0.85, sd * wq * 0.5], [qx - 0.04, -hq - 0.02, sd * (wq * 0.5 + 0.02)], [qx - 0.03, -hq * 0.95, sd * wq * 0.3]], cFin), finM)); // pelvic
    }
  }
  let fishT = 6 + R() * 8, jump = null;

  const tmpV = new V(), tmpW = new V();
  function pickB(b, pf) {
    b.flower = R() < pf && flowerPts.length > 0;
    if (b.flower) { let f = null; for (let k = 0; k < 8 && !f; k++) { const q = flowerPts[Math.floor(R() * flowerPts.length)]; if (!tentLocal(q, 0.3)) f = q; } if (f) b.tgt.copy(f); else { b.flower = false; b.tgt.copy(randAir(0.5, 2.2)); } }
    else b.tgt.copy(randAir(0.5, 2.2));
  }
  function setWing(mesh, idx, pos, yaw, pitch, side, flap, scale, offX = 0, width = 1) {
    _e.set(0, yaw, pitch, 'YZX'); _q.setFromEuler(_e);
    _m.compose(pos, _q, _s.set(1, 1, 1));
    _l.makeRotationX(side > 0 ? -flap : flap); _l.setPosition(offX, 0, 0);
    _m.multiply(_l); _m.multiply(_l.makeScale(scale * width, scale, scale * side));
    mesh.setMatrixAt(idx, _m);
  }

  function update(dt, t, env) {
    const cam = env.cam;
    // butterflies
    for (let i = 0; i < NB; i++) {
      const b = bf[i], want = i < NB * env.bfly;
      if (want && b.s <= 0) { b.p.copy(randAir(0.3, 1.2)); b.tgt.copy(randAir(0.4, 1.6)); }
      b.s = Math.min(1, Math.max(0, b.s + (want ? dt * 0.6 : -dt * 0.5)));
      let flap, flapH;
      if (b.rest > 0) {
        b.rest -= dt; b.v.multiplyScalar(0.8);
        // resting: wings closed over the back, now and then opened slowly
        flap = flapH = 1.45 + (Math.sin(t * 0.9 + b.ph) > 0.6 ? -1.1 : 0.05 * Math.sin(t * 2 + b.ph));
        if (b.rest <= 0 || !want) { b.rest = 0; pickB(b, 0.6); }
      } else {
        if (!want) b.tgt.set(b.p.x + 3, b.p.y + 6, b.p.z);
        tmpV.subVectors(b.tgt, b.p); const d = tmpV.length();
        tmpV.normalize().multiplyScalar(1.15).add(tmpW.set(Math.sin(t * 3.1 + b.ph) * 0.9, Math.sin(t * 4.3 + b.ph * 2) * 0.7, Math.cos(t * 2.7 + b.ph) * 0.9));
        b.v.lerp(tmpV, Math.min(1, dt * 3)); b.p.addScaledVector(b.v, dt);
        const g = H(b.p.x, b.p.z); if (b.p.y < Math.max(g, 0) + 0.12) b.p.y = Math.max(g, 0) + 0.12;
        if (tentPush(b.p, 0.25)) b.v.multiplyScalar(0.5); // (0.0.91) round the tent, not through it
        // a beat from a little below level to nearly closed above the back; the hind wings a touch behind
        flap = -0.35 + 1.75 * (0.5 + 0.5 * Math.sin(t * 15 + b.ph)); flapH = -0.3 + 1.6 * (0.5 + 0.5 * Math.sin(t * 15 + b.ph - 0.35));
        if (d < 0.14) {
          if (b.flower && want) { b.rest = 2 + R() * 5; b.p.copy(b.tgt); }
          else pickB(b, 0.55);
        }
      }
      const yaw = b.rest > 0 ? b.yaw : (b.yaw = Math.atan2(-b.v.z, b.v.x));
      const sc = b.S * b.s + 1e-5;
      _e.set(0, yaw, 0); _q.setFromEuler(_e); _m.compose(b.p, _q, _s.set(sc, sc, sc)); bBody.setMatrixAt(i, _m);
      for (const w of bfWingMeshes) { _l.makeRotationX(-w.side * (w.fore ? flap : flapH)); _p.copy(b.p); w.m.setMatrixAt(i, _l.premultiply(_m)); }
    }
    for (const w of bfWingMeshes) w.m.instanceMatrix.needsUpdate = true; bBody.instanceMatrix.needsUpdate = true;

    // dragonflies
    for (let i = 0; i < ND; i++) {
      const d = df[i], want = i < ND * env.dfly;
      if (want && d.s <= 0) d.p.copy(waterSpot());
      d.s = Math.min(1, Math.max(0, d.s + (want ? dt * 0.8 : -dt * 0.6)));
      if (d.hover > 0) {
        d.hover -= dt;
        d.p.y += Math.sin(t * 7 + d.ph) * 0.002; d.p.x += Math.sin(t * 5.3 + d.ph) * 0.0015;
        if (d.hover <= 0) {
          if (!want) d.tgt.set(d.p.x, d.p.y + 8, d.p.z + 6);
          else if (R() < 0.13 && cam) { tmpV.set(Math.cos(env.yaw), 0, -Math.sin(env.yaw)); d.tgt.copy(cam).addScaledVector(tmpV, 1.5 + R()).add(new V((R() - 0.5) * 0.8, -0.3 - R() * 0.3, (R() - 0.5) * 0.8)); }
          else d.tgt.copy(waterSpot());
        }
      } else {
        tmpV.subVectors(d.tgt, d.p); const dist = tmpV.length();
        const sp = Math.min(6.5, dist * 4 + 0.5);
        d.v.lerp(tmpV.normalize().multiplyScalar(sp), Math.min(1, dt * 6)); d.p.addScaledVector(d.v, dt);
        d.yaw = Math.atan2(-d.v.z, d.v.x);
        if (dist < 0.08) { d.hover = 0.5 + R() * 2.4; if (cam && d.p.distanceTo(cam) < 3) d.hover += 1.5; d.v.set(0, 0, 0); }
      }
      const sc = LD * d.s + 1e-5;
      _e.set(0, d.yaw, 0); _q.setFromEuler(_e); _m.compose(d.p, _q, _s.set(sc, sc, sc));
      dBodyM[i % DF_KINDS.length].setMatrixAt(Math.floor(i / DF_KINDS.length), _m);
      // the fore and hind pairs beat out of step; wings set on the thorax, the fore ones swept a little forward
      for (let f = 0; f < 2; f++) {
        const fl = 0.15 + 0.35 * Math.sin(t * 95 + i * 1.7 + f * 2.2), x = f ? 0.15 : 0.24, sw = f ? -0.18 : 0.12;
        for (const side of [1, -1]) {
          _l.makeTranslation(x, 0.05, side * 0.02).multiply(_n.makeRotationY(side * sw)).multiply(_n.makeRotationX(-side * fl));
          dWingM[f * 2 + (side > 0 ? 0 : 1)].setMatrixAt(i, _l.premultiply(_m));
        }
      }
    }
    for (const m of dBodyM) m.instanceMatrix.needsUpdate = true; for (const m of dWingM) m.instanceMatrix.needsUpdate = true;

    // birds by day, bats at night
    const bats = env.bats > env.birds;
    const act = bats ? env.bats : env.birds, nAct = Math.round((bats ? 6 : NBird) * act);
    birdMat.color.set('#26252b'); birds.material = bats ? batMat : birdMat;
    for (let i = 0; i < NBird; i++) {
      const b = bd[i]; b.prev.copy(b.p);
      let flap, sc;
      if (bats) {
        const k = t * 0.55 + b.ph;
        b.p.set(Math.sin(k * 1.3 + b.ph) * irx * 0.8 + Math.sin(k * 3.7) * 2, 4 + Math.sin(k * 2.1) * 1.5 + 2, zc0 + Math.cos(k * 1.1 + b.ph * 2) * irz * 0.9 + Math.cos(k * 4.3) * 2);
        flap = Math.sin(t * 22 + b.ph) * 0.9; sc = 0.22;
      } else {
        const k = t * 0.045;
        b.p.set(Math.cos(k) * 150 + b.off.x * 0.6 + Math.sin(t * 0.3 + b.ph) * 3, 26 + Math.sin(k * 2.3) * 9 + b.off.y * 0.6, zc0 + Math.sin(k) * 95 + b.off.z * 0.6);
        const glide = Math.sin(t * 0.5 + b.ph) > 0.4;
        flap = glide ? 0.15 : Math.sin(t * 9 + b.ph) * 0.7; sc = 1.15;
      }
      tmpV.subVectors(b.p, b.prev); const yaw = Math.atan2(-tmpV.z, tmpV.x);
      const s = i < nAct ? sc : 1e-4;
      setWing(birds, i * 2, b.p, yaw, 0, 1, flap, s); setWing(birds, i * 2 + 1, b.p, yaw, 0, -1, flap, s);
    }
    birds.instanceMatrix.needsUpdate = true;
    // fish
    if (jump) {
      jump.t += dt / 0.85; const u = jump.t;
      if (u >= 1) { fish.visible = false; env.ripple(fish.position.x, fish.position.z, 0.9); env.splash(fish.position, 0.6); jump = null; }
      else {
        fish.position.copy(jump.a).addScaledVector(jump.dir, u * 1.3); fish.position.y = 0.75 * 4 * u * (1 - u) - 0.08;
        fish.rotation.set(0, Math.atan2(-jump.dir.z, jump.dir.x), Math.cos(u * Math.PI) * 1.0);
        // the tail beats hard as it leaves the water, slows in the air, and the body flexes a little on the way down
        fishTail.rotation.y = Math.sin(jump.t * 0.85 * 6.283 * 5.5) * (0.5 * Math.exp(-u * 3.5) + 0.06) + (u > 0.6 ? (u - 0.6) * 0.4 : 0);
      }
    } else if (false && env.fish > 0 && (fishT -= dt * env.fish) <= 0 && cam) { // (11.12) replaced by the roach of fish.js
      fishT = 7 + R() * 16;
      for (let k = 0; k < 20; k++) {
        const a = R() * 6.28, r = 7 + R() * 22, x = cam.x + Math.cos(a) * r, z = cam.z + Math.sin(a) * r;
        if (H(x, z) < -0.9) {
          jump = { t: 0, a: new V(x, 0, z), dir: new V(Math.cos(a + 1.5), 0, Math.sin(a + 1.5)) };
          fish.visible = true; env.ripple(x, z, 0.7); env.splash(jump.a, 0.4); break;
        }
      }
    }
  }
  function dispose() { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); scene.remove(group); }
  function nearest(cam) {
    let best = 1e9, bp = null;
    for (let i = 0; i < ND; i++) { if (df[i].s < 0.5) continue; const d = df[i].p.distanceTo(cam); if (d < best) { best = d; bp = df[i].p; } }
    return { d: best, p: bp };
  }
  return { update, dispose, nearest, fish, fishTail };
}
