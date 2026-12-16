import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { tentGeometries } from './tent.js';

// The new tent on its own, on a white background: drag to turn, wheel to zoom.
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#ffffff');
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 60);
camera.position.set(3.2, 1.9, 4.2);
const ctl = new OrbitControls(camera, renderer.domElement); ctl.target.set(0, 0.45, 0); ctl.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b4aa, 1.5));
const sun = new THREE.DirectionalLight(0xffffff, 2.0); sun.position.set(2.5, 5, 3.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.01;
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5 }); scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff' })); ground.position.y = -0.001; scene.add(ground);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.18 })); floor.receiveShadow = true; scene.add(floor);
const G = tentGeometries(), group = new THREE.Group();
for (const k in G) { const m = new THREE.Mesh(G[k], new THREE.MeshLambertMaterial({ vertexColors: true })); m.castShadow = true; m.receiveShadow = true; m.name = k; group.add(m); }
scene.add(group);
const ortho = new THREE.OrthographicCamera(-1.3, 1.3, 1.3, -1.3, 0.1, 50);
window.__tent = { camera, ctl, renderer, scene, group, sun, render: () => { ctl.update(); renderer.render(scene, camera); },
  // a strict projection: 'front' (from +z), 'side' (from +x), 'top'; half: half the view height in metres
  ortho: (view, half, cy) => { const a = innerWidth / innerHeight; Object.assign(ortho, { left: -half * a, right: half * a, top: half, bottom: -half }); ortho.updateProjectionMatrix();
    if (view === 'front') { ortho.position.set(0, cy, 10); ortho.up.set(0, 1, 0); ortho.lookAt(0, cy, 0); }
    else if (view === 'side') { ortho.position.set(10, cy, 0); ortho.up.set(0, 1, 0); ortho.lookAt(0, cy, 0); }
    else { ortho.position.set(0, 10, 0); ortho.up.set(0, 0, -1); ortho.lookAt(0, 0, 0); }
    renderer.render(scene, ortho); } };
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
if (!location.hash.includes('still')) renderer.setAnimationLoop(() => { ctl.update(); renderer.render(scene, camera); });
