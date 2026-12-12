// src/terminal/mercury/planet/planetMapLoader.js — fetches and decodes the MESSENGER/USGS maps, once per page.
//
// Two reasons it is not THREE.TextureLoader (perf/mercury-mobile-load, phone traces 2026-12):
//  1. It starts at module load (MercuryCanvas kicks it), not in a mount effect that waits behind the first draw's
//     ~320 ms program link — the fetch used to start ~340 ms late.
//  2. createImageBitmap decodes the webp OFF the main thread. A plain <img> decodes lazily inside texImage2D, on the
//     main thread, at first use: the ~400 ms (once 2 s) hitch on the first textured frame.
// Same pixels as before: three sets UNPACK_COLORSPACE_CONVERSION NONE and no premultiply for these textures, and
// WebGL ignores UNPACK_FLIP_Y for an ImageBitmap, so the flip is asked of the decoder instead (and tex.flipY = false).
import * as THREE from 'three';
import { loadMark } from './loadMarks';

const BITMAP_OPTIONS = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const cache = new Map(); // `${albedo}|${dem}` -> Promise<{ albedo, dem }>; sources are ImageBitmap (or <img> where unsupported)

function fetchImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function fetchSource(url) {
  const canDecodeOffThread = typeof fetch === 'function' && typeof createImageBitmap === 'function';
  if (!canDecodeOffThread) return fetchImage(url);
  return fetch(url)
    .then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.blob(); })
    .then((blob) => createImageBitmap(blob, BITMAP_OPTIONS))
    .catch(() => fetchImage(url)); // an option set the browser refuses: the old path, still correct
}

// set: one entry of MAPS ({ albedo, dem, ... }). Idempotent; safe to call from anywhere, any number of times.
export function preloadPlanetMaps(set) {
  const key = `${set.albedo}|${set.dem}`;
  let p = cache.get(key);
  if (!p) {
    loadMark('maps-fetch-start');
    p = Promise.all([
      fetchSource(set.albedo).then((s) => { loadMark('albedo-ready', `${s.width ?? s.naturalWidth}x${s.height ?? s.naturalHeight}`); return s; }),
      fetchSource(set.dem).then((s) => { loadMark('dem-ready', `${s.width ?? s.naturalWidth}x${s.height ?? s.naturalHeight}`); return s; }),
    ]).then(([albedo, dem]) => ({ albedo, dem }));
    p.catch(() => cache.delete(key)); // a failed fetch can be retried by the next mount
    cache.set(key, p);
  }
  return p;
}

// A fresh texture over a cached source: the caller owns (and disposes) the texture, the source stays cached.
export function planetMapTexture(source, srgb) {
  const tex = new THREE.Texture(source);
  tex.flipY = !(typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
