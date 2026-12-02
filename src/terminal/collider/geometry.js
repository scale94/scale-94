// The collision's geometry: the numbers the collider measured, sealed with the
// accord so the chess board can choose a composition regime from them later.
// Pure: no React, DOM, GL, WASM or WebCrypto.
import { analyzeFullEdge, cosineSim, FEATURES, NODE_IDX } from '../data/nodeFeatures';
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

// ── The one geometry (spec: one source, both kernel paths) ───────────────────
// Every geometric number the collider shows or seals comes from here, computed
// from the two domains' 32-D sphere feature vectors. The WASM kernel still
// supplies its text (attention, OCK); it no longer supplies geometry, because
// its 1536-D cosine decoheres and the JS path used different formulas
// (novelty = 1 - cos, viability = 0.5 for every pair).
//
//   cosTheta   cosine of the two vectors, clamped to [-1, 1]
//   angle      degrees
//   novelty    sin(theta) = ‖P⊥‖/‖A‖, the kernel's own definition
//   coherence  alignment, max(0, cos)
//   viability  ‖S‖ x coherence, ‖S‖ = ‖P⊥‖ cos^(1/3) (kernel §5), times
//              VIABILITY_SCALE so the kernel's class bands (8 / 4 / 1.5) stay
//              meaningful on the 32-D vectors' smaller norms (about 1.1-2.8).
//              VIABILITY_SCALE is a tuning constant, not a measured quantity.
export const VIABILITY_SCALE = 8;
export const VIABILITY_BANDS = Object.freeze({ crystalline: 8, superfluid: 4, substrate: 1.5 });

export function viabilityClass(v) {
  if (v > VIABILITY_BANDS.crystalline) return 'CRYSTALLINE';
  if (v > VIABILITY_BANDS.superfluid) return 'SUPERFLUID';
  if (v > VIABILITY_BANDS.substrate) return 'SUBSTRATE';
  return 'DECOHERENT';
}

export function collisionGeometry(vecA, vecB) {
  if (!vecA || !vecB) return null;
  const nA = Math.sqrt(Array.from(vecA).reduce((s, v) => s + v * v, 0));
  const nB = Math.sqrt(Array.from(vecB).reduce((s, v) => s + v * v, 0));
  if (!(nA > 0) || !(nB > 0)) return null;
  const cosTheta = Math.max(-1, Math.min(1, cosineSim(vecA, vecB)));
  if (!Number.isFinite(cosTheta)) return null;
  const novelty = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
  const coherence = Math.max(0, cosTheta);
  const proj = ((nA + nB) / 2) * novelty;          // symmetric stand-in for ‖A‖
  const viability = VIABILITY_SCALE * proj * Math.cbrt(coherence) * coherence;
  return {
    cosTheta,
    angle: Math.acos(cosTheta) * (180 / Math.PI),
    novelty, coherence, viability, projNorm: proj,
    vClass: viabilityClass(viability),
    normA: nA, normB: nB,
  };
}

// By collider domain index, through the sphere map.
export function collisionGeometryOf(domA, domB) {
  const a = FEATURES[NODE_IDX[DOMAIN_SPHERE_MAP[domA]?.nodeId]];
  const b = FEATURES[NODE_IDX[DOMAIN_SPHERE_MAP[domB]?.nodeId]];
  return collisionGeometry(a, b);
}
