// Gargantua — Interstellar-style black hole.
// The Three.js scene exists to drive the raymarched shader: it supplies the
// camera pose as uniforms, runs OrbitControls, hosts the GUI, and applies
// bloom post-processing. The image itself is computed in src/blackhole.frag.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import GUI from 'lil-gui';

import vertexShader from './blackhole.vert?raw';
import fragmentShader from './blackhole.frag?raw';

// ----- Mobile / touch adaptation -----
// Touch devices get the Low preset and a tighter DPR cap — phone GPUs choke on
// the raymarcher otherwise. Small screens also start with the GUI collapsed.
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches;
const IS_SMALL = Math.min(window.innerWidth, window.innerHeight) < 700;

// ----- Quality presets: raymarch step count + renderer resolution scale -----
const QUALITY = {
  Low: { steps: 110, scale: 0.5 },
  Medium: { steps: 210, scale: 0.75 },
  High: { steps: 340, scale: 1.0 },
};

const params = {
  diskSpeed: 1.0,
  autoOrbit: false, // off by default — cinematic mode is opt-in
  autoOrbitSpeed: 0.6,
  colorTemp: 0.0, // 0 = classic warm Interstellar, 1 = blue-hot
  bloom: 0.85,
  innerRadius: 3.0,
  outerRadius: 12.0,
  thickness: 0.22,
  turbulence: 1.0,
  starDensity: 1.0,
  quality: IS_TOUCH ? 'Low' : 'Medium',
};

// ----- Renderer -----
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

// ----- Camera & OrbitControls (pose feeds the shader; quad ignores projection) -----
const FOV = 60;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
// classic slightly-elevated Gargantua view; portrait screens pull back so the
// disk fits the narrower horizontal field of view
const START_DIST = window.innerWidth / window.innerHeight < 1 ? 16.5 : 12.5;
camera.position.set(0, 1.9 * (START_DIST / 12.5), START_DIST);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 2.4; // never inside the horizon
controls.maxDistance = 38;
controls.autoRotate = params.autoOrbit;
controls.autoRotateSpeed = params.autoOrbitSpeed; // 2.0 ≈ one orbit / 30 s

// ----- Fullscreen quad with the raymarch shader -----
const uniforms = {
  uResolution: { value: new THREE.Vector2(1, 1) },
  uTime: { value: 0 },
  uDiskTime: { value: 0 },
  uCamPos: { value: new THREE.Vector3() },
  uCamRight: { value: new THREE.Vector3() },
  uCamUp: { value: new THREE.Vector3() },
  uCamForward: { value: new THREE.Vector3() },
  uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(FOV / 2)) },
  uAspect: { value: 1 },
  uMaxSteps: { value: QUALITY[params.quality].steps },
  uDiskInner: { value: params.innerRadius },
  uDiskOuter: { value: params.outerRadius },
  uThickness: { value: params.thickness },
  uTurbulence: { value: params.turbulence },
  uColorTemp: { value: params.colorTemp },
  uStarDensity: { value: params.starDensity },
};

const scene = new THREE.Scene();
const quad = new THREE.Mesh(
  new THREE.PlaneGeometry(2, 2),
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthWrite: false,
    depthTest: false,
  })
);
quad.frustumCulled = false;
scene.add(quad);

// ----- Post-processing: HDR render -> UnrealBloom -> tone-mapped output -----
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  params.bloom, // strength (GUI)
  0.6, // radius — restrained, cinematic glow
  0.85 // threshold — only the hot disk and bright stars bloom
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ----- GUI (lil-gui) — black hole mass/radius is intentionally NOT exposed -----
const gui = new GUI({
  title: 'Gargantua',
  width: Math.min(245, window.innerWidth - 12), // never wider than the viewport
});
if (IS_TOUCH || IS_SMALL) gui.close(); // collapsed on phones — the visual is the point
const fDisk = gui.addFolder('Accretion disk');
fDisk.add(params, 'diskSpeed', 0, 3, 0.01).name('Rotation speed');
fDisk
  .add(params, 'colorTemp', 0, 1, 0.01)
  .name('Color temperature')
  .onChange((v) => (uniforms.uColorTemp.value = v));
fDisk
  .add(params, 'innerRadius', 1.5, 6, 0.01)
  .name('Inner radius')
  .onChange((v) => (uniforms.uDiskInner.value = v));
fDisk
  .add(params, 'outerRadius', 6, 20, 0.1)
  .name('Outer radius')
  .onChange((v) => (uniforms.uDiskOuter.value = v));
fDisk
  .add(params, 'thickness', 0.05, 0.8, 0.01)
  .name('Thickness')
  .onChange((v) => (uniforms.uThickness.value = v));
fDisk
  .add(params, 'turbulence', 0, 2, 0.01)
  .name('Turbulence')
  .onChange((v) => (uniforms.uTurbulence.value = v));

const fCam = gui.addFolder('Camera');
fCam
  .add(params, 'autoOrbit')
  .name('Auto-orbit')
  .onChange((v) => (controls.autoRotate = v));
fCam
  .add(params, 'autoOrbitSpeed', 0.05, 3, 0.01)
  .name('Auto-orbit speed')
  .onChange((v) => (controls.autoRotateSpeed = v));

const fRender = gui.addFolder('Rendering');
fRender
  .add(params, 'bloom', 0, 2.5, 0.01)
  .name('Bloom intensity')
  .onChange((v) => (bloomPass.strength = v));
fRender
  .add(params, 'starDensity', 0, 2, 0.01)
  .name('Star density')
  .onChange((v) => (uniforms.uStarDensity.value = v));
fRender.add(params, 'quality', Object.keys(QUALITY)).name('Quality').onChange(applyQuality);

// ----- Resize & quality (renderer, composer, and resolution uniform) -----
const drawSize = new THREE.Vector2();

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  uniforms.uAspect.value = w / h;
  renderer.getDrawingBufferSize(drawSize);
  uniforms.uResolution.value.copy(drawSize);
}

function applyQuality() {
  const q = QUALITY[params.quality];
  uniforms.uMaxSteps.value = q.steps;
  const dprCap = IS_TOUCH ? 1.5 : 2; // phone panels are dense; cap harder there
  const pr = Math.min(window.devicePixelRatio || 1, dprCap) * q.scale;
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  onResize();
}

window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
applyQuality();

// ----- Interaction hint — fades on first input or after a few seconds -----
const hint = document.getElementById('hint');
if (hint) {
  hint.textContent = IS_TOUCH ? 'drag to orbit · pinch to zoom' : 'drag to orbit · scroll to zoom';
  const hideHint = () => hint.classList.add('hidden');
  setTimeout(hideHint, 6000);
  renderer.domElement.addEventListener('pointerdown', hideHint, { once: true });
  window.addEventListener('wheel', hideHint, { once: true, passive: true });
}

// debug/test handle (harmless in production)
window.__bh = { camera, controls, params, uniforms };
window.__bh.setQuality = (q) => {
  params.quality = q;
  applyQuality();
};

// ----- Render loop: accumulate disk time, feed camera pose, composite -----
let lastTime = performance.now();

function tick() {
  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.05); // clamp tab-switch jumps
  lastTime = now;
  uniforms.uTime.value += dt;
  uniforms.uDiskTime.value += dt * params.diskSpeed; // speed-slider safe accumulation

  controls.update();
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  uniforms.uCamPos.value.copy(camera.position);
  uniforms.uCamRight.value.set(e[0], e[1], e[2]);
  uniforms.uCamUp.value.set(e[4], e[5], e[6]);
  uniforms.uCamForward.value.set(-e[8], -e[9], -e[10]);

  composer.render();
  requestAnimationFrame(tick);
}

tick();
