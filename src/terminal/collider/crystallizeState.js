// crystallizeState.js — the one crystallize state both triggers render from
// (scent-aether P4 ruling 0d): the crosshair reticle and the bottom button.
//
//   ready → sealing → sealed | unsealed
//
// Pure. The fingerprint format is the card badge's own (`formatFingerprint`,
// first two groups), so the reticle and the card can never disagree.
import { formatFingerprint } from '../lib/identityVault.js';

export const CRYSTALLIZE_READY = Object.freeze({ status: 'ready' });

/** Short forms of the card's UNSEALED badges — the full sentence stays on the card. */
export const UNSEALED_SHORT = Object.freeze({
  'no-webcrypto': 'no WebCrypto',
  'wasm-unavailable': 'kernel did not load',
  error: 'seal failed',
  'volatile-kept': 'storage unavailable',
});

export function crystallizeLabel(state) {
  switch (state?.status) {
    case 'sealing': return 'SEALING…';
    case 'sealed': return `✓ SEALED · FP ${formatFingerprint(state.fp).slice(0, 9)}`;
    case 'unsealed': return `UNSEALED — ${UNSEALED_SHORT[state.reason] ?? UNSEALED_SHORT.error}`;
    default: return '◈ CRYSTALLIZE';
  }
}

/** sealAccordForSpine's result → a crystallize state. */
export function sealToCrystallize(seal) {
  if (seal?.state === 'sealed') return { status: 'sealed', fp: seal.fp };
  return { status: 'unsealed', reason: seal?.reason ?? 'error' };
}
