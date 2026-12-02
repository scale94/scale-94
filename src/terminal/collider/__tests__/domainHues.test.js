import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_DOMAINS, domainById, domainHue, HUE_WHEEL_OFFSET_DEG } from '../domains.js';
import { DOMAIN_HUES_RAW } from '../domainHues.generated.js';
import { buildDomainHues, relaxGuard } from '../domainHueWheel.js';
import { PERFUME_SEED_HUE } from '../perfumeSeedHue.js';
import { buildPerfumeCard, generateAccordHash } from '../perfumeCard.js';
import { DOMAIN_SPHERE_MAP } from '../domainSphereMap.js';
import { FEATURES, NODE_IDX } from '../../data/nodeFeatures.js';

const N = ALL_DOMAINS.length;
const vectors = DOMAIN_SPHERE_MAP.map((m) => FEATURES[NODE_IDX[m.nodeId]]);
const hd = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const ids = [...Array(N).keys()];
const hues = () => ids.map((i) => domainHue(i, 0));

function rank(a) {
  const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
  const r = []; o.forEach(([, i], k) => { r[i] = k; }); return r;
}
function spearman(x, y) {
  const rx = rank(x), ry = rank(y), m = (x.length - 1) / 2;
  let nu = 0, a = 0, b = 0;
  for (let i = 0; i < x.length; i++) { nu += (rx[i] - m) * (ry[i] - m); a += (rx[i] - m) ** 2; b += (ry[i] - m) ** 2; }
  return nu / Math.sqrt(a * b);
}
const cosOf = (a, b) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] ** 2; nb += b[i] ** 2; }
  return d / Math.sqrt(na * nb);
};

describe('domain hue wheel (frozen PCA-angle table)', () => {
  it('covers ids 0..80 contiguously', () => {
    expect(ALL_DOMAINS.map((d) => d.id)).toEqual(ids);
    expect(DOMAIN_HUES_RAW).toHaveLength(81);
  });

  it('1. zero duplicate hues across all 81 domains', () => {
    expect(new Set(hues()).size).toBe(N);
  });

  it('2. every adjacent circular gap is at least the 2.5 degree guard band', () => {
    const s = [...hues()].sort((a, b) => a - b);
    for (let i = 0; i < s.length; i++) {
      const gap = (s[(i + 1) % s.length] - s[i] + 360) % 360;
      expect(gap).toBeGreaterThanOrEqual(2.5 - 1e-6);
    }
  });

  it('3. hue distance tracks geometry: Spearman(hue gap, 1 - cos) >= 0.45 over all pairs', () => {
    const d = [], c = [];
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      d.push(hd(domainHue(i, 0), domainHue(j, 0)));
      c.push(1 - cosOf(vectors[i], vectors[j]));
    }
    expect(spearman(d, c)).toBeGreaterThanOrEqual(0.45);
  });

  it('4. the table is exactly what the generator produces (script determinism)', () => {
    const a = buildDomainHues(vectors);
    const b = buildDomainHues(vectors);
    expect(a).toEqual(b);
    expect(a).toEqual([...DOMAIN_HUES_RAW]);
  });

  it('5. rotation purity: the offset rotates the wheel and changes no pairwise gap', () => {
    for (const off of [17, 90, 211.5, -40]) {
      for (let i = 0; i < N; i += 7) {
        for (let j = i + 1; j < N; j += 11) {
          expect(hd(domainHue(i, off), domainHue(j, off))).toBeCloseTo(hd(domainHue(i, 0), domainHue(j, 0)), 9);
        }
      }
    }
    expect(domainHue(3, 360)).toBeCloseTo(domainHue(3, 0), 9);
    for (const off of [-720, -1, 400]) {
      const h = domainHue(5, off);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(360);
    }
  });

  it('6. domains sharing a sphere node sit within 5 degrees of each other', () => {
    const byNode = {};
    DOMAIN_SPHERE_MAP.forEach((m, i) => { (byNode[m.nodeId] ??= []).push(i); });
    let groups = 0;
    for (const g of Object.values(byNode)) {
      if (g.length < 2) continue;
      groups++;
      for (const a of g) for (const b of g) expect(hd(domainHue(a, 0), domainHue(b, 0))).toBeLessThanOrEqual(5 + 1e-6);
    }
    expect(groups).toBeGreaterThan(0);
  });
});

describe('relaxGuard', () => {
  it('keeps order, spaces a tie by id, and refuses an impossible guard', () => {
    const out = relaxGuard([10, 10, 10, 200], 2.5);
    expect(out[0]).toBeLessThan(out[1]);
    expect(out[1]).toBeLessThan(out[2]);
    expect(out[1] - out[0]).toBeGreaterThanOrEqual(2.5 - 1e-9);
    expect(() => relaxGuard(new Array(200).fill(1), 2.5)).toThrow(RangeError);
  });
});

describe('routing: every consumer reads the wheel through domainHue', () => {
  it('domainById().hue is domainHue(id) (default offset) for all 81', () => {
    for (const i of ids) expect(domainById(i).hue).toBeCloseTo(domainHue(i), 9);
  });
  it('domains.js carries no hand-set hue literals any more', () => {
    const src = fs.readFileSync(path.join(path.resolve(__dirname, '../../../..'), 'src/terminal/collider/domains.js'), 'utf8');
    expect(src).not.toMatch(/hue:\s*\d/);
  });
  it('the offset is a single exported constant', () => {
    expect(typeof HUE_WHEEL_OFFSET_DEG).toBe('number');
  });
});

describe('scent identity does not follow the colour wheel', () => {
  const result = { novelty: 0.6, chimeraName: '', accord: { dominant: { id: 'woody' }, polarity: 0.5, evapCurve: [0.3, 0.3, 0.4] } };
  it('a card shows the wheel hue but seeds its notes from the frozen perfume seeds', () => {
    const card = buildPerfumeCard(3, 40, result);
    expect(card.hueA).toBeCloseTo(domainHue(3), 9);
    expect(card.hueB).toBeCloseTo(domainHue(40), 9);
    expect(card.seedA).toBe(PERFUME_SEED_HUE[3]);
    expect(card.seedB).toBe(PERFUME_SEED_HUE[40]);
    expect(card.id).toBe(`3-40-${Math.round(PERFUME_SEED_HUE[3] + PERFUME_SEED_HUE[40])}`);
  });
  it('the sealed accord hash is the same for a pre-wheel card and a post-wheel card', async () => {
    const card = buildPerfumeCard(3, 40, result);
    const legacy = { ...card, hueA: PERFUME_SEED_HUE[3], hueB: PERFUME_SEED_HUE[40], seedA: undefined, seedB: undefined };
    expect(await generateAccordHash(card, result.accord, 3, 40)).toBe(await generateAccordHash(legacy, result.accord, 3, 40));
  });
  it('a stored card keeps its stored hueA/hueB: nothing rewrites them from the wheel', async () => {
    const stored = { hueA: 111, hueB: 222, topNotes: ['x'], heartNotes: ['y'], baseNotes: ['z'] };
    const before = JSON.stringify(stored);
    await generateAccordHash(stored, result.accord, 3, 40);
    expect(JSON.stringify(stored)).toBe(before);
  });
});
