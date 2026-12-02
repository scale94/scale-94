import { describe, it, expect } from 'vitest';
import { hue01ToRgb, mixColor01 } from '../hueMix.js';
import { spinOf } from '../colliderPhases.js';

const chroma = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

describe('hue01ToRgb mirrors the shader hue2rgb', () => {
  it('known stops', () => {
    expect(hue01ToRgb(0)).toEqual([1, 0, 0]);
    const g = hue01ToRgb(1 / 3);
    expect(g[0]).toBeCloseTo(0, 9); expect(g[1]).toBeCloseTo(1, 9); expect(g[2]).toBeCloseTo(0, 9);
    const b = hue01ToRgb(2 / 3);
    expect(b[2]).toBeCloseTo(1, 9); expect(b[0]).toBeCloseTo(0, 9);
  });
});

describe('mixColor01: the cross-bond / shock colour of a pair', () => {
  it('is symmetric and in gamut', () => {
    for (const [a, b] of [[0.1, 0.6], [0.9, 0.2], [0.33, 0.34]]) {
      const m = mixColor01(a, b), n = mixColor01(b, a);
      expect(dist(m, n)).toBeLessThan(1e-9);
      for (const v of m) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    }
  });
  it('equal hues give that hue', () => {
    expect(dist(mixColor01(0.4, 0.4), hue01ToRgb(0.4))).toBeLessThan(1e-6);
  });
  it('near-opposite hues blend toward neutral instead of picking an arc', () => {
    expect(chroma(mixColor01(0, 0.5))).toBeLessThan(0.25);
    expect(chroma(mixColor01(0, 0.5))).toBeLessThan(chroma(mixColor01(0, 0.25)));
  });
  it('is continuous across the antipode (the old mixHue01 jumped 180 degrees)', () => {
    const a = mixColor01(0, 179 / 360), b = mixColor01(0, 181 / 360);
    expect(dist(a, b)).toBeLessThan(0.08);
  });
  it('close hues stay close to either parent', () => {
    expect(dist(mixColor01(0.10, 0.14), hue01ToRgb(0.12))).toBeLessThan(0.12);
  });
});

describe('spinOf: handedness from the mass asymmetry', () => {
  it('keeps the shipped signs and has no handedness when the masses are equal', () => {
    expect(spinOf(0.2, 0.7)).toBe(-1);
    expect(spinOf(0.7, 0.2)).toBe(1);
    expect(spinOf(0.4, 0.4)).toBe(0);
    expect(spinOf(0.5, 0.5 + 1e-12)).toBe(0);
  });
});
