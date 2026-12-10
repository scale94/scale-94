// src/terminal/mercury/planet/clodGeometry.js — a lump of soil: an icosphere pushed into big lumps, knobs and grit.
// Unit sized: no vertex reaches past ROCK_BOUND, the bound the sim sinks and sizes the clod by.

import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROCK_BOUND } from './visitorSim';

const hash = (x, y, z, seed) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 53.3) * 43758.5453123;
  return h - Math.floor(h);
};
const mix = (a, b, t) => a + (b - a) * t;

function noise(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(x - xi), v = s(y - yi), w = s(z - zi);
  const at = (i, j, k) => hash(xi + i, yi + j, zi + k, seed);
  return mix(
    mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v),
    mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v),
    w,
  ) * 2 - 1;
}

export function buildClodGeometry(seed, detail) {
  const base = new THREE.IcosahedronGeometry(1, detail);
  base.deleteAttribute('normal');
  base.deleteAttribute('uv');
  const geo = mergeVertices(base);
  base.dispose();
  const pos = geo.attributes.position;
  const radius = new Float32Array(pos.count);
  const cavity = new Float32Array(pos.count);
  let max = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const big = noise(x * 1.4, y * 1.4, z * 1.4, seed);
    // |noise| gives rounded knobs parted by sharp creases: the crumb structure of soil
    const knob = Math.abs(noise(x * 2.9, y * 2.9, z * 2.9, seed + 1));
    const grit = noise(x * 7, y * 7, z * 7, seed + 2);
    radius[i] = 1 + 0.34 * big + 0.34 * (knob - 0.3) + 0.07 * grit;
    cavity[i] = Math.min(1, Math.max(0, 0.25 + 1.8 * knob + 0.2 * grit)); // 0 down in a crease, 1 on a knob
    if (radius[i] > max) max = radius[i];
  }
  const k = ROCK_BOUND / max;
  for (let i = 0; i < pos.count; i++) {
    const r = radius[i] * k;
    pos.setXYZ(i, pos.getX(i) * r, pos.getY(i) * r, pos.getZ(i) * r);
  }
  geo.setAttribute('cavity', new THREE.BufferAttribute(cavity, 1));
  geo.computeVertexNormals();
  return geo;
}
