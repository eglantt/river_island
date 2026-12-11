import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { fishMesh, FISH_KINDS } from './fishmodel.js';
import { createSchool } from './fishschool.js';

// Fish lab: the carp and the roach on their own (white background), a school of carp near the surface of a
// simple pool, and step-by-step frames of the swimming. Hooks for the screenshot scripts: window.__fish.
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#ffffff');
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.02, 100);
camera.position.set(0, 0.15, 1.2);
const ctl = new OrbitControls(camera, renderer.domElement); ctl.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(1, 3, 2); scene.add(sun);

// models on the white background
const carp = fishMesh('carp', 1), roach = fishMesh('roach', 1);
const setOne = (mesh, x, y, z, yaw = 0, ph = 0, amp = 0.0) => {
  const m4 = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
  mesh.setMatrixAt(0, m4); mesh.instanceMatrix.needsUpdate = true; mesh.geometry.attributes.iWave.setXYZW(0, ph, amp, 0, 0); mesh.geometry.attributes.iWave.needsUpdate = true;
};
setOne(carp, 0, 0.12, 0); setOne(roach, 0, -0.12, 0);
const models = new THREE.Group(); models.add(carp, roach); scene.add(models);

// the pool: a sandy-muddy bed sloping from 1.6 m to 0.2 m, weed, and a water surface that tints by depth
const pool = new THREE.Group(); pool.visible = false; scene.add(pool);
const PW = 10, depthAt = (x, z) => 0.2 + 1.4 * Math.min(1, Math.max(0, (z + 4) / 8));   // deep at +z
{
  const bed = new THREE.PlaneGeometry(PW + 4, PW + 4, 60, 60); bed.rotateX(-Math.PI / 2);
  const P = bed.attributes.position, col = [];
  const c1 = new THREE.Color('#6e6a4c'), c2 = new THREE.Color('#4f5a34'), t = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i); P.setY(i, -depthAt(x, z));
    const n = Math.sin(x * 3.1 + Math.sin(z * 2.3) * 2) * 0.5 + 0.5; t.copy(c1).lerp(c2, n * 0.8); col.push(t.r, t.g, t.b);
  }
  bed.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); bed.computeVertexNormals();
  pool.add(new THREE.Mesh(bed, new THREE.MeshLambertMaterial({ vertexColors: true })));
}
const water = new THREE.Mesh(new THREE.PlaneGeometry(PW + 4, PW + 4).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `varying vec3 vW; uniform float uT;
    void main(){ float d = 0.2 + 1.4 * clamp((vW.z + 4.0) / 8.0, 0.0, 1.0);
      float a = mix(0.35, 0.72, smoothstep(0.2, 1.6, d));
      float rip = sin(vW.x * 7.0 + uT * 1.3) * sin(vW.z * 5.0 - uT * 0.9) * 0.5 + 0.5;
      vec3 c = mix(vec3(0.16, 0.26, 0.22), vec3(0.5, 0.6, 0.62), rip * 0.15);
      gl_FragColor = vec4(c, a); }`,
  uniforms: { uT: { value: 0 } },
}));
pool.add(water);
// the school under the surface: fish get the water's tint by their depth (the pool's simple stand-in for the game's water)
const tintFish = (m) => {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vWy;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWy = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = 'varying float vWy;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.13, 0.2, 0.17), clamp(-vWy * 1.1, 0.0, 0.85));');
  };
  return m;
};
const N = 9, school = createSchool(N, { L: FISH_KINDS.carp.L, depth0: 0.8 });
const schoolMesh = fishMesh('carp', N, tintFish); pool.add(schoolMesh);
school.G.p.set(0, 0, 2); school.G.y = -0.9; school.G.speed = 0.25;
const env = { depthAt, minDepth: 0.3, clamp: (p) => { p.x = Math.max(-PW / 2, Math.min(PW / 2, p.x)); p.z = Math.max(-PW / 2, Math.min(PW / 2, p.z)); } };
for (let i = 0; i < 600; i++) school.step(1 / 30, i / 30, env);
school.write(schoolMesh);

let simT = 20, auto = true;
// the goal wanders slowly; sometimes the school rises toward the surface, sometimes it comes over the shallows
function stepPool(dt) {
  simT += dt;
  const G = school.G;
  G.p.set(Math.sin(simT * 0.05) * 3, 0, 1 + Math.cos(simT * 0.037) * 3);
  G.y = -0.9 + 0.75 * (0.5 + 0.5 * Math.sin(simT * 0.06));
  school.step(dt, simT, env); school.write(schoolMesh);
  water.material.uniforms.uT.value = simT;
}
window.__fish = {
  scene, camera, ctl, renderer, models, pool, school, schoolMesh, carp, roach, setOne,
  showModels() { models.visible = true; pool.visible = false; scene.background.set('#ffffff'); },
  showPool() { models.visible = false; pool.visible = true; scene.background.set('#cfd8d6'); },
  advance(sec) { for (let s = 0; s < sec; s += 1 / 30) stepPool(1 / 30); },
  setAuto(v) { auto = v; },
  render() { renderer.render(scene, camera); },
};
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (auto && pool.visible) stepPool(dt);
  else if (auto) { const t = now / 1000; carp.geometry.attributes.iWave.setX(0, t * 5); carp.geometry.attributes.iWave.setY(0, 0.08); carp.geometry.attributes.iWave.needsUpdate = true; roach.geometry.attributes.iWave.setX(0, t * 7); roach.geometry.attributes.iWave.setY(0, 0.08); roach.geometry.attributes.iWave.needsUpdate = true; }
  ctl.update(); renderer.render(scene, camera);
});
