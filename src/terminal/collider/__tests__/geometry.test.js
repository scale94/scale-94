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

import { collisionGeometry, collisionGeometryOf, VIABILITY_SCALE } from '../geometry.js';

describe('collisionGeometry (one source for both kernel paths)', () => {
  const A = [1, 0, 0, 0];
  it('orthogonal vectors: cos 0, 90 deg, novelty 1, no viability', () => {
    const g = collisionGeometry(A, [0, 1, 0, 0]);
    expect(g.cosTheta).toBeCloseTo(0, 12);
    expect(g.angle).toBeCloseTo(90, 9);
    expect(g.novelty).toBeCloseTo(1, 12);
    expect(g.coherence).toBe(0);
    expect(g.viability).toBe(0);
    expect(g.vClass).toBe('DECOHERENT');
  });
  it('identical vectors: cos 1, novelty 0, viability 0 (nothing new)', () => {
    const g = collisionGeometry([2, 1, 0], [2, 1, 0]);
    expect(g.cosTheta).toBeCloseTo(1, 12);
    expect(g.novelty).toBeCloseTo(0, 6);
    expect(g.viability).toBeCloseTo(0, 6);
  });
  it('novelty is sin(theta), the Rust definition ‖P⊥‖/‖A‖', () => {
    const g = collisionGeometry([1, 0], [1, 1]);
    expect(g.cosTheta).toBeCloseTo(Math.SQRT1_2, 12);
    expect(g.novelty).toBeCloseTo(Math.SQRT1_2, 12);
  });
  it('is symmetric and never leaves [-1,1] / finite', () => {
    const a = [0.3, 0.9, 0.1], b = [0.7, 0.2, 0.5];
    const { normA: _a, normB: _b, ...ab } = collisionGeometry(a, b);
    const { normA: _c, normB: _d, ...ba } = collisionGeometry(b, a);
    expect(ab).toEqual(ba);
    const g = collisionGeometry([1, 2, 3], [2, 4, 6.0000000001]);
    expect(g.cosTheta).toBeLessThanOrEqual(1);
    expect(Number.isFinite(g.viability)).toBe(true);
  });
  it('viability is not constant across pairs (the old JS path pinned it to 0.5)', () => {
    const vs = new Set();
    for (const [a, b] of [[0, 5], [3, 40], [12, 60], [7, 70]]) vs.add(collisionGeometryOf(a, b).viability);
    expect(vs.size).toBeGreaterThan(1);
  });
  it('zero vector yields nulls rather than NaN', () => {
    expect(collisionGeometry([0, 0], [1, 1])).toBeNull();
  });
  it('collisionGeometryOf agrees with sphereCosine on cosTheta', () => {
    expect(collisionGeometryOf(0, 5).cosTheta).toBeCloseTo(sphereCosine(0, 5), 12);
    expect(collisionGeometryOf(3, 75).cosTheta).toBeCloseTo(sphereCosine(3, 75), 12);
  });
  it('geometryOf reads the unified fields and names the path', () => {
    const g = collisionGeometryOf(0, 5);
    const sealed = geometryOf({ sphereSim: g.cosTheta, novelty: g.novelty, coherence: g.coherence, viability: g.viability, vClass: g.vClass, viaWasm: true });
    expect(sealed.cosTheta).toBe(Math.round(g.cosTheta * 1e6) / 1e6);
    expect(VIABILITY_SCALE).toBeGreaterThan(0);
  });
});
