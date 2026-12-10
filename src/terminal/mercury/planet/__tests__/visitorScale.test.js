import { describe, it, expect } from 'vitest';
import * as S from '../visitorSim';
import { CRATER_RADIUS_RAD } from '../mercuryImpacts';

// Author ruling 2026-12-11: all four visitors are 2x on both screens; their marks 1.5x.
describe('visitor scale', () => {
  it('bodies are twice their 2026-10 size', () => {
    expect(S.VISITOR_SCALE).toBe(2);
    expect([S.DROP_R, S.BEAD_R, S.EMBER_R, S.ROCK_R, S.GUST_W]).toEqual([0.056, 0.06, 0.036, 0.07, 0.024]);
  });
  it('the marks they leave are 1.5x', () => {
    expect(S.MARK_SCALE).toBe(1.5);
    const marks = [S.FROST_R, S.POOL_R, S.PIT_R, S.QUENCH_R, S.JET_R, S.CLEAR_R_MAX, S.FILM_R0, S.FILM_GROW, CRATER_RADIUS_RAD];
    [0.075, 0.0525, 0.045, 0.075, 0.09, 0.135, 0.03, 0.075, 0.12].forEach((want, i) => expect(marks[i]).toBeCloseTo(want, 12));
  });
  it('steam and plume stay with the bodies', () => {
    expect([S.QUENCH_STEAM_LEN, S.QUENCH_STEAM_W, S.PLUME_LEN, S.PLUME_W]).toEqual([0.2, 0.11, 0.24, 0.03]);
  });
});
