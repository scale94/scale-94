// src/terminal/mercury/planet/clodShader.js — soil: uneven brown, dark creases, a grainy surface, a few pale flecks of
// grit; lit by the planet's sun with enough fill from the viewer's side that it never reads as a black hole.
// Both passes write sRGB themselves, like the planet, and are depth-sorted against it.

import { glf, v3 } from '../../gl/glf';

export const SOIL_DARK = [0.045, 0.026, 0.015];
export const SOIL_LIGHT = [0.17, 0.098, 0.052];
export const SOIL_GRIT = [0.32, 0.25, 0.17];
export const SOIL_FILL = 0.3;              // viewer-side fill, as a share of the sun
export const DUST_COL = [0.24, 0.16, 0.1];
export const DUST_A = 0.85;
export const DUST_GRAIN_PX = 1.5;         // a dust puff is a cluster of grains this big, never a soft round dot

const SRGB = `vec3 toSrgb(vec3 c) {
  c = max(c, 0.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}`;

export const CLOD_VS = /* glsl */ `
attribute float cavity;
attribute float aShade;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vWorld;
varying mat3 vRot;
varying float vCavity;
varying float vShade;
void main() {
  mat3 m = mat3(instanceMatrix);
  vRot = mat3(normalize(m[0]), normalize(m[1]), normalize(m[2]));
  vN = normal;
  vObj = position + aShade * 17.0;
  vCavity = cavity;
  vShade = aShade;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const CLOD_FS = /* glsl */ `
uniform vec3 uSunDir;
uniform float uSunIrr;
uniform float uExposure;
varying vec3 vObj;
varying vec3 vN;
varying vec3 vWorld;
varying mat3 vRot;
varying float vCavity;
varying float vShade;

const vec3 SOIL_DARK = ${v3(SOIL_DARK)};
const vec3 SOIL_LIGHT = ${v3(SOIL_LIGHT)};
const vec3 SOIL_GRIT = ${v3(SOIL_GRIT)};
const float SOIL_FILL = ${glf(SOIL_FILL)};

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float grain(vec3 p) { return 0.65 * vn(p * 5.0) + 0.35 * vn(p * 11.0); }
${SRGB}
void main() {
  float g = grain(vObj);
  const float E = 0.04;
  vec3 slope = vec3(grain(vObj + vec3(E, 0, 0)), grain(vObj + vec3(0, E, 0)), grain(vObj + vec3(0, 0, E))) - g;
  vec3 n = normalize(vRot * normalize(normalize(vN) - slope / E * 0.22));
  vec3 view = normalize(cameraPosition - vWorld);

  float patchy = vn(vObj * 2.3);
  vec3 albedo = mix(SOIL_DARK, SOIL_LIGHT, clamp(patchy * 1.5 - 0.35 + (g - 0.5) * 1.1 + (vShade - 0.5) * 0.4, 0.0, 1.0));
  albedo = mix(albedo, SOIL_GRIT, smoothstep(0.8, 0.9, vn(vObj * 8.0 + 3.7)));
  float ao = mix(0.35, 1.0, vCavity);

  float key = uSunIrr * uExposure;
  float sun = max(dot(n, uSunDir), 0.0);
  float fill = SOIL_FILL * (0.35 + 0.65 * max(dot(n, normalize(view + vec3(-0.35, 0.55, 0.0))), 0.0));
  vec3 c = albedo * ao * key * (sun * vec3(1.0, 0.95, 0.86) + fill * vec3(1.0, 0.9, 0.8));
  gl_FragColor = vec4(toSrgb(c / (1.0 + 0.35 * c)), 1.0);
}
`;

export const DUST_VS = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
uniform float uHalfH;
varying float vAlpha;
varying float vPx;
varying float vSeed;
void main() {
  vAlpha = aAlpha;
  vSeed = fract(aSize * 7919.0) * 113.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(2.0 * aSize * projectionMatrix[1][1] * uHalfH / gl_Position.w, 1.0);
  vPx = gl_PointSize;
}
`;

export const DUST_FS = /* glsl */ `
uniform float uSunIrr;
uniform float uExposure;
varying float vAlpha;
varying float vPx;
varying float vSeed;
const float DUST_GRAIN_PX = ${glf(DUST_GRAIN_PX)};
const vec3 DUST_COL = ${v3(DUST_COL)};
const float DUST_A = ${glf(DUST_A)};
${SRGB}
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  vec2 cell = floor(gl_PointCoord * max(vPx / DUST_GRAIN_PX, 1.0)) + vSeed;
  float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  // scattered grains over a faint haze
  float a = vAlpha * DUST_A * max(1.0 - dot(q, q), 0.0) * (0.07 + 0.93 * step(0.72, h));
  if (a <= 0.004) discard;
  vec3 c = DUST_COL * uSunIrr * uExposure * (0.5 + 0.7 * fract(h * 7.31));
  gl_FragColor = vec4(toSrgb(c / (1.0 + 0.35 * c)), a);
}
`;
