import { describe, it, expect } from 'vitest';
import {
  createClod, shedClod, burstClod, stepClod, clearClod, crumbSize,
  CRUMB_MAX, CRUMB_FREE, CRUMB_AIR, CRUMB_REST, CRUMB_FLUNG,
} from '../clodSim';
import { ROCK_R, DETACH_FADE_S } from '../visitorSim';
import { qRotate } from '../breakupFamily';

const CORE = 0.75;
const ctxOf = () => ({ coreR: CORE, q: [0, 0, 0, 1], omega: [0, 0, 0], detach: false });
const UP = [0, 0, 1];
const live = (s) => [...s.state.keys()].filter((i) => s.state[i] !== CRUMB_FREE);
const radiusOf = (s, i) => Math.hypot(s.p[3 * i], s.p[3 * i + 1], s.p[3 * i + 2]);
const run = (s, ctx, secs, each) => {
  for (let t = 0; t < secs; t += 1 / 60) { stepClod(s, 1 / 60, ctx); if (each) each(); }
};
const burst = (mode = 'burst', rate = 1) => { const s = createClod(); burstClod(s, mode, UP, [0.3, 0, -1], CORE, rate); return s; };

describe('clod crumbs', () => {
  it('a burst throws many crumbs, mostly small, a few big, each its own way', () => {
    const s = burst();
    const ids = live(s);
    expect(ids.length).toBeGreaterThanOrEqual(40);
    const r = ids.map((i) => s.r[i]).sort((a, b) => a - b);
    expect(r[Math.floor(r.length / 2)]).toBeLessThan(0.25 * ROCK_R);
    expect(r.at(-1)).toBeGreaterThan(0.38 * ROCK_R);
    expect(new Set(ids.map((i) => s.spin[i])).size).toBe(ids.length);
    expect(new Set(ids.map((i) => s.life[i])).size).toBe(ids.length);
  });
  it('they fly up, fall back, never go under the surface, settle on it and expire', () => {
    const s = burst();
    const ctx = ctxOf();
    let highest = 0, lowest = Infinity;
    run(s, ctx, 1.6, () => {
      for (const i of live(s)) { highest = Math.max(highest, radiusOf(s, i)); lowest = Math.min(lowest, radiusOf(s, i)); }
    });
    expect(highest).toBeGreaterThan(CORE + 0.08);
    expect(lowest).toBeGreaterThanOrEqual(CORE);
    const rest = live(s).filter((i) => s.state[i] === CRUMB_REST);
    expect(rest.length).toBeGreaterThan(30);
    for (const i of rest) expect(radiusOf(s, i)).toBeLessThan(CORE + s.r[i]);
    run(s, ctx, 5);
    expect(live(s)).toHaveLength(0);
  });
  it('a settled crumb rides the spin and follows a changing core radius', () => {
    const s = burst();
    const ctx = ctxOf();
    run(s, ctx, 1.6);
    const i = live(s).find((k) => s.state[k] === CRUMB_REST);
    const before = [s.p[3 * i], s.p[3 * i + 1], s.p[3 * i + 2]];
    const h = radiusOf(s, i) - CORE;
    ctx.q = [0, Math.sin(0.2), 0, Math.cos(0.2)];
    ctx.coreR = 0.6;
    stepClod(s, 1 / 60, ctx);
    expect(radiusOf(s, i)).toBeCloseTo(0.6 + h, 5);
    const turned = qRotate(ctx.q, before, [0, 0, 0]);
    const k = (0.6 + h) / (CORE + h);
    expect(s.p[3 * i]).toBeCloseTo(turned[0] * k, 5);
    expect(s.p[3 * i + 2]).toBeCloseTo(turned[2] * k, 5);
  });
  it('a hard release flings the settled crumbs off with the surface velocity', () => {
    const s = burst();
    const ctx = ctxOf();
    run(s, ctx, 1.6);
    ctx.omega = [0, 12, 0];
    ctx.detach = true;
    stepClod(s, 1 / 60, ctx);
    ctx.detach = false;
    expect(live(s).filter((i) => s.state[i] === CRUMB_REST)).toHaveLength(0);
    expect(live(s).some((i) => s.state[i] === CRUMB_FLUNG)).toBe(true);
    run(s, ctx, DETACH_FADE_S + 0.1);
    expect(live(s).filter((i) => s.state[i] === CRUMB_FLUNG)).toHaveLength(0);
  });
  it('crumbs on liquid float where they land: no bounce, and they sink as they go', () => {
    const s = burst('splash');
    const ctx = ctxOf();
    let rested = new Set(), bounced = false;
    run(s, ctx, 1.1, () => {
      for (const i of live(s)) {
        if (s.state[i] === CRUMB_REST) rested.add(i);
        else if (rested.has(i) && s.state[i] === CRUMB_AIR) bounced = true;
      }
    });
    expect(rested.size).toBeGreaterThan(5);
    expect(bounced).toBe(false);
  });
  it('a crumb shrinks to nothing at the end of its life', () => {
    const s = burst();
    const i = live(s)[0];
    expect(crumbSize(s, i)).toBeCloseTo(s.r[i], 9);
    s.age[i] = s.life[i] - 1e-4;
    expect(crumbSize(s, i)).toBeLessThan(0.01 * s.r[i]);
  });
  it('rapid bursts reuse a fixed pool', () => {
    const s = createClod();
    for (let k = 0; k < 20; k++) burstClod(s, 'burst', UP, [0, 0, -1], CORE, 1);
    expect(s.state.length).toBe(CRUMB_MAX);
    expect(live(s)).toHaveLength(CRUMB_MAX);
  });
  it('a lower tier throws fewer', () => {
    expect(live(burst('burst', 0.3)).length).toBeLessThan(live(burst()).length / 2);
  });
  it('a falling clod sheds at a rate that does not depend on the frame rate', () => {
    const count = (dt) => {
      const s = createClod();
      for (let k = 0; k < Math.round(0.5 / dt); k++) shedClod(s, 0, [0, 0, 1.4], [0, 0, -1], dt, 1);
      return live(s).length;
    };
    expect(count(1 / 60)).toBeGreaterThan(5);
    expect(Math.abs(count(1 / 60) - count(1 / 360))).toBeLessThanOrEqual(1);
  });
  it('one long frame cannot carry a crumb through the planet', () => {
    const s = burst();
    const ctx = ctxOf();
    run(s, ctx, 0.2);
    stepClod(s, 2, ctx);
    for (const i of live(s)) expect(radiusOf(s, i)).toBeGreaterThanOrEqual(CORE);
  });
  it('clear empties crumbs and dust (reduced motion)', () => {
    const s = burst();
    clearClod(s);
    expect(live(s)).toHaveLength(0);
    expect(s.dust.life.every((l) => l === 0)).toBe(true);
    expect(s.busy).toBe(false);
  });
});
