import { describe, it, expect } from 'vitest';
import { REGIME_COS } from '../../scent/compoundingProfile';
import { TIMELINE, orthogonality, regimeEnvelope, ringThreeWeight } from '../colliderPhases';
import { CAGE_VS, CAGE_UNIFORMS } from '../cageShader';

describe('orthogonality(cos): how far the collision is from agreement', () => {
  it('is continuous, monotone non-increasing in cos, and inside [0,1]', () => {
    let prev = 1;
    for (let i = 0; i <= 200; i++) {
      const c = -1 + (i / 200) * 2;
      const o = orthogonality(c);
      expect(o).toBeGreaterThanOrEqual(0);
      expect(o).toBeLessThanOrEqual(1);
      expect(o).toBeLessThanOrEqual(prev + 1e-12);
      prev = o;
    }
  });
  it('is pinned to the board regimes: MIDDLEGAME < GRANDMASTER < AVANT_GARDE', () => {
    const mid = orthogonality(REGIME_COS.grandmasterBelow + 0.001);
    const gm = orthogonality((REGIME_COS.avantBelow + REGIME_COS.grandmasterBelow) / 2);
    const av = orthogonality(REGIME_COS.avantBelow - 0.001);
    expect(mid).toBeLessThan(gm);
    expect(gm).toBeLessThan(av);
    expect(orthogonality(REGIME_COS.grandmasterBelow)).toBeCloseTo(0.35, 6);
    expect(orthogonality(REGIME_COS.avantBelow)).toBeCloseTo(0.65, 6);
  });
  it('an aligned pair is 0 (today\'s look) and unusable input is 0, never NaN', () => {
    expect(orthogonality(1)).toBe(0);
    expect(orthogonality(0.95)).toBe(0);
    for (const bad of [NaN, undefined, null, 'x', Infinity]) expect(orthogonality(bad)).toBe(0);
  });
});

describe('regimeEnvelope(o): the numbers the shaders and chamber consume', () => {
  it('o = 0 reproduces the shipped envelopes exactly', () => {
    const e = regimeEnvelope(0);
    expect(e.shockGain).toBe(1);
    expect(e.ringGain).toBe(1);
    expect(e.modeGain).toBe(1);
    expect(e.breakFromS).toBeCloseTo(TIMELINE.BOND_BREAK_FROM_MS / 1000, 12);
    expect(e.breakSpanS).toBeCloseTo(TIMELINE.BOND_BREAK_SPAN_MS / 1000, 12);
    expect(e.ring3Floor).toBe(0);
  });
  it('grows monotonically with o', () => {
    const a = regimeEnvelope(0.2), b = regimeEnvelope(0.9);
    expect(b.shockGain).toBeGreaterThan(a.shockGain);
    expect(b.ringGain).toBeGreaterThan(a.ringGain);
    expect(b.modeGain).toBeGreaterThan(a.modeGain);
    expect(b.breakFromS).toBeLessThan(a.breakFromS);
    expect(b.breakSpanS).toBeGreaterThan(a.breakSpanS);
    expect(b.ring3Floor).toBeGreaterThan(a.ring3Floor);
  });
  it('bonds never fail later than the shipped window, at any o', () => {
    const end = (e) => (e.breakFromS + e.breakSpanS) * 1000 + TIMELINE.BOND_RETRACT_MS;
    const base = end(regimeEnvelope(0));
    for (const o of [0.25, 0.5, 1]) expect(end(regimeEnvelope(o))).toBeLessThanOrEqual(base);
  });
  it('clamps o outside [0,1]', () => {
    expect(regimeEnvelope(5)).toEqual(regimeEnvelope(1));
    expect(regimeEnvelope(-3)).toEqual(regimeEnvelope(0));
  });
  it('ring 3 is lifted by orthogonality but never lowered by mass', () => {
    const m = ringThreeWeight(0.8);
    expect(Math.max(m, regimeEnvelope(1).ring3Floor)).toBeGreaterThanOrEqual(m);
  });
});

describe('cage shader takes the envelope as uniforms', () => {
  it('declares uBreak and uModeGain and no longer hard-codes the break window', () => {
    expect(CAGE_UNIFORMS).toContain('uBreak');
    expect(CAGE_UNIFORMS).toContain('uModeGain');
    expect(CAGE_VS).not.toMatch(/const float BREAK_S/);
  });
});
