// /SCENT chess board (spec 2026-11-29 §5.2): stages that turn the sealed
// collision geometry into a composition. This first stage picks the regime.
// Pure: no React, DOM, GL, WASM or WebCrypto.
import { REGIME_COS } from './compoundingProfile';

const MIDDLEGAME = (reason) => ({ regime: 'MIDDLEGAME', cosTheta: null, reason });

// geometry: the sealed { cosTheta, ... } or nothing for an old / unsealed accord.
// Never throws; anything that is not a real cosine falls to MIDDLEGAME.
export function resolveArchitecture(geometry) {
  if (geometry === undefined || geometry === null) return MIDDLEGAME('unsealed');
  const cos = typeof geometry === 'object' ? geometry.cosTheta : undefined;
  if (typeof cos !== 'number' || !Number.isFinite(cos) || Math.abs(cos) > 1) return MIDDLEGAME('malformed');
  if (cos < REGIME_COS.avantBelow) return { regime: 'AVANT_GARDE', cosTheta: cos, reason: 'geometry' };
  if (cos < REGIME_COS.grandmasterBelow) return { regime: 'GRANDMASTER', cosTheta: cos, reason: 'geometry' };
  return { regime: 'MIDDLEGAME', cosTheta: cos, reason: 'geometry' };
}
