// veinShaders.js — river veins as screen-space ribbons (spec §2.1, §2.2). No
// imports, so scripts/oceanShaders.mjs can load it in Node and compile it in
// real Chrome. Geometry and colour come from veinGeometry.buildVeins; this only
// shapes the cross-section (core + halo) and, for the active vein, multiplies
// in the downstream carrier — the GLSL twin of veinPulse.pulseAt.

export const VEIN_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec3 aArc;   // sPx, side (-1 | +1), lambdaPx
out vec4 vColor;
out float vS;
out float vSide;
out float vLambda;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
  vColor = aColor;
  vS = aArc.x;
  vSide = aArc.y;
  vLambda = aArc.z;
}`;

export const VEIN_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in float vS;
in float vSide;
in float vLambda;
uniform float uCoreFrac;  // core width / (core + halo); 1 = a bare hairline
uniform float uHalo;      // halo brightness relative to the core
uniform float uCarrierOn; // 0 | 1
uniform float uCrest;     // fract(hz * tSec), wall clock
uniform float uAmp;
uniform float uBase;
uniform float uTail;
uniform float uAaPx;
uniform vec3 uTint;
uniform float uCrestWhite; // a crest burns toward white by this much
uniform float uTintMix;
out vec4 outColor;

float pulseAt(float x, float aa) { return smoothstep(0.0, aa, x) * exp(-uTail * x); }

void main() {
  float across = abs(vSide);
  float fw = max(fwidth(across), 1e-4);
  // The core never shrinks under AA (a 1 px hairline stays 1 px); only its outer edge softens into the halo.
  float core = 1.0 - smoothstep(uCoreFrac, uCoreFrac + fw, across);
  float t = clamp((across - uCoreFrac) / max(1.0 - uCoreFrac, 1e-4), 0.0, 1.0);
  float halo = uCoreFrac < 1.0 ? uHalo * (1.0 - t) * (1.0 - t) : 0.0;
  float cover = max(core, halo);
  vec3 rgb = vColor.rgb;
  float gain = 1.0;
  if (uCarrierOn > 0.5) {
    float x = fract(uCrest - vS / vLambda);
    float pk = pulseAt(x, uAaPx / vLambda);
    gain = uBase + uAmp * pk;
    rgb = mix(rgb, uTint, uTintMix);
    rgb = rgb * gain + vec3(uCrestWhite * pk);
    gain = 1.0;
  }
  outColor = vec4(rgb * gain, vColor.a * cover);
}`;
