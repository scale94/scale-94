import { describe, it, expect } from 'vitest';
import {
  PULSE, wavelengthPx, pulseAt, crestOffset, mouthPhase, mouthEnvelope, mouthGain,
  bloomAt, parcelCarrier, bloomScale, PULSE_VETO,
} from '../veinPulse';

describe('vein pulse maths', () => {
  it('wavelength is a quarter of the on-screen course, clamped to 18–48 px', () => {
    expect(wavelengthPx(10)).toBe(18);
    expect(wavelengthPx(1000)).toBe(48);
    expect(wavelengthPx(120)).toBe(30);
  });

  it('pulse: anti-aliased head, bright just behind the crest, tail fading upstream', () => {
    expect(pulseAt(0.0005, 0.05)).toBeLessThan(0.02);
    expect(pulseAt(0.06, 0.05)).toBeGreaterThan(pulseAt(0.5, 0.05));
    expect(pulseAt(0.99, 0.05)).toBeLessThan(0.01);
  });

  it('crest offset runs on wall seconds at hz', () => {
    expect(Math.abs(crestOffset(10, 1.6))).toBeLessThan(1e-9);
    expect(crestOffset(0.3125, 1.6)).toBeCloseTo(0.5, 9);
  });

  it('mouth phase is 0 as a crest reaches the mouth', () => {
    const coursePx = 300; const lambda = 30; const hz = PULSE.hz;
    const t = (coursePx / lambda) / hz;
    const ph = mouthPhase(t, hz, coursePx, lambda);
    expect(Math.min(ph, 1 - ph)).toBeLessThan(1e-9);
    expect(mouthEnvelope(0)).toBe(1);
  });

  it('mouth gain is mean-preserving over a cycle and never negative', () => {
    let sum = 0; let min = Infinity;
    for (let i = 0; i < 1000; i++) { const g = mouthGain((i + 0.5) / 1000); sum += g; min = Math.min(min, g); }
    expect(sum / 1000).toBeCloseTo(1, 3);
    expect(min).toBeGreaterThanOrEqual(0);
  });
});

describe('bloomAt', () => {
  it('is full at the crest arrival, faint by half a cycle, and fades monotonically', () => {
    expect(bloomAt(0)).toEqual({ sizePx: 22, alpha: 1 });
    const half = bloomAt(0.5);
    expect(half.sizePx).toBeGreaterThan(6);
    expect(half.sizePx).toBeLessThan(22);
    expect(half.alpha).toBeLessThan(0.2);
    let prev = bloomAt(0);
    for (let p = 0.05; p < 1; p += 0.05) {
      const b = bloomAt(p);
      expect(b.sizePx).toBeLessThanOrEqual(prev.sizePx);
      expect(b.alpha).toBeLessThanOrEqual(prev.alpha);
      prev = b;
    }
  });
});

describe('parcelCarrier', () => {
  it('is near 1 just behind a crest and low in the trough: the GLSL carrier over (base + amp)', () => {
    const lambda = 30;
    const crest = 0.25;                       // x = fract(crest − s/λ); the front passes x = aa
    const atCrest = parcelCarrier((crest - 1.5 / lambda) * lambda, { crest, lambdaPx: lambda });
    expect(atCrest).toBeGreaterThan(0.8);
    expect(atCrest).toBeLessThanOrEqual(1);
    const trough = parcelCarrier((crest + 0.1) * lambda, { crest, lambdaPx: lambda });   // x = fract(−0.1) = 0.9
    expect(trough).toBeCloseTo((PULSE.base + PULSE.amp * pulseAt(0.9, 1.5 / lambda)) / (PULSE.base + PULSE.amp), 6);
    expect(trough).toBeLessThan(0.5);
  });
});

describe('bloomScale', () => {
  it('shrinks the mouth bloom in proportion on narrow heroes, never above 1', () => {
    expect(bloomScale(1024)).toBe(1);
    expect(bloomScale(2000)).toBe(1);
    expect(bloomScale(390)).toBeCloseTo(390 / 1024, 6);
    expect(bloomScale(100)).toBeGreaterThan(0.2);
  });
});

describe('crest glow (author look gate 2026-12-09)', () => {
  it('crests burn toward white, harder on the veto vein', () => {
    expect(PULSE.crestWhite).toBeGreaterThan(0);
    expect(PULSE_VETO.crestWhite).toBeGreaterThan(PULSE.crestWhite);
    expect(PULSE_VETO.amp).toBeGreaterThan(PULSE.amp);
  });
});
