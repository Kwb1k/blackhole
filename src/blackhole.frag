// Gargantua — raymarched Schwarzschild black hole.
//
// Per pixel: cast a ray from the camera and integrate it through the
// Schwarzschild gravity field (Binet-form approximation a = -3/2 h^2 p / r^5,
// with rs = 1). The accretion disk is sampled volumetrically along the bent
// ray; escaped rays sample a procedural starfield with their FINAL direction,
// so the background lenses too. Effects marked below:
//   [LENSING]   gravitational light bending (disk wraps over/under, Einstein ring)
//   [PHOTON]    photon ring — rays winding near r = 1.5 rs pierce the disk repeatedly
//   [DOPPLER]   relativistic beaming + blue/red shift of the orbiting gas
//   [REDSHIFT]  gravitational redshift dimming/reddening the inner edge
//   [STARS]     hash-based lensed starfield, no textures
//
// Rotation convention (single source of truth — keeps noise motion and Doppler
// consistent): the disk orbits prograde about +Y, i.e. material velocity at p
// is along tangent t = normalize(vec3(p.z, 0.0, -p.x)).

varying vec2 vUv;

uniform vec2  uResolution;
uniform float uTime;        // wall time (jitter/dither only)
uniform float uDiskTime;    // accumulated disk-rotation time (speed-slider safe)
uniform vec3  uCamPos;
uniform vec3  uCamRight;
uniform vec3  uCamUp;
uniform vec3  uCamForward;
uniform float uTanHalfFov;
uniform float uAspect;
uniform int   uMaxSteps;
uniform float uDiskInner;
uniform float uDiskOuter;
uniform float uThickness;
uniform float uTurbulence;
uniform float uColorTemp;   // 0 = cooler/bluer, 1 = hotter/brighter
uniform float uPalette;     // 0 = Nebula (blue→orange), 1 = Gargantua, 2 = Inferno
uniform float uNebula;      // background haze strength
uniform float uRingBoost;   // photon-sphere corona intensity
uniform float uStarDensity;

const float RS       = 1.0;   // Schwarzschild radius — fixed constant, not a control
const float ESCAPE_R = 30.0;  // beyond this (and receding) a ray has escaped
const float ENTRY_R  = 26.0;  // distant rays fast-forward to this sphere
const int   MAX_ITER = 600;   // compile-time bound; runtime bound is uMaxSteps

// ---------------------------------------------------------------- hashes & noise
float hash12(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// 5-octave fbm — the layered turbulence of the gas bands
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(13.7, 9.2);
    a *= 0.55;
  }
  return v;
}

vec2 rot2(vec2 v, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}

// ---------------------------------------------------------------- [STARS]
// Procedural star points hashed from a 3D direction — stable on the sky,
// sampled with the BENT ray direction so stars smear/distort near the hole.
vec3 starLayer(vec3 rd, float scale, float thr) {
  vec3 p = rd * scale;
  vec3 id = floor(p);
  vec3 f = fract(p) - 0.5;
  vec3 h = hash33(id);
  vec3 offs = (h - 0.5) * 0.7;          // keeps the star fully inside its cell
  float d = length(f - offs);
  float sel = hash13(id + 17.1);
  float star = step(thr, sel) * smoothstep(0.10, 0.0, d);
  float mag = 0.15 + 2.6 * pow(hash13(id + 5.5), 12.0); // few bright, many faint
  vec3 cool = mix(vec3(0.50, 0.68, 1.00), vec3(0.82, 0.90, 1.00), h.x);
  vec3 warm = mix(vec3(1.00, 0.88, 0.72), vec3(1.00, 0.62, 0.42), h.y);
  vec3 tint = mix(cool, warm, smoothstep(0.25, 0.85, h.z));
  return star * mag * tint;
}

vec3 stars(vec3 rd) {
  if (uStarDensity <= 0.001) return vec3(0.0);
  float thr = 1.0 - 0.04 * uStarDensity;
  return starLayer(rd, 55.0, thr) + 0.7 * starLayer(rd, 103.0, thr);
}

// Faint procedural nebula — adds depth behind the starfield
vec3 nebula(vec3 rd) {
  if (uNebula <= 0.001) return vec3(0.0);
  vec2 n1p = rd.xz * 2.8 + vec2(rd.y * 1.2 + 4.1, rd.y * 0.9 + 9.7);
  vec2 n2p = vec2(rd.x * 4.5 + rd.z * 1.8 + 13.3, rd.y * 4.5 + rd.z * 0.7 + 7.1);
  float n1 = fbm(n1p);
  float n2 = vnoise(n2p);
  float dens = pow(clamp(n1 * 0.65 + n2 * 0.35, 0.0, 1.0), 1.8);
  vec3 deep = vec3(0.01, 0.025, 0.07);
  vec3 mid = mix(vec3(0.03, 0.07, 0.16), vec3(0.07, 0.03, 0.12), n2);
  vec3 col = mix(deep, mid, dens);
  return col * uNebula;
}

vec3 sky(vec3 rd) {
  return nebula(rd) + stars(rd);
}

// ---------------------------------------------------------------- accretion disk
// Volumetric density: radial envelope * vertical gaussian * turbulent fbm.
// Differential rotation: omega ~ r^-1.5 (Keplerian) — inner gas visibly faster.
// The noise domain is sheared Cartesian (rotation angle depends on r), which
// gives streaky trailing arcs with NO atan() seam.
float diskDensity(vec3 p, float r, float rin, float rout) {
  float env = smoothstep(rin, rin + 0.4, r) * pow(1.0 - smoothstep(rin + 0.5, rout, r), 1.6);
  if (env <= 0.0) return 0.0;

  float sigma = uThickness * (0.45 + 0.07 * r);        // slight flare with radius
  float vert = exp(-0.5 * p.y * p.y / (sigma * sigma));
  if (vert < 0.003) return 0.0;

  float omega = pow(max(r, 1.0), -1.5);                 // differential rotation
  float ang = 2.0 * uDiskTime * omega - 3.0 * log(r);   // prograde spin + trailing spiral shear
  vec2 q = rot2(p.xz, ang);
  float n = fbm(q * 2.3);
  float bands = vnoise(vec2(r * 5.5, 1.7));             // concentric gas banding
  float nval = 0.7 * n + 0.3 * bands;
  float turb = max(0.0, 1.0 + uTurbulence * (2.4 * nval - 1.15));

  // normalize so integrated emission stays comparable as thickness changes
  float norm = 0.22 / max(uThickness, 0.02);
  return env * vert * turb * norm;
}

// Palette ramps — cool outer gas → hot inner gas
vec3 paletteNebula(float t) {
  vec3 c = mix(vec3(0.06, 0.20, 0.98), vec3(0.22, 0.55, 1.00), smoothstep(0.0, 0.38, t));
  c = mix(c, vec3(0.52, 0.76, 1.00), smoothstep(0.38, 0.68, t));
  c = mix(c, vec3(0.92, 0.86, 0.68), smoothstep(0.68, 1.0, t));
  c = mix(c, vec3(1.00, 0.62, 0.14), smoothstep(1.0, 1.38, t));
  c = mix(c, vec3(1.00, 0.36, 0.03), smoothstep(1.38, 2.0, t));
  return c;
}

vec3 paletteGargantua(float t) {
  vec3 c = mix(vec3(1.00, 0.18, 0.02), vec3(1.00, 0.45, 0.10), smoothstep(0.0, 0.55, t));
  c = mix(c, vec3(1.00, 0.80, 0.55), smoothstep(0.55, 1.0, t));
  c = mix(c, vec3(1.00, 0.96, 0.92), smoothstep(1.0, 1.45, t));
  c = mix(c, vec3(0.70, 0.82, 1.00), smoothstep(1.45, 2.2, t));
  return c;
}

vec3 paletteInferno(float t) {
  vec3 c = mix(vec3(0.18, 0.04, 0.02), vec3(0.72, 0.10, 0.02), smoothstep(0.0, 0.45, t));
  c = mix(c, vec3(1.00, 0.28, 0.04), smoothstep(0.45, 0.9, t));
  c = mix(c, vec3(1.00, 0.58, 0.12), smoothstep(0.9, 1.35, t));
  c = mix(c, vec3(1.00, 0.88, 0.55), smoothstep(1.35, 2.0, t));
  return c;
}

vec3 diskColor(float t) {
  if (uPalette < 0.5) return paletteNebula(t);
  if (uPalette < 1.5) return paletteGargantua(t);
  return paletteInferno(t);
}

float paletteBaseTemp() {
  if (uPalette < 0.5) return mix(0.82, 1.52, uColorTemp);
  if (uPalette < 1.5) return mix(1.18, 1.90, uColorTemp);
  return mix(0.95, 1.68, uColorTemp);
}

// ---------------------------------------------------------------- main
void main() {
  // camera ray from the orbiting perspective camera's basis
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(ndc.x * uAspect * uTanHalfFov * uCamRight +
                      ndc.y * uTanHalfFov * uCamUp +
                      uCamForward);

  vec3 p = uCamPos;
  vec3 v = rd;

  // fast-forward distant rays to the simulation sphere (pure optimization —
  // identical result for any camera distance, no view-dependent shortcuts)
  float pr2 = dot(p, p);
  if (pr2 > ENTRY_R * ENTRY_R) {
    float b = dot(-p, v);
    float det = b * b - pr2 + ENTRY_R * ENTRY_R;
    if (det < 0.0) { // never approaches the hole: straight-line sky
      gl_FragColor = vec4(sky(rd), 1.0);
      return;
    }
    p += v * max(b - sqrt(det), 0.0);
  }

  // conserved angular momentum of the ray (per unit affine parameter)
  vec3 hv = cross(p, v);
  float h2 = dot(hv, hv);

  float rin = uDiskInner;
  float rout = max(uDiskOuter, rin + 0.75); // GUI-extreme safety: outer >= inner + margin

  vec3 col = vec3(0.0);
  float T = 1.0; // transmittance through the disk gas
  bool captured = false;

  float jitter = hash12(gl_FragCoord.xy + fract(uTime) * vec2(13.1, 7.7));

  for (int i = 0; i < MAX_ITER; i++) {
    if (i >= uMaxSteps) break;

    float r2 = dot(p, p);
    float r = sqrt(r2);

    if (r < RS) { captured = true; break; }                  // event horizon: black
    if (r2 > ESCAPE_R * ESCAPE_R && dot(p, v) > 0.0) break;  // escaped outward

    // adaptive step: fine near the hole, refined inside the disk slab
    float dt = clamp(0.07 * (r - 0.8), 0.02, 0.45);
    float sigma = uThickness * (0.45 + 0.07 * r);
    float rcyl = length(p.xz);
    bool nearDisk = abs(p.y) < 3.0 * sigma + 0.05 && rcyl > rin - 0.6 && rcyl < rout + 0.6;
    if (nearDisk) dt = min(dt, max(0.45 * uThickness, 0.025));
    if (i == 0) dt *= 0.5 + jitter; // hide stepping shells

    // [LENSING] Schwarzschild bending, Binet form: a = -3/2 RS h^2 p / r^5.
    // [PHOTON] rays grazing r = 1.5 RS wind around the hole and cross the
    // disk many times — the accumulated emission IS the photon ring.
    vec3 a = -1.5 * RS * h2 * p / (r2 * r2 * r);
    v += a * dt;          // semi-implicit Euler: stable for orbiting rays
    p += v * dt;

    // [PHOTON] corona — sharp emissive halo at the photon sphere (r = 1.5 rs)
    if (uRingBoost > 0.001 && T > 0.012) {
      float ringProx = exp(-pow((r - 1.5 * RS) / 0.18, 2.0));
      if (ringProx > 0.01) {
        float ringTemp = paletteBaseTemp() * 1.35;
        col += T * diskColor(ringTemp) * ringProx * 0.08 * uRingBoost * dt;
      }
    }

    if (nearDisk && T > 0.012) {
      float rr = length(p.xz);
      float dens = diskDensity(p, rr, rin, rout);
      if (dens > 1e-3) {
        // [DOPPLER] orbital speed (fraction of c, approx) and beaming factor.
        // Photon travels toward the camera along -v; gas moves along tangent.
        float beta = min(sqrt(RS / max(2.0 * (rr - RS), 0.4)), 0.72);
        vec3 tangent = normalize(vec3(p.z, 0.0, -p.x)); // prograde, matches noise spin
        float mu = dot(tangent, -normalize(v));
        float dopp = 1.0 / max(1.0 - beta * mu, 0.30);

        // [REDSHIFT] gravitational frequency factor at the emission radius
        float grav = sqrt(max(1.0 - RS / max(rr, RS + 0.05), 0.0));
        float shift = clamp(dopp * grav, 0.35, 2.4); // total observed shift

        // temperature: hotter inward (~r^-3/4), shifted by Doppler + gravity
        float temp = paletteBaseTemp() * pow(rin / rr, 0.75) * shift;

        // emissivity: brighter inward, beamed by shift^3
        float em = pow(rin / rr, 3.0) * shift * shift * shift;

        vec3 emCol = diskColor(temp) * em;
        float aDens = dens * dt;
        col += T * emCol * aDens * 2.6;
        T *= exp(-4.5 * aDens);
        if (T < 0.012) break; // optically thick — nothing behind contributes
      }
    }
  }

  // [STARS] escaped rays sample the sky with their FINAL bent direction
  if (!captured) col += T * sky(normalize(v));

  // dither against gradient banding
  col += (hash12(gl_FragCoord.yx * 1.7) - 0.5) / 255.0;

  gl_FragColor = vec4(col, 1.0);
}
