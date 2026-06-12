// Trivial fullscreen-quad vertex shader.
// PlaneGeometry(2, 2) spans [-1, 1] in x/y, so position maps straight to clip space —
// the perspective camera is ignored here; it only feeds the fragment shader uniforms.
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
