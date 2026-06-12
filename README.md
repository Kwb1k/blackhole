# Gargantua — Real-Time Black Hole

A real-time, interactive 3D black hole in the style of Interstellar's Gargantua.
Every pixel raymarches a light ray through a Schwarzschild gravity field — the
lensing, photon ring, and star distortion all emerge from one bending term, not
from baked tricks.

## Physics on display

- **Gravitational lensing** — the accretion disk wraps over and under the shadow; an Einstein halo forms edge-on
- **Photon ring** — rays grazing r = 1.5 r_s wind around the hole and pierce the disk repeatedly
- **Doppler beaming** — the approaching side of the disk is brighter and blue-shifted
- **Gravitational redshift** — the inner edge dims and reddens
- **Lensed starfield** — procedural stars sampled along the final bent ray direction

The disk itself is volumetric: layered fbm noise with Keplerian differential
rotation (inner gas visibly faster), no textures anywhere.

## Run it

```sh
bun install   # or npm install
bun run dev   # or npm run dev
```

Open http://localhost:5173 — drag to orbit, scroll/pinch to zoom.

## Controls

The GUI panel (top right) exposes disk rotation speed, color temperature,
inner/outer radius, thickness, turbulence, star density, bloom intensity,
auto-orbit cinematic mode, and a Low/Medium/High quality preset that scales
both raymarch step count and render resolution. Touch devices auto-default to
Low with a collapsed panel.

## Stack

Vite + vanilla JavaScript + Three.js. GLSL shaders imported via Vite's `?raw`.
Bloom via stock `EffectComposer` + `UnrealBloomPass` + `OutputPass` with ACES
tone mapping over an HDR pipeline.

```
index.html
src/
  main.js          scene, camera, OrbitControls, GUI, composer, render loop
  blackhole.frag   the raymarcher — lensing, disk, photon ring, doppler, stars
  blackhole.vert   fullscreen-quad vertex shader
```

`ISA.md` is the project's living spec — criteria, decisions, and verification
evidence for every feature.

## Deploy

Static Vite build — `bun run build` outputs `dist/`. Deployed on Vercel with
zero configuration.
