// Edge smoothing ported from /LUNAR (moonShader's limb): analytic coverage, ramp ~1.25 device px,
// alpha-blended. The planet blends the coverage it already writes; the orbit line, thread and node
// dots draw their own.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createOrbitAaMaterial, createRibbonGeometry, createDotGeometry, ringPoints } from '../orbitAa';
import planetSrc from '../MercuryPlanet.jsx?raw';
import { buildPlanetShader } from '../planet/mercuryPlanetShader';
import sphereSrc from '../MercurySphere.jsx?raw';

const planetMaterial = planetSrc.slice(planetSrc.indexOf('new THREE.RawShaderMaterial({'), planetSrc.indexOf('uniforms: {', planetSrc.indexOf('new THREE.RawShaderMaterial({')));

describe('planet rim', () => {
  it('desktop keeps MSAA coverage; the phone (no MSAA) alpha-blends it in the opaque pass', () => {
    expect(planetMaterial).toContain('...(isMobile ? { blending: THREE.CustomBlending, defines: { BLEND_RIM: 1 } } : { alphaToCoverage: true }),');
    expect(planetMaterial).not.toMatch(/transparent:/);
  });

  it('a blended partial pixel writes no depth, so the glow behind fills it (no black ring)', () => {
    for (const tier of ['full', 'phone', 'lite']) {
      expect(buildPlanetShader({ tier }).fs).toMatch(/#ifdef BLEND_RIM\s+if \(coverage < 1\.0\) gl_FragDepth = 1\.0;/);
    }
  });
});

describe('orbit line, thread and node dots', () => {
  it('the ring lies in the XZ plane at the given radius, closed', () => {
    const pts = ringPoints(1.4, 80);
    expect(pts).toHaveLength(81);
    for (const [x, y, z] of pts) { expect(y).toBe(0); expect(Math.hypot(x, z)).toBeCloseTo(1.4, 9); }
    expect(pts[80][0]).toBeCloseTo(pts[0][0], 9);
    expect(pts[80][2]).toBeCloseTo(pts[0][2], 9);
  });

  it('a ribbon carries both sides, the next point and a tapering width', () => {
    const g = createRibbonGeometry([[0, 0, 0], [1, 0, 0], [2, 0, 0]], (f) => 0.004 + 0.012 * f);
    expect(g.getAttribute('position').count).toBe(6);
    expect([...g.getAttribute('aSide').array]).toEqual([-1, 1, -1, 1, -1, 1]);
    expect(g.getAttribute('aOther').array.slice(0, 3)).toEqual(new Float32Array([1, 0, 0]));
    expect(g.getAttribute('aOther').array.slice(12, 15)).toEqual(new Float32Array([3, 0, 0]));   // the last point looks on past itself
    expect(g.getAttribute('aWidth').array[0]).toBeCloseTo(0.004, 6);
    expect(g.getAttribute('aWidth').array[5]).toBeCloseTo(0.016, 6);
    expect(g.index.count).toBe(12);
  });

  it('a dot is one quad of its world diameter', () => {
    const g = createDotGeometry(0.028);
    expect(g.getAttribute('position').count).toBe(4);
    expect(g.getAttribute('aWidth').array[0]).toBeCloseTo(0.028, 6);
  });

  it('covers by the /LUNAR ramp and blends like the basic material it replaces', () => {
    const res = { value: new THREE.Vector2(800, 600) };
    const m = createOrbitAaMaterial({ color: '#ffffff', opacity: 0.12, resolution: res });
    expect(m.fragmentShader).toContain('fwidth(');
    expect(m.fragmentShader).toContain('* 1.25');
    expect(m.fragmentShader).toContain('#include <tonemapping_fragment>');
    expect(m.fragmentShader).toContain('#include <colorspace_fragment>');
    expect(m.transparent).toBe(true);
    expect(m.depthWrite).toBe(false);
    expect(m.uniforms.opacity.value).toBeCloseTo(0.12, 9);
    expect(m.uniforms.uRes).toBe(res);
  });

  it('MercurySphere draws no hard-edged torus, cylinder or dot sphere', () => {
    expect(sphereSrc).not.toMatch(/torusGeometry|cylinderGeometry|sphereGeometry|meshBasicMaterial/);
  });
});
