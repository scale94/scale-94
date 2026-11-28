// The collision's geometry: the numbers the collider measured, sealed with the
// accord so the chess board can choose a composition regime from them later.
// Pure: no React, DOM, GL, WASM or WebCrypto.
import { analyzeFullEdge } from '../data/nodeFeatures';
import { DOMAIN_SPHERE_MAP } from './domainSphereMap.js';

const r6 = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : null);

// result is the collider result; cosTheta is the 16-D sphere cosine.
export function geometryOf(result) {
  const sim = result?.sphereSim;
  if (typeof sim !== 'number' || !Number.isFinite(sim)) return null;
  return {
    cosTheta: r6(sim),
    novelty: r6(result.novelty),
    coherence: r6(result.coherence),
    viability: r6(result.viability),
    vClass: result.vClass ?? null,
    path: result.viaWasm ? 'wasm' : 'js',
  };
}

// Cosine between two collider domains (by index) on the sphere's feature space.
export function sphereCosine(domA, domB) {
  const sim = analyzeFullEdge(DOMAIN_SPHERE_MAP[domA].nodeId, DOMAIN_SPHERE_MAP[domB].nodeId).sim;
  // Two domains on the same sphere node come back as 1 + 1 ulp; a cosine is never above 1.
  return Math.max(-1, Math.min(1, sim));
}
