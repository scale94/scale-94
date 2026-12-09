import { describe, it, expect } from 'vitest';
import { flowPhases } from '../flowPhase';

describe('flowPhases', () => {
  it('two phases half a cycle apart over the span', () => {
    expect(flowPhases(0, 12)).toEqual([0, 0.5]);
    const [a, b] = flowPhases(6, 12);
    expect(a).toBeCloseTo(0.5, 12);
    expect(b).toBeCloseTo(0, 12);
  });

  it('both always in [0, 1)', () => {
    for (const d of [0, 1e-9, 3, 11.999, 12, 13.7, 600.25, 1e6]) {
      for (const p of flowPhases(d, 12)) {
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThan(1);
      }
    }
  });
});
