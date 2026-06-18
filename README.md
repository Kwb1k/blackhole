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

The GUI panel exposes:

| Folder | Controls |
|--------|----------|
| **Look** | Palette (Nebula / Gargantua / Inferno), color temperature, nebula haze, ring boost |
| **Accretion disk** | Rotation speed, inner/outer radius, thickness, turbulence |
| **Camera** | View presets (Default, Edge-on, Top-down, Close-up), auto-orbit |
| **Rendering** | Exposure, bloom intensity/radius/threshold, vignette, star density, quality, FPS overlay |
| **Actions** | Save screenshot (PNG), Copy link (shareable URL) |

### Quality presets

| Preset | Best for |
|--------|----------|
| **Smooth** (desktop default) | Buttery orbit — sharp when still, lite mode while dragging |
| Low | Phones / weak GPUs |
| Medium | Balanced fidelity |
| High | Sharper still image (~50 fps target) |
| Ultra | Max fidelity for screenshots (former High) |

Press **P** to toggle Nebula ↔ Gargantua. Press **F** to show/hide FPS counter.

Touch devices auto-default to Low quality with a collapsed panel.

### Palettes

- **Nebula** — blue outer disk → orange inner (default)
- **Gargantua** — classic Interstellar white/gold
- **Inferno** — deep red / amber

### Shareable URLs

Camera angle and look settings sync to the URL hash. Use **Copy link** to share
an exact view — reloading the URL restores palette, exposure, bloom, and camera.

## Stack

Vite + vanilla JavaScript + Three.js. GLSL shaders imported via Vite's `?raw`.
Post-processing: `EffectComposer` → `UnrealBloomPass` → vignette → `OutputPass`
with ACES tone mapping over an HDR pipeline.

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
zero configuration at https://blackhole-one-mauve.vercel.app