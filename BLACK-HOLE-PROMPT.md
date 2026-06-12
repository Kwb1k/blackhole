# Black Hole Benchmark — One-Shot Build Spec

Build a real-time, interactive 3D black hole visualization in the style of Interstellar's Gargantua, as a Vite + vanilla JavaScript project using Three.js. This is a single-session build: complete everything below, then verify it builds and runs before declaring done.

## Core technique (non-negotiable)

The black hole is rendered with a **raymarched GLSL fragment shader on a fullscreen quad** — not geometry. Each pixel casts a ray from the camera and numerically integrates its path through a **Schwarzschild** gravity field (approximate geodesic bending is fine; full GR integration not required, but light MUST visibly bend around the hole). The accretion disk and starfield are sampled along the bent ray.

The Three.js scene exists to drive the shader: it supplies camera position/orientation as uniforms, runs OrbitControls, hosts the GUI, and applies bloom post-processing. The shader must remain correct from **any** camera angle and distance — no baked tricks that break when orbiting.

## Required physical/visual effects

1. **Gravitational lensing** — the accretion disk visibly wraps over and under the black hole shadow; an Einstein ring forms around it.
2. **Photon ring** — a thin, intensely bright ring at the edge of the shadow.
3. **Doppler beaming** — the side of the disk rotating toward the camera is noticeably brighter and slightly blue-shifted; the receding side dimmer and red-shifted.
4. **Gravitational redshift** — disk material near the inner edge shifts redder and dimmer.
5. **Lensed starfield** — a procedural background star function (hash/noise based, no textures) sampled along the final bent ray direction, so stars smear and distort near the hole while orbiting.

The accretion disk itself is procedural: layered noise (fbm) giving streaky, turbulent gas bands, rotating around the hole over time (differential rotation — inner parts faster — preferred).

## Motion & camera

- **Disk rotation**: the gas visibly swirls continuously (animate noise coordinates by time uniform).
- **OrbitControls**: drag to rotate, scroll to zoom, damping enabled. Camera state feeds the shader every frame.
- **Auto-orbit**: an on/off toggle that slowly circles the camera around the hole (cinematic mode). Off by default.

## Control panel (lil-gui)

- Disk rotation speed
- Auto-orbit toggle + auto-orbit speed
- Disk color temperature (warm orange ↔ blue-hot blend)
- Bloom intensity
- Disk inner radius / outer radius
- Disk thickness / turbulence amount
- Star density
- **Quality preset: Low / Medium / High** — controls raymarch step count AND renderer resolution scale (e.g. 0.5x / 0.75x / 1.0x). Default Medium.

Black hole mass/radius is a fixed shader constant — do NOT expose it.

## Art direction (defaults)

Classic Interstellar look: near-black space, faint cold-white stars; disk core white-hot fading through gold to deep orange at the outer edge; subtle blue tint on the approaching (Doppler-bright) side; restrained cinematic bloom (glow, not blowout). No teal/color-cast background by default — the color-temperature slider covers stylized variants.

## Stack & structure

- Vite + **vanilla JS** (no TypeScript), Three.js latest from npm.
- GLSL in **separate files** imported with Vite's built-in `?raw` suffix — no GLSL plugins.
- Bloom via stock `EffectComposer` + `UnrealBloomPass` + `OutputPass`.
- Structure:

```
index.html
src/
  main.js          // scene, camera, OrbitControls, GUI, composer, render loop, uniforms
  blackhole.frag   // the raymarcher — lensing, disk, photon ring, doppler, redshift, stars
  blackhole.vert   // trivial fullscreen-quad vertex shader
```

- Handle window resize (renderer, composer, and resolution uniform).
- Keep `main.js` clean and commented at section level; the shader should have brief comments marking each physical effect.

## Verification protocol (do this before declaring done)

1. `npm run build` — must complete with zero errors. Fix any errors yourself and rebuild.
2. Start `npm run dev` and confirm the page serves without console errors at load (check what you can from logs/output).
3. Self-review the shader against the acceptance criteria below.

Do not ask the user questions; make reasonable judgment calls within this spec.

## Acceptance criteria

- The accretion disk visibly wraps **over and under** the black hole shadow (lensing works).
- A bright photon ring is visible at the shadow edge.
- One side of the disk is clearly brighter than the other (Doppler beaming).
- Dragging the camera to any angle — including top-down and edge-on — never breaks the illusion.
- Stars near the hole distort while orbiting.
- Smooth (~30fps+) on a mid-range GPU at Medium quality; Low quality exists as a fallback.
- All GUI controls have a visible effect and nothing breaks at slider extremes.
