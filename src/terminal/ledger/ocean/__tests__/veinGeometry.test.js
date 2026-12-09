import { describe, it, expect } from 'vitest';
import { cumulativeKm, particleColor } from '../riverStage';
import { riverState, doSat } from '../kinetics';
import {
  buildVeins, nearestVein, activeCorePx, arcPxAt, VEIN_STATE, NEUTRAL_RGB, FLOATS_PER_VEIN_VERTEX,
} from '../veinGeometry';

const KERNEL = { temp: 20, do: 4, bod: 30, dt: 5, epi: 4, nitrate: 30, flow: 40 };
const HYD = { velocityMs: 0.5, depthM: 3 };
const river = (id, course, alpha = 1) => {
  const cum = cumulativeKm(course);
  return {
    id, course, cum, courseKm: cum[cum.length - 1], travelDays: 20,
    kernel: KERNEL, hyd: HYD, sat: doSat(KERNEL.temp), alpha,
  };
};
const VIEW = { width: 1440, height: 720, dpr: 1 };
const F = FLOATS_PER_VEIN_VERTEX;
const vert = (data, i) => Array.from(data.subarray(i * F, i * F + F));
// 0.25° per device px on a 1440-wide world: 300 px = 75° of longitude.
const STRAIGHT = [[-37.5, 0], [37.5, 0]];

describe('buildVeins', () => {
  it('resamples a 300 px course at ≤ 3 px steps, sPx monotone 0→300, sides alternate, width = core + halo', () => {
    const { data, ranges } = buildVeins([river('a', STRAIGHT)], { ...VIEW, states: new Map([['a', 'hover']]) });
    const [r] = ranges;
    expect(r.count / 2).toBeGreaterThanOrEqual(100);
    expect(r.coursePx).toBeCloseTo(300, 0);
    let prevS = -1;
    for (let i = r.first; i < r.first + r.count; i += 2) {
      const a = vert(data, i); const b = vert(data, i + 1);
      expect(a[6]).toBeGreaterThanOrEqual(prevS);
      prevS = a[6];
      expect(a[7]).toBe(-1);
      expect(b[7]).toBe(1);
      const widthPx = Math.abs((a[1] - b[1]) / 2 * VIEW.height);
      expect(widthPx).toBeCloseTo(VEIN_STATE.hover.corePx + VEIN_STATE.hover.haloPx, 3);
    }
    expect(prevS).toBeCloseTo(300, 0);
  });

  it('rest vertices are neutral at rest alpha', () => {
    const { data, ranges } = buildVeins([river('a', STRAIGHT)], { ...VIEW, states: new Map() });
    const v = vert(data, ranges[0].first);
    expect(v.slice(2, 5).map((c) => +c.toFixed(4))).toEqual(NEUTRAL_RGB);
    expect(v[5]).toBeCloseTo(VEIN_STATE.rest.alpha, 6);
  });

  it('active vertices carry the exact kinetics colour at their point', () => {
    const r = river('a', STRAIGHT);
    const { data, ranges } = buildVeins([r], { ...VIEW, states: new Map([['a', 'active']]) });
    const { first, count } = ranges[0];
    const head = particleColor(riverState(KERNEL, 0, HYD), r.sat, 1);
    const tail = particleColor(riverState(KERNEL, r.travelDays, HYD), r.sat, 1);
    const v0 = vert(data, first); const vN = vert(data, first + count - 1);
    for (let c = 0; c < 4; c++) {
      expect(v0[2 + c]).toBeCloseTo(head[c], 5);
      expect(vN[2 + c]).toBeCloseTo(tail[c], 5);
    }
  });

  it('skips a course that crosses the date line', () => {
    const { ranges } = buildVeins([river('x', [[179, 10], [-179, 10]])], { ...VIEW, states: new Map() });
    expect(ranges).toEqual([]);
  });

  it('a 1 px course still yields a finite range of ≥ 2 vertices', () => {
    const { data, ranges } = buildVeins([river('tiny', [[20.0, 39.9], [20.1, 39.9]])], { ...VIEW, states: new Map([['tiny', 'active']]) });
    expect(ranges).toHaveLength(1);
    expect(ranges[0].count).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < ranges[0].count * F; i++) expect(Number.isFinite(data[i])).toBe(true);
  });

  it('40 rivers of 300 px stay under 200 k floats', () => {
    const rivers = Array.from({ length: 40 }, (_, i) => river(`r${i}`, [[-37.5, i - 20], [37.5, i - 20]]));
    const { data } = buildVeins(rivers, { ...VIEW, states: new Map() });
    expect(data.length).toBeLessThan(200_000);
  });
});

describe('nearestVein', () => {
  it('finds the vein 3 px off its midpoint and gives its arc fraction; nothing 10 px off', () => {
    const built = buildVeins([river('a', STRAIGHT)], { ...VIEW, states: new Map() });
    const midX = VIEW.width / 2; const midY = VIEW.height / 2;
    const hit = nearestVein(built, midX, midY + 3);
    expect(hit.id).toBe('a');
    expect(hit.sFrac).toBeCloseTo(0.5, 1);
    expect(nearestVein(built, midX, midY + 10)).toBeNull();
  });
});

describe('activeCorePx', () => {
  it('grows with log discharge, clamped 2.5–5', () => {
    // Author look gate 2026-12-09: bolder — 2.5–5 px core, halo 3× core.
    expect(activeCorePx(100)).toBe(2.5);
    expect(activeCorePx(16570)).toBeCloseTo(4.16, 2);
    expect(activeCorePx(1e9)).toBe(5);
  });
});

describe('arcPxAt', () => {
  it('maps course km to on-screen arc px through the samples, not by km fraction', () => {
    // North–south 20° then east–west 40° at 60°N: the km midpoint is not the px midpoint.
    const r = river('L', [[0, 40], [0, 60], [40, 60]]);
    const { ranges } = buildVeins([r], { ...VIEW, states: new Map() });
    const [rg] = ranges;
    expect(arcPxAt(rg, 0)).toBeCloseTo(0, 6);
    expect(arcPxAt(rg, r.courseKm)).toBeCloseTo(rg.coursePx, 3);
    const kmCorner = r.cum[1];
    const pxCorner = 20 / 180 * VIEW.height;               // 80 px of north–south
    expect(arcPxAt(rg, kmCorner)).toBeCloseTo(pxCorner, 0);
    const half = arcPxAt(rg, r.courseKm / 2) / rg.coursePx;
    expect(Math.abs(half - 0.5)).toBeGreaterThan(0.1);      // the old f·coursePx would be 0.5
    let prev = -1;
    for (let k = 0; k <= 20; k++) { const s = arcPxAt(rg, (k / 20) * r.courseKm); expect(s).toBeGreaterThanOrEqual(prev); prev = s; }
  });
});

describe('rest dimming', () => {
  it('every other river dims further while one is lit, like a medical trace', () => {
    const rivers = [river('a', STRAIGHT), river('b', [[-37.5, 10], [37.5, 10]])];
    const quiet = buildVeins(rivers, { ...VIEW, states: new Map() });
    const lit = buildVeins(rivers, { ...VIEW, states: new Map([['a', 'active']]) });
    const restB = (b) => vert(b.data, b.ranges.find((r) => r.id === 'b').first)[5];
    expect(restB(quiet)).toBeCloseTo(VEIN_STATE.rest.alpha, 6);
    expect(restB(lit)).toBeCloseTo(VEIN_STATE.rest.dimAlpha, 6);
    expect(VEIN_STATE.rest.dimAlpha).toBeLessThan(VEIN_STATE.rest.alpha / 2);
  });
});
