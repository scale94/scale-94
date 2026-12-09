import { describe, it, expect } from 'vitest';
import { DISPLAY_LAND_NX, DISPLAY_LAND_NY, SDF_RANGE, displayLandMask, displayLandMix } from '../displayLand';
import { OCEAN_GRID, makeGrid } from '../grid';
import { COMPOSITE_FS } from '../gpu/shaders';

describe('displayLand', () => {
  it('is 4× the sim grid, as the composite assumes', () => {
    expect(DISPLAY_LAND_NX).toBe(4 * OCEAN_GRID.nx);
    expect(DISPLAY_LAND_NY).toBe(4 * OCEAN_GRID.ny);
    expect(COMPOSITE_FS).toContain('const float LAND_HI_SCALE = 4.0;');
    expect(COMPOSITE_FS).toContain(`const float LAND_HI_SDF = ${SDF_RANGE.toFixed(1)};`);
  });

  it('stores a signed distance: deep land 255, open sea 0, the coast near 128; row 0 = south', () => {
    const m = displayLandMask();
    expect(m).toHaveLength(DISPLAY_LAND_NX * DISPLAY_LAND_NY);
    const g = makeGrid(DISPLAY_LAND_NX, DISPLAY_LAND_NY);
    const at = (lon, lat) => { const { i, j } = g.lonLatToCell(lon, lat); return m[g.idx(i, j)]; };
    expect(at(-43.44, -20.23)).toBe(255);   // Fundão, inland Minas Gerais
    expect(at(-38.5, -20.5)).toBe(0);       // Atlantic off Espírito Santo
    expect(at(14.29, 48.31)).toBe(255);     // Linz
    expect(displayLandMask()).toBe(m);      // built once
    // Across the coast at the Doce mouth the code steps from sea to land through the middle.
    const row = []; for (let lon = -40.5; lon <= -39; lon += 0.18) row.push(at(lon, -19.66));
    expect(row[0]).toBeGreaterThan(128); expect(row.at(-1)).toBeLessThan(128);
    expect(row.some((c) => c > 20 && c < 235)).toBe(true);
  });

  it('blends in only as the camera zooms', () => {
    expect(displayLandMix(360)).toBe(0);
    expect(displayLandMix(180)).toBe(0);
    expect(displayLandMix(90)).toBe(1);
    expect(displayLandMix(18)).toBe(1);
  });
});
