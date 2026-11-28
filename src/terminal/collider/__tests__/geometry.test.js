import { describe, it, expect } from 'vitest';
import { geometryOf, sphereCosine } from '../geometry.js';

describe('geometryOf', () => {
  it('reads sphereSim as cosTheta and names the path', () => {
    const base = { sphereSim: 0.123456789, novelty: 0.5, coherence: 0.25, viability: 3.14159265, vClass: 'COMPLEMENTARY' };
    expect(geometryOf({ ...base, viaWasm: true })).toEqual({
      cosTheta: 0.123457, novelty: 0.5, coherence: 0.25, viability: 3.141593, vClass: 'COMPLEMENTARY', path: 'wasm',
    });
    expect(geometryOf({ ...base, viaWasm: false }).path).toBe('js');
    expect(geometryOf(base).path).toBe('js');
  });

  it('returns null when sphereSim is missing or not finite', () => {
    expect(geometryOf({ novelty: 0.5 })).toBeNull();
    expect(geometryOf({ sphereSim: NaN })).toBeNull();
    expect(geometryOf(null)).toBeNull();
  });
});

describe('sphereCosine', () => {
  it('is a finite cosine in [-1, 1] and symmetric', () => {
    const c = sphereCosine(0, 5);
    expect(Number.isFinite(c)).toBe(true);
    expect(Math.abs(c)).toBeLessThanOrEqual(1);
    expect(sphereCosine(5, 0)).toBeCloseTo(c, 10);
  });
});
