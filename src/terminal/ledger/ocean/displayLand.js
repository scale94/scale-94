// displayLand.js — a finer land mask for drawing only (author ruling
// 2026-12-09: basin framing). The sim's 512 × 256 grid (0.7°/cell) reads as a
// staircase coast once the camera frames a basin; the composite blends this
// 2048 × 1024 mask (0.18°/texel) in as it zooms. Same Natural Earth 110m land
// and rasteriser as the sim's mask; the physics never reads it.

import { LAT_LIMIT, makeGrid } from './grid';
import { landRings, planarRings, rasterizeLand } from './landMask';

export const DISPLAY_LAND_NX = 2048;
export const DISPLAY_LAND_NY = DISPLAY_LAND_NX / 2;

// Squared 1D distance transform (Felzenszwalb & Huttenlocher), in place on f.
function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      if (s > z[k]) break;
      k--;
    }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
  for (let q = 0; q < n; q++) f[q] = d[q];
}

// Euclidean distance (texels) from every texel to the nearest texel where feature(k).
function distanceTo(nx, ny, feature) {
  const BIG = 1e12;
  const g = new Float64Array(nx * ny);
  for (let k = 0; k < g.length; k++) g[k] = feature(k) ? 0 : BIG;
  const m = Math.max(nx, ny);
  const f = new Float64Array(m); const d = new Float64Array(m);
  const v = new Int32Array(m); const z = new Float64Array(m + 1);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) f[j] = g[j * nx + i];
    edt1d(f, ny, d, v, z);
    for (let j = 0; j < ny; j++) g[j * nx + i] = f[j];
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) f[i] = g[j * nx + i];
    edt1d(f, nx, d, v, z);
    for (let i = 0; i < nx; i++) g[j * nx + i] = Math.sqrt(f[i]);
  }
  return g;
}

// Coast segments in texel coordinates (texel centres at integers), bucketed
// by BUCKET texels with a SDF_RANGE + 1 margin: what each texel near the coast
// measures its distance to. The polar rows the sim fills (|lat| > LAT_LIMIT)
// get their own edge so their distance follows that line too.
const BUCKET = 8;
function coastBuckets(nx, ny) {
  const tx = (lon) => ((lon + 180) / 360) * nx - 0.5;
  const ty = (lat) => ((lat + 90) / 180) * ny - 0.5;
  const segs = [];
  for (const r of planarRings(landRings())) {
    for (let k = 0, m = r.length - 1; k < r.length; m = k++) {
      segs.push([tx(r[m][0]), ty(r[m][1]), tx(r[k][0]), ty(r[k][1])]);
    }
  }
  for (const lat of [-LAT_LIMIT, LAT_LIMIT]) segs.push([-1, ty(lat), nx, ty(lat)]);
  const bx = Math.ceil(nx / BUCKET); const by = Math.ceil(ny / BUCKET);
  const buckets = Array.from({ length: bx * by }, () => []);
  const pad = SDF_RANGE + 1;
  for (const sg of segs) {
    const x0 = Math.max(0, Math.floor((Math.min(sg[0], sg[2]) - pad) / BUCKET));
    const x1 = Math.min(bx - 1, Math.floor((Math.max(sg[0], sg[2]) + pad) / BUCKET));
    const y0 = Math.max(0, Math.floor((Math.min(sg[1], sg[3]) - pad) / BUCKET));
    const y1 = Math.min(by - 1, Math.floor((Math.max(sg[1], sg[3]) + pad) / BUCKET));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) buckets[y * bx + x].push(sg);
  }
  return { buckets, bx };
}

function segDist(px, py, [ax, ay, bx, by]) {
  const dx = bx - ax; const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Signed distance to the coast in texels, + on land, clamped to ±SDF_RANGE and
// stored 0..255 (128 = the coast). The sign is the raster's (exact at texel
// centres); the distance is to the vector coastline, so straight coast
// segments draw as straight lines — a distance taken from the raster itself
// would keep its stairs.
export const SDF_RANGE = 8;
let cached = null;

/** Row 0 = south; an R8 texture of the clamped signed distance. Built once (~0.5 s). */
export function displayLandMask() {
  if (cached) return cached;
  const nx = DISPLAY_LAND_NX; const ny = DISPLAY_LAND_NY;
  const land = rasterizeLand(makeGrid(nx, ny), landRings());
  const toSea = distanceTo(nx, ny, (k) => !land[k]);
  const toLand = distanceTo(nx, ny, (k) => land[k]);
  const { buckets, bx } = coastBuckets(nx, ny);
  const out = new Uint8Array(land.length);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const near = land[k] ? toSea[k] : toLand[k];
      let d = SDF_RANGE;
      if (near <= SDF_RANGE + 1) {
        for (const sg of buckets[Math.floor(j / BUCKET) * bx + Math.floor(i / BUCKET)]) {
          const e = segDist(i, j, sg);
          if (e < d) d = e;
        }
      }
      const sd = land[k] ? d : -d;
      out[k] = Math.round(((sd + SDF_RANGE) / (2 * SDF_RANGE)) * 255);
    }
  }
  cached = out;
  return out;
}

/** 0 at the world view, 1 from 4× zoom: how much of the fine mask to draw. */
export function displayLandMix(span) {
  const zoom = 360 / span;
  return Math.min(1, Math.max(0, (zoom - 2) / 2));
}
