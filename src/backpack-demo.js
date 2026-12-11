import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { backpackMesh } from './backpack.js';

// The new rucksack on its own: drag to turn it, wheel or pinch to zoom.
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#d9dcd6');
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 50);
camera.position.set(0.9, 0.7, 1.3);
const ctl = new OrbitControls(camera, renderer.domElement); ctl.target.set(0, 0.34, 0); ctl.enableDamping = true; ctl.minDistance = 0.5; ctl.maxDistance = 4;
scene.add(new THREE.HemisphereLight(0xf4f1ea, 0x6b6150, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(1.5, 3, 2); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1 }); scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#8d9a78' })); floor.receiveShadow = true; scene.add(floor);
const pack = backpackMesh(); pack.castShadow = true; pack.receiveShadow = true; scene.add(pack);
window.__pack = { camera, ctl, renderer, scene };
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
renderer.setAnimationLoop(() => { ctl.update(); renderer.render(scene, camera); });
