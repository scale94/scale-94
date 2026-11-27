import { describe, it, expect } from 'vitest';
import {
  crystallizeLabel, sealToCrystallize, CRYSTALLIZE_READY, UNSEALED_SHORT,
} from '../crystallizeState.js';

const FP = '63ad5b41' + '0123456789abcdef01234567';

describe('crystallizeState — one state, two triggers (P4 ruling 0d)', () => {
  it('names each status exactly', () => {
    expect(crystallizeLabel(CRYSTALLIZE_READY)).toBe('◈ CRYSTALLIZE');
    expect(crystallizeLabel({ status: 'sealing' })).toBe('SEALING…');
    expect(crystallizeLabel({ status: 'sealed', fp: FP })).toBe('✓ SEALED · FP 63ad 5b41');
    expect(crystallizeLabel({ status: 'unsealed', reason: 'no-webcrypto' })).toBe('UNSEALED — no WebCrypto');
  });

  it('every reason the card names has a short form; an unknown one reads as a failed seal', () => {
    expect(Object.keys(UNSEALED_SHORT).sort()).toEqual(['error', 'no-webcrypto', 'volatile-kept', 'wasm-unavailable']);
    expect(crystallizeLabel({ status: 'unsealed', reason: 'wasm-unavailable' })).toBe('UNSEALED — kernel did not load');
    expect(crystallizeLabel({ status: 'unsealed', reason: 'error' })).toBe('UNSEALED — seal failed');
    expect(crystallizeLabel({ status: 'unsealed', reason: 'volatile-kept' })).toBe('UNSEALED — storage unavailable');
    expect(crystallizeLabel({ status: 'unsealed', reason: 'cosmic-ray' })).toBe('UNSEALED — seal failed');
  });

  it('maps sealAccordForSpine results', () => {
    expect(sealToCrystallize({ state: 'sealed', fp: FP })).toEqual({ status: 'sealed', fp: FP });
    expect(sealToCrystallize({ state: 'unsealed', reason: 'no-webcrypto' })).toEqual({ status: 'unsealed', reason: 'no-webcrypto' });
    expect(sealToCrystallize(null)).toEqual({ status: 'unsealed', reason: 'error' });
  });
});
