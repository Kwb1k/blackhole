// Gargantua — Interstellar-style black hole.
// The Three.js scene exists to drive the raymarched shader: it supplies the
// camera pose as uniforms, runs OrbitControls, hosts the GUI, and applies
// bloom post-processing. The image itself is computed in src/blackhole.frag.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import GUI from 'lil-gui';

import vertexShader from './blackhole.vert?raw';
import fragmentShader from './blackhole.frag?raw';

// ----- Mobile / touch adaptation -----
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches;
const IS_SMALL = Math.min(window.innerWidth, window.innerHeight) < 700;

// Quality tiers — Smooth uses adaptive lite mode while dragging (see setInteracting).
const QUALITY_ORDER = ['Smooth', 'Low', 'Medium', 'High', 'Ultra'];
const QUALITY = {
  Smooth: {
    steps: 235,
    scale: 0.8,
    dprCap: 1.5,
    adaptive: true,
    interact: { steps: 130, scale: 0.55, dprCap: 1.25 },
  },
  Low: { steps: 110, scale: 0.5, dprCap: 1.5 },
  Medium: { steps: 210, scale: 0.75, dprCap: 1.75 },
  High: { steps: 260, scale: 0.85, dprCap: 1.5 },
  Ultra: { steps: 340, scale: 1.0, dprCap: 2.0 },
};

const PALETTES = { Nebula: 0, Gargantua: 1, Inferno: 2 };

const CAMERA_PRESETS = {
  Default: { pos: [0, 1.9, 12.5] },
  'Edge-on': { pos: [14, 0.3, 0.5] },
  'Top-down': { pos: [0.4, 18, 0.4] },
  'Close-up': { pos: [0, 0.8, 5.5] },
};

const params = {
  palette: 'Nebula',
  diskSpeed: 1.0,
  autoOrbit: false,
  autoOrbitSpeed: 0.6,
  colorTemp: 0.35,
  ringBoost: 1.0,
  bloom: 0.85,
  bloomRadius: 0.6,
  bloomThreshold: 0.85,
  exposure: 1.05,
  vignette: 0.38,
  nebula: 0.85,
  innerRadius: 3.0,
  outerRadius: 12.0,
  thickness: 0.22,
  turbulence: 1.0,
  starDensity: 1.0,
  quality: IS_TOUCH ? 'Low' : 'Smooth',
  showFps: false,
  view: 'Default',
};

const hint = document.getElementById('hint');
const fpsEl = document.getElementById('fps');
const paletteToast = document.getElementById('palette-toast');
let paletteToastTimer = null;

// Adaptive quality — lite rendering while the camera moves (Smooth preset only).
let interacting = false;
let interactRestoreTimer = null;
let wheelRestoreTimer = null;

// ----- Renderer (with WebGL fallback) -----
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false });
} catch (err) {
  document.body.classList.add('webgl-error');
  if (hint) {
    hint.textContent = 'WebGL is not supported in this browser.';
    hint.classList.add('error');
  }
  throw err;
}

renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = params.exposure;
document.body.appendChild(renderer.domElement);

// ----- Camera & OrbitControls -----
const FOV = 60;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
const START_DIST = window.innerWidth / window.innerHeight < 1 ? 16.5 : 12.5;
camera.position.set(0, 1.9 * (START_DIST / 12.5), START_DIST);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 2.4;
controls.maxDistance = 38;
controls.autoRotate = params.autoOrbit;
controls.autoRotateSpeed = params.autoOrbitSpeed;

const spherical = new THREE.Spherical();
const camOffset = new THREE.Vector3();

function getCameraSpherical() {
  camOffset.copy(camera.position).sub(controls.target);
  spherical.setFromVector3(camOffset);
  return { theta: spherical.theta, phi: spherical.phi, dist: spherical.radius };
}

function setCameraFromSpherical(theta, phi, dist) {
  spherical.radius = THREE.MathUtils.clamp(dist, controls.minDistance, controls.maxDistance);
  spherical.theta = theta;
  spherical.phi = THREE.MathUtils.clamp(phi, 0.05, Math.PI - 0.05);
  camOffset.setFromSpherical(spherical);
  camera.position.copy(controls.target).add(camOffset);
  controls.update();
}

function applyCameraPreset(name) {
  const preset = CAMERA_PRESETS[name];
  if (!preset) return;
  camera.position.set(...preset.pos);
  controls.target.set(0, 0, 0);
  controls.update();
  params.view = name;
  if (viewCtrl) viewCtrl.updateDisplay();
  scheduleUrlSync();
}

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
  uPalette: { value: PALETTES[params.palette] },
  uNebula: { value: params.nebula },
  uRingBoost: { value: params.ringBoost },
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

// ----- Post-processing: HDR render -> bloom -> vignette -> output -----
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  params.bloom,
  params.bloomRadius,
  params.bloomThreshold
);
composer.addPass(bloomPass);

const vignettePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uIntensity: { value: params.vignette },
    uSoftness: { value: 0.42 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uIntensity;
    uniform float uSoftness;
    varying vec2 vUv;
    void main() {
      vec4 col = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float dist = length(d) * 1.18;
      float vig = smoothstep(0.88, uSoftness, dist);
      col.rgb *= mix(1.0 - uIntensity, 1.0, vig);
      gl_FragColor = col;
    }
  `,
});
composer.addPass(vignettePass);
composer.addPass(new OutputPass());

// ----- Apply all params to live uniforms / passes -----
function syncParamsToScene() {
  uniforms.uColorTemp.value = params.colorTemp;
  uniforms.uPalette.value = PALETTES[params.palette] ?? 0;
  uniforms.uNebula.value = params.nebula;
  uniforms.uRingBoost.value = params.ringBoost;
  uniforms.uStarDensity.value = params.starDensity;
  renderer.toneMappingExposure = params.exposure;
  bloomPass.strength = params.bloom;
  bloomPass.radius = params.bloomRadius;
  bloomPass.threshold = params.bloomThreshold;
  vignettePass.uniforms.uIntensity.value = params.vignette;
  controls.autoRotate = params.autoOrbit;
  controls.autoRotateSpeed = params.autoOrbitSpeed;
}

function showPaletteToast(name) {
  if (!paletteToast) return;
  paletteToast.textContent = name;
  paletteToast.classList.add('visible');
  clearTimeout(paletteToastTimer);
  paletteToastTimer = setTimeout(() => paletteToast.classList.remove('visible'), 1100);
}

function applyPalette(name) {
  params.palette = name;
  uniforms.uPalette.value = PALETTES[name];
  if (name === 'Gargantua') {
    params.colorTemp = 0.0;
    params.nebula = 0.25;
  } else if (name === 'Nebula') {
    params.colorTemp = 0.35;
    params.nebula = 0.85;
  } else {
    params.colorTemp = 0.2;
    params.nebula = 0.15;
  }
  uniforms.uColorTemp.value = params.colorTemp;
  uniforms.uNebula.value = params.nebula;
  if (colorTempCtrl) colorTempCtrl.updateDisplay();
  if (nebulaCtrl) nebulaCtrl.updateDisplay();
  if (paletteCtrl) paletteCtrl.updateDisplay();
  scheduleUrlSync();
}

function togglePaletteAB() {
  const next = params.palette === 'Nebula' ? 'Gargantua' : 'Nebula';
  applyPalette(next);
  showPaletteToast(next);
}

// ----- URL state sync -----
let urlSyncTimer = null;
let urlSyncSuspended = false;

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function serializeStateToHash() {
  const cam = getCameraSpherical();
  const q = new URLSearchParams();
  q.set('palette', params.palette);
  q.set('temp', params.colorTemp.toFixed(2));
  q.set('ring', params.ringBoost.toFixed(2));
  q.set('bloom', params.bloom.toFixed(2));
  q.set('exposure', params.exposure.toFixed(2));
  q.set('vignette', params.vignette.toFixed(2));
  q.set('nebula', params.nebula.toFixed(2));
  q.set('quality', params.quality);
  q.set('az', cam.theta.toFixed(3));
  q.set('pol', cam.phi.toFixed(3));
  q.set('dist', cam.dist.toFixed(2));
  return q.toString();
}

function applyStateFromHash() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return false;
  const q = new URLSearchParams(raw);
  urlSyncSuspended = true;

  if (q.has('palette') && PALETTES[q.get('palette')] !== undefined) {
    applyPalette(q.get('palette'));
  }
  if (q.has('temp')) params.colorTemp = clamp(parseFloat(q.get('temp')), 0, 1);
  if (q.has('ring')) params.ringBoost = clamp(parseFloat(q.get('ring')), 0, 2);
  if (q.has('bloom')) params.bloom = clamp(parseFloat(q.get('bloom')), 0, 2.5);
  if (q.has('exposure')) params.exposure = clamp(parseFloat(q.get('exposure')), 0.4, 2.2);
  if (q.has('vignette')) params.vignette = clamp(parseFloat(q.get('vignette')), 0, 0.75);
  if (q.has('nebula')) params.nebula = clamp(parseFloat(q.get('nebula')), 0, 1.5);
  if (q.has('quality') && QUALITY[q.get('quality')]) params.quality = q.get('quality');

  if (q.has('az') && q.has('pol') && q.has('dist')) {
    setCameraFromSpherical(
      parseFloat(q.get('az')),
      parseFloat(q.get('pol')),
      parseFloat(q.get('dist'))
    );
  }

  syncParamsToScene();
  applyQuality();
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
  urlSyncSuspended = false;
  return true;
}

function scheduleUrlSync() {
  if (urlSyncSuspended) return;
  clearTimeout(urlSyncTimer);
  urlSyncTimer = setTimeout(() => {
    const next = serializeStateToHash();
    const url = `${window.location.pathname}${window.location.search}#${next}`;
    history.replaceState(null, '', url);
  }, 300);
}

// ----- Actions -----
const actions = {
  saveScreenshot() {
    renderer.domElement.toBlob((blob) => {
      if (!blob) return;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `gargantua-${params.palette.toLowerCase()}-${stamp}.png`;
      a.click();
      URL.revokeObjectURL(a.href);
    }, 'image/png');
  },
  async copyLink() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      if (hint) {
        const prev = hint.textContent;
        hint.textContent = 'link copied';
        hint.classList.remove('hidden');
        setTimeout(() => {
          hint.textContent = prev;
          hint.classList.add('hidden');
        }, 2000);
      }
    } catch {
      window.prompt('Copy this link:', url);
    }
  },
};

// ----- GUI -----
const gui = new GUI({
  title: 'Gargantua',
  width: Math.min(260, window.innerWidth - 12),
});
if (IS_TOUCH || IS_SMALL) gui.close();

const fLook = gui.addFolder('Look');
const paletteCtrl = fLook
  .add(params, 'palette', Object.keys(PALETTES))
  .name('Palette')
  .onChange((v) => {
    applyPalette(v);
    showPaletteToast(v);
  });
const colorTempCtrl = fLook
  .add(params, 'colorTemp', 0, 1, 0.01)
  .name('Color temperature')
  .onChange((v) => {
    uniforms.uColorTemp.value = v;
    scheduleUrlSync();
  });
const nebulaCtrl = fLook
  .add(params, 'nebula', 0, 1.5, 0.01)
  .name('Nebula haze')
  .onChange((v) => {
    uniforms.uNebula.value = v;
    scheduleUrlSync();
  });
fLook
  .add(params, 'ringBoost', 0, 2, 0.01)
  .name('Ring boost')
  .onChange((v) => {
    uniforms.uRingBoost.value = v;
    scheduleUrlSync();
  });

const fDisk = gui.addFolder('Accretion disk');
fDisk.add(params, 'diskSpeed', 0, 3, 0.01).name('Rotation speed');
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
const viewCtrl = fCam
  .add(params, 'view', Object.keys(CAMERA_PRESETS))
  .name('View preset')
  .onChange(applyCameraPreset);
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
  .add(params, 'exposure', 0.4, 2.2, 0.01)
  .name('Exposure')
  .onChange((v) => {
    renderer.toneMappingExposure = v;
    scheduleUrlSync();
  });
fRender
  .add(params, 'bloom', 0, 2.5, 0.01)
  .name('Bloom intensity')
  .onChange((v) => {
    bloomPass.strength = v;
    scheduleUrlSync();
  });
fRender
  .add(params, 'bloomRadius', 0.1, 1.2, 0.01)
  .name('Bloom radius')
  .onChange((v) => (bloomPass.radius = v));
fRender
  .add(params, 'bloomThreshold', 0.2, 1.2, 0.01)
  .name('Bloom threshold')
  .onChange((v) => (bloomPass.threshold = v));
fRender
  .add(params, 'vignette', 0, 0.75, 0.01)
  .name('Vignette')
  .onChange((v) => {
    vignettePass.uniforms.uIntensity.value = v;
    scheduleUrlSync();
  });
fRender
  .add(params, 'starDensity', 0, 2, 0.01)
  .name('Star density')
  .onChange((v) => (uniforms.uStarDensity.value = v));
fRender
  .add(params, 'quality', QUALITY_ORDER)
  .name('Quality')
  .onChange(() => {
    interacting = false;
    clearTimeout(interactRestoreTimer);
    applyQuality();
    scheduleUrlSync();
  });
const showFpsCtrl = fRender.add(params, 'showFps').name('Show FPS').onChange((v) => {
  if (fpsEl) fpsEl.style.display = v ? 'block' : 'none';
});

const fActions = gui.addFolder('Actions');
fActions.add(actions, 'saveScreenshot').name('Save screenshot');
fActions.add(actions, 'copyLink').name('Copy link');

// ----- Resize & quality -----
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

function getEffectiveQuality() {
  const base = QUALITY[params.quality];
  if (interacting && base.adaptive && base.interact) return base.interact;
  return base;
}

function setInteracting(on) {
  const base = QUALITY[params.quality];
  if (!base?.adaptive) return;
  if (interacting === on) return;
  interacting = on;
  applyQuality();
}

function applyQuality() {
  const q = getEffectiveQuality();
  uniforms.uMaxSteps.value = q.steps;
  const dprCap = q.dprCap ?? (IS_TOUCH ? 1.5 : 2);
  const pr = Math.min(window.devicePixelRatio || 1, dprCap) * q.scale;
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  onResize();
}

window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);

applyStateFromHash();
applyQuality();
controls.addEventListener('end', scheduleUrlSync);

// ----- Interaction hint + adaptive quality triggers -----
if (hint) {
  hint.textContent = IS_TOUCH
    ? 'drag to orbit · pinch to zoom · P toggles palette'
    : 'drag to orbit · scroll to zoom · P toggles palette · F shows FPS';
  const hideHint = () => hint.classList.add('hidden');
  setTimeout(hideHint, 6000);
  renderer.domElement.addEventListener('pointerdown', hideHint, { once: true });
  window.addEventListener('wheel', hideHint, { once: true, passive: true });
}

renderer.domElement.addEventListener('pointerdown', () => setInteracting(true));
renderer.domElement.addEventListener(
  'wheel',
  () => {
    setInteracting(true);
    clearTimeout(wheelRestoreTimer);
    wheelRestoreTimer = setTimeout(() => setInteracting(false), 320);
  },
  { passive: true }
);
controls.addEventListener('start', () => setInteracting(true));
controls.addEventListener('end', () => {
  clearTimeout(interactRestoreTimer);
  interactRestoreTimer = setTimeout(() => setInteracting(false), 280);
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') {
    return;
  }
  if (e.key === 'p' || e.key === 'P') togglePaletteAB();
  if (e.key === 'f' || e.key === 'F') {
    params.showFps = !params.showFps;
    if (fpsEl) fpsEl.style.display = params.showFps ? 'block' : 'none';
    if (showFpsCtrl) showFpsCtrl.updateDisplay();
  }
});

window.__bh = { camera, controls, params, uniforms, applyCameraPreset, applyPalette };
window.__bh.setQuality = (q) => {
  params.quality = q;
  applyQuality();
};
window.__bh.setPalette = (name) => applyPalette(name);

// ----- Render loop -----
let lastTime = performance.now();
let firstFrame = true;
const fpsSamples = [];

function tick() {
  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  uniforms.uTime.value += dt;
  uniforms.uDiskTime.value += dt * params.diskSpeed;

  if (params.showFps && dt > 0) {
    fpsSamples.push(1 / dt);
    if (fpsSamples.length > 30) fpsSamples.shift();
    if (fpsEl) {
      const avg = fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length;
      const lite = interacting && QUALITY[params.quality]?.adaptive ? ' · lite' : '';
      fpsEl.textContent = `${Math.round(avg)} fps${lite}`;
    }
  }

  controls.update();
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  uniforms.uCamPos.value.copy(camera.position);
  uniforms.uCamRight.value.set(e[0], e[1], e[2]);
  uniforms.uCamUp.value.set(e[4], e[5], e[6]);
  uniforms.uCamForward.value.set(-e[8], -e[9], -e[10]);

  composer.render();

  if (firstFrame) {
    firstFrame = false;
    document.body.classList.add('ready');
  }

  requestAnimationFrame(tick);
}

tick();