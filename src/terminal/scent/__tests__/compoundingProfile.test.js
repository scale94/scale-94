import { describe, it, expect } from 'vitest';
import {
  IMPACT_PROFILES, CARRIERS, isShout, REGIMES, GRANDMASTER_SKELETONS, REGIME_COS,
} from '../compoundingProfile';
import { MATERIALS } from '../materials';
import { computeFormula, BATCHES, BANDS } from '../formulaEngine';

const kitIds = MATERIALS.map((m) => m.id);
const byId = new Map(MATERIALS.map((m) => [m.id, m]));

describe('IMPACT_PROFILES', () => {
  it('every kit material has a profile and every profile is a kit material', () => {
    expect(kitIds.length).toBe(38);
    expect(Object.keys(IMPACT_PROFILES).sort()).toEqual([...kitIds].sort());
    for (const [id, p] of Object.entries(IMPACT_PROFILES)) {
      expect([1, 2, 3, 4, 5], id).toContain(p.tier);
      expect(p.impactWeight, id).toBeGreaterThan(0);
      expect(p.softCapConcPct, id).toBeGreaterThan(0);
    }
  });

  it('pins the ruled values', () => {
    expect(IMPACT_PROFILES.ambrox).toMatchObject({ tier: 2, impactWeight: 2.5 });
    expect(IMPACT_PROFILES.floralozone).toMatchObject({ tier: 4, impactWeight: 14 });
    expect(IMPACT_PROFILES.cashmeran.tier).toBe(4);
    expect(IMPACT_PROFILES.evernyl.tier).toBe(4);
    expect(IMPACT_PROFILES.cashmeran.register).toBeNull();
    expect(IMPACT_PROFILES.evernyl.register).toBeNull();
  });

  it('registers are exactly the research groups', () => {
    const groups = {
      green: ['galbanum_oil', 'cis_3_hexenol', 'methyl_octine_carbonate'],
      marine: ['calone', 'floralozone'],
      narcotic: ['indole', 'ylang_ylang_oil', 'gamma_undecalactone'],
      phenolic: ['isobutyl_quinoline', 'eugenol'],
      radiant: ['decanal', 'citral', 'javanol'],
    };
    const listed = new Set(Object.values(groups).flat());
    for (const [reg, members] of Object.entries(groups)) {
      const got = Object.keys(IMPACT_PROFILES).filter((id) => IMPACT_PROFILES[id].register === reg);
      expect(got.sort(), reg).toEqual([...members].sort());
    }
    for (const id of kitIds) if (!listed.has(id)) expect(IMPACT_PROFILES[id].register, id).toBeNull();
    for (const id of listed) expect(IMPACT_PROFILES[id].tier, id).toBeGreaterThanOrEqual(4);
  });

  it('isShout is tier >= 4', () => {
    for (const id of kitIds) expect(isShout(id), id).toBe(IMPACT_PROFILES[id].tier >= 4);
    expect(isShout('floralozone')).toBe(true);
    expect(isShout('hedione')).toBe(false);
  });

  it('is frozen all the way down', () => {
    expect(Object.isFrozen(IMPACT_PROFILES)).toBe(true);
    expect(Object.isFrozen(IMPACT_PROFILES.ambrox)).toBe(true);
    expect(Object.isFrozen(CARRIERS.base)).toBe(true);
    expect(Object.isFrozen(GRANDMASTER_SKELETONS[0].rows[0])).toBe(true);
    expect(Object.isFrozen(REGIMES.GRANDMASTER)).toBe(true);
  });
});

describe('CARRIERS', () => {
  it('lists exactly the ruled rows', () => {
    expect(CARRIERS).toEqual({
      top: ['bergamot_oil'],
      heart: ['hedione', 'phenylethyl_alcohol'],
      base: ['iso_e_super', 'ethylene_brassylate', 'cedarwood_atlas_oil'],
    });
  });
  it('every carrier is tier 1 or 2 and lives in its own layer', () => {
    for (const [layer, list] of Object.entries(CARRIERS)) {
      for (const id of list) {
        expect([1, 2], id).toContain(IMPACT_PROFILES[id].tier);
        expect(byId.get(id).layer, id).toBe(layer);
      }
    }
  });
});

describe('REGIMES', () => {
  it('carries the spec 5.3 values', () => {
    const { GRANDMASTER: gm, MIDDLEGAME: mg, AVANT_GARDE: ag } = REGIMES;
    expect(gm).toMatchObject({ id: 'GRANDMASTER', maxShout: 4, maxShoutPerLayer: 2, heroFactor: 1, nonHeroFactor: 1, mutedFactor: 0.3, t1Floor: 31, t1FloorBalsamic: 24 });
    expect(mg).toMatchObject({ id: 'MIDDLEGAME', maxShout: 3, maxShoutPerLayer: 2, heroFactor: 1, nonHeroFactor: 1, mutedFactor: 0.3, t1Floor: 28 });
    expect(ag).toMatchObject({ id: 'AVANT_GARDE', maxShout: 3, maxShoutPerLayer: 2, heroFactor: 2, nonHeroFactor: 0.5, mutedFactor: 0.3, t1Floor: 22 });
  });
  it('REGIME_COS holds the measured thresholds, avant below grandmaster', () => {
    expect(REGIME_COS).toEqual({ avantBelow: 0.599, grandmasterBelow: 0.687 });
    expect(REGIME_COS.avantBelow).toBeLessThan(REGIME_COS.grandmasterBelow);
  });
});

describe('GRANDMASTER_SKELETONS', () => {
  it('are the eight named archetypes', () => {
    expect(GRANDMASTER_SKELETONS.map((s) => s.id)).toEqual([
      'neo_chypre', 'classical_amber', 'aldehydic_floral', 'green_leather',
      'solar_marine', 'woody_musk', 'narcotic_floral', 'sacred_resin',
    ]);
    expect(GRANDMASTER_SKELETONS.map((s) => s.name)).toEqual([
      'Neo-Chypre', 'Classical Amber', 'Aldehydic Floral', 'Green Leather',
      'Solar Marine', 'Woody-Musk', 'Narcotic Floral', 'Sacred Resin',
    ]);
  });

  for (const sk of GRANDMASTER_SKELETONS) {
    it(`${sk.id}: sums to 100, split in BANDS, rows in kit layers, no duplicates`, () => {
      const sum = sk.rows.reduce((s, r) => s + r.pct, 0);
      expect(Math.abs(sum - 100)).toBeLessThanOrEqual(0.05);
      const got = { top: 0, heart: 0, base: 0 };
      for (const r of sk.rows) {
        const m = byId.get(r.materialId);
        expect(m, r.materialId).toBeTruthy();
        expect(['spine', 'bridge', 'accent'], r.materialId).toContain(r.role);
        expect(r.pct, r.materialId).toBeGreaterThan(0);
        got[m.layer] += r.pct;
      }
      for (const k of ['top', 'heart', 'base']) {
        expect(sk.split[k], k).toBeGreaterThanOrEqual(BANDS[k][0]);
        expect(sk.split[k], k).toBeLessThanOrEqual(BANDS[k][1]);
        expect(Math.abs(got[k] - sk.split[k]), `${sk.id} ${k}`).toBeLessThanOrEqual(0.05);
      }
      expect(new Set(sk.rows.map((r) => r.materialId)).size).toBe(sk.rows.length);
    });
  }

  // Task 4: compiled as a Grandmaster (cos theta inside the GM band), so the
  // skeleton is matched against itself and rebuilt through the template path
  it('every skeleton compiles as a literal accord at WATER, EARTH, FIRE x both batches with 0 drops and every IFRA entry ok', () => {
    const salt = new Uint8Array(32).fill(128);
    const geometry = { cosTheta: (REGIME_COS.avantBelow + REGIME_COS.grandmasterBelow) / 2 };
    for (const sk of GRANDMASTER_SKELETONS) {
      const baseAccord = { rows: sk.rows.map((r) => ({ materialId: r.materialId, parts: r.pct })), geometry };
      for (const element of ['WATER', 'EARTH', 'FIRE']) {
        for (const [bn, batch] of Object.entries(BATCHES)) {
          const where = `${sk.id} ${element}/${bn}`;
          const f = computeFormula({ baseAccord, salt, kit: MATERIALS, batch, modulators: { element, restWeeks: 4, solTilt: null, chaosReach: null } });
          expect(f.architecture.template, where).toBe(sk.id);
          expect(f.dropped, where).toEqual([]);
          expect(f.ifra.every((e) => e.ok), where).toBe(true);
        }
      }
    }
  });
});

describe('bench dilutions (spec 5.0)', () => {
  it('the six liquids carry a 1% stock and coumarin a 2% stock', () => {
    for (const id of ['decanal', 'galbanum_oil', 'cis_3_hexenol', 'floralozone', 'gamma_undecalactone', 'eugenol']) {
      const m = byId.get(id);
      expect(m.stocks, id).toEqual([0.1, 0.01]);
      expect(m.stockBasis, id).toMatch(/author bench dilution/);
    }
    const c = byId.get('coumarin');
    expect(c.stocks).toContain(0.02);
    expect(c.stocks).toEqual([1, 0.02, 0.01]);
    expect(c.stockBasis).toMatch(/author bench dilution/);
    expect(c.stockBasis).toMatch(/NIST ThermoML/);
    expect(c.sources.solubilitySource.url).toMatch(/trc\.nist\.gov\/ThermoML/);
  });
});
