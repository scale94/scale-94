import { describe, it, expect } from 'vitest';
import {
  WORLD_VIEW, MIN_SPAN_DEG, SHORT_SPAN_DEG, basinView, clampView, lerpView, easeInOut, project, unproject, toPct, viewBox, viewVec4,
} from '../camera';
import { lonLatToPct } from '../hudFormat';
import { RIVERS } from '../../../../ledger/ocean/riverCourses';

describe('camera', () => {
  it('projects exactly like the old full-world map at WORLD_VIEW', () => {
    for (const [lon, lat] of [[-180, 90], [0, 0], [121.5, 31.4], [-43.44, -20.23]]) {
      expect(toPct(lon, lat, WORLD_VIEW).left).toBeCloseTo(lonLatToPct(lon, lat).left, 12);
      expect(toPct(lon, lat, WORLD_VIEW).top).toBeCloseTo(lonLatToPct(lon, lat).top, 12);
    }
    expect(viewBox(WORLD_VIEW)).toBe('0 0 360 180');
    expect(viewVec4(WORLD_VIEW)).toEqual([0, 0, 360, 180]);
  });

  it('round-trips px ↔ lon/lat under any view', () => {
    const v = { cx: -41, cy: -19, span: 12 };
    const p = project(-43.44, -20.23, v, 1024, 512);
    const q = unproject(p.x, p.y, v, 1024, 512);
    expect(q.lon).toBeCloseTo(-43.44, 9);
    expect(q.lat).toBeCloseTo(-20.23, 9);
  });

  it.each(Object.keys(RIVERS))('frames the whole %s course inside the view, never under the floor', (key) => {
    const r = RIVERS[key];
    const v = basinView(r.course, r.dischargeM3s);
    expect(v.span).toBeGreaterThanOrEqual(SHORT_SPAN_DEG);
    for (const [lon, lat] of r.course) {
      const { left, top } = toPct(lon, lat, v);
      expect(left).toBeGreaterThan(0); expect(left).toBeLessThan(100);
      expect(top).toBeGreaterThan(0); expect(top).toBeLessThan(100);
    }
  });

  it('puts the river in the free band above the readouts', () => {
    const r = RIVERS.brazil;
    const safe = { top: 0.08, bottom: 0.6 };
    const v = basinView(r.course, r.dischargeM3s, { safe });
    for (const [lon, lat] of r.course) {
      const { top } = toPct(lon, lat, v);
      expect(top / 100).toBeGreaterThan(safe.top);
      expect(top / 100).toBeLessThan(safe.bottom);
    }
  });

  it('makes the Doce hundreds of px long on a 1024 px hero (it was 0.4 px)', () => {
    const r = RIVERS.brazil;
    const v = basinView(r.course, r.dischargeM3s);
    const a = project(...r.course[0], v, 1024, 512);
    const b = project(...r.course.at(-1), v, 1024, 512);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(150);
  });

  it('clamps spans and keeps latitude on the map', () => {
    expect(clampView({ cx: 10, cy: 0, span: 1 }).span).toBe(MIN_SPAN_DEG);
    expect(clampView({ cx: 10, cy: 0, span: 999 })).toEqual(WORLD_VIEW);
    expect(clampView({ cx: 0, cy: 89, span: 20 }).cy).toBe(85);
  });

  it('eases from a to b, span in log space', () => {
    const a = WORLD_VIEW; const b = { cx: -40, cy: -20, span: 9 };
    expect(lerpView(a, b, 0)).toEqual(a);
    expect(lerpView(a, b, 1).span).toBeCloseTo(9, 9);
    expect(lerpView(a, b, 0.5).span).toBeCloseTo(Math.sqrt(360 * 9), 9);
    expect(easeInOut(0)).toBe(0); expect(easeInOut(1)).toBe(1); expect(easeInOut(0.5)).toBeCloseTo(0.5, 12);
  });
});

describe('short rivers', () => {
  it('frame a ~25 km course down to the short floor, a long one stays at 8°', async () => {
    const { RIVERS } = await import('../../../../ledger/ocean/riverCourses');
    const short = basinView(RIVERS.mercury.course, RIVERS.mercury.dischargeM3s);
    expect(short.span).toBeGreaterThanOrEqual(SHORT_SPAN_DEG);
    expect(short.span).toBeLessThan(4);
    const long = basinView(RIVERS.brazil.course, RIVERS.brazil.dischargeM3s);
    expect(long.span).toBeGreaterThanOrEqual(MIN_SPAN_DEG);
    for (const [lon, lat] of RIVERS.mercury.course) {
      expect(Math.abs(lon - short.cx)).toBeLessThan(short.span / 2);
      expect(Math.abs(lat - short.cy)).toBeLessThan(short.span / 4);
    }
  });
});

