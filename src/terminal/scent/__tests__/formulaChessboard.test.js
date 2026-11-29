// Chess board Task 4 (spec §5.3, §5.4, §5.5, §5.7 items 1–3 and 6): impact
// aggregation, regime composition, compounding ceilings and the transparent
// space floor. Each regime is forced with a geometry whose cos θ sits inside
// its band. Salt fill 128, no /SOL reading, /CHAOS at its default reach,
// unless a test says otherwise.
import { describe, it, expect } from 'vitest';
import {
  computeFormula, FormulaInfeasible, BATCHES, TARGET_PCT, joinAccord, projectToBands, rawLayerShares,
  withReserves, applyChaos, neatGramsByRow, ifraLimits,
} from '../formulaEngine';
import { buildBaseAccord } from '../baseAccord';
import { MATERIALS } from '../materials';
import { NOTE_MATERIALS } from '../noteInterpretation';
import {
  IMPACT_PROFILES, REGIMES, REGIME_COS, GRANDMASTER_SKELETONS, isShout,
} from '../compoundingProfile';
import {
  aggregateWithImpact, composeRegime, scaffoldLayers, resolveArchitecture, clampToCeilings,
} from '../chessboard';
import { reachableCards } from './reachableCards';
import { brokenInvariants, concPct, grainPct, weighedConcentrate } from './formulaInvariants';

const ELEMENTS = ['AIR', 'WATER', 'EARTH', 'FIRE'];
const SALT = new Uint8Array(32).fill(128);
const byId = new Map(MATERIALS.map((m) => [m.id, m]));
const byName = new Map(MATERIALS.map((m) => [m.name, m]));
const nameOf = (id) => byId.get(id).name;

// cos θ inside each regime's band (the measured minimum over all pairs is
// 0.361, compoundingProfile.js REGIME_COS)
const COS = {
  AVANT_GARDE: (0.361 + REGIME_COS.avantBelow) / 2,
  GRANDMASTER: (REGIME_COS.avantBelow + REGIME_COS.grandmasterBelow) / 2,
  MIDDLEGAME: (REGIME_COS.grandmasterBelow + 1) / 2,
};
const REGIME_IDS = Object.keys(COS);

const accordOf = (card, regime) => ({
  ...buildBaseAccord(card, NOTE_MATERIALS, MATERIALS),
  geometry: { cosTheta: COS[regime] },
});
const compile = (card, regime, element, batch, { salt = SALT, chaosReach = null } = {}) => computeFormula({
  baseAccord: accordOf(card, regime), salt, kit: MATERIALS, batch,
  modulators: { element, restWeeks: 4, solTilt: null, chaosReach },
});

const T1 = new Set(Object.keys(IMPACT_PROFILES).filter((id) => IMPACT_PROFILES[id].tier === 1));
const t1Pct = (f) => f.rows.filter((r) => T1.has(r.materialId)).reduce((s, r) => s + r.grams * r.stock, 0)
  / weighedConcentrate(f) * 100;
const maxGrainPct = (f) => Math.max(...f.rows.map((r) => grainPct(f, r)));
const pctOf = (f, id) => {
  const r = f.rows.find((x) => x.materialId === id);
  return r ? concPct(f, r) : 0;
};
// The engine's stages up to the clamp, run as computeFormula runs them (no
// /SOL reading): the composed rows, the /CHAOS-drifted rows, the design split
// and each row's neat share of the concentrate (%) before clampToCeilings.
function stagesOf(baseAccord, { salt = SALT, reach = 0.15 } = {}) {
  const joined = joinAccord(baseAccord, MATERIALS);
  const arch = resolveArchitecture(baseAccord.geometry);
  const comp = composeRegime(aggregateWithImpact(joined), joined, { ...arch, geometry: baseAccord.geometry }, MATERIALS);
  const composed = withReserves(scaffoldLayers(comp.rows, MATERIALS).rows, MATERIALS);
  const split = projectToBands(comp.split ?? rawLayerShares(scaffoldLayers(joined, MATERIALS).rows));
  const rows = applyChaos(composed, salt, reach);
  return { arch, comp, composed, rows, split, concPct: neatGramsByRow(rows, split, 100) };
}

const regimeFloor = (f, regime) => {
  const R = REGIMES[regime];
  if (R.t1FloorBalsamic == null) return R.t1Floor;
  // the engine reads the 20 % threshold before weighing; the bottle can sit a
  // grain either side of it, so within a grain the balsamic floor stands
  const balsamic = pctOf(f, 'benzoin_siam_resinoid') + pctOf(f, 'labdanum_resinoid');
  return balsamic >= 20 - maxGrainPct(f) - 1e-9 ? R.t1FloorBalsamic : R.t1Floor;
};

// One compile per reachable card × regime × element × batch, shared by the
// property tests below (≈ 38,000 formulas).
let SWEEP = null;
function sweep() {
  if (SWEEP) return SWEEP;
  SWEEP = [];
  for (const [label, card] of reachableCards()) {
    const notes = label.slice(0, label.lastIndexOf(' ('));
    const held = new Set(buildBaseAccord(card, NOTE_MATERIALS, MATERIALS).rows.map((r) => r.materialId));
    for (const regime of REGIME_IDS) {
      // the register's muted rows (ceiling × mutedFactor), as the engine composes them
      const muted = new Set(stagesOf(accordOf(card, regime)).comp.rows.filter((r) => r.muted).map((r) => r.materialId));
      for (const element of ELEMENTS) for (const [batchName, batch] of Object.entries(BATCHES)) {
        const where = `${regime} ${notes} ${element}/${batchName}`;
        try {
          SWEEP.push({ where, regime, element, batch, held, muted, f: compile(card, regime, element, batch) });
        } catch (err) {
          if (!(err instanceof FormulaInfeasible)) throw err;
          SWEEP.push({ where, regime, element, batch, held, muted, err });
        }
      }
    }
  }
  return SWEEP;
}
const compiled = () => sweep().filter((x) => x.f);
const report = (failures) => ({ failing: failures.length, first10: failures.slice(0, 10) });

describe('chess board sweep', () => {
  it('sweep × 3 regimes × 4 elements × 2 batches: every formula compiles and holds every invariant', () => {
    const failures = [];
    for (const x of sweep()) {
      if (x.err) { failures.push(`${x.where}: ${x.err.message}`); continue; }
      const bad = brokenInvariants(x.f, x.element, x.batch);
      if (x.f.architecture?.regime !== x.regime) bad.push(`architecture ${x.f.architecture?.regime}`);
      if (bad.length) failures.push(`${x.where}: ${bad.join('; ')}`);
    }
    expect(sweep().length).toBe(1584 * 3 * 8);
    expect(report(failures)).toEqual(report([]));
  }, 600_000);

  // a muted row is held to mutedFactor × its ceiling; at the 0.05 g floor it
  // may sit up to one grain over (the floor cannot be weighed lower)
  it('no shout material exceeds its ceiling × factor (hero ≤ 2×, muted ≤ 0.3×) + one grain, as % of the weighed concentrate', () => {
    const failures = [];
    let mutedRows = 0;
    let mutedInGrain = 0;
    for (const { where, regime, f, muted } of compiled()) {
      const R = REGIMES[regime];
      for (const r of f.rows) {
        if (!isShout(r.materialId)) continue;
        const isMuted = r.materialId !== f.architecture.hero && muted.has(r.materialId);
        const factor = r.materialId === f.architecture.hero ? R.heroFactor
          : isMuted ? R.mutedFactor : R.nonHeroFactor;
        const ceiling = IMPACT_PROFILES[r.materialId].softCapConcPct * factor;
        const pct = concPct(f, r);
        if (isMuted) {
          mutedRows++;
          if (pct > ceiling + 1e-9) mutedInGrain++;
        }
        if (pct > ceiling + grainPct(f, r) + 1e-9) failures.push(`${where}: ${r.materialId} ${pct.toFixed(3)}% > ${ceiling}%`);
      }
    }
    console.log(`muted rows in the bottle: ${mutedRows}; within one grain over 0.3 × ceiling: ${mutedInGrain}`);
    expect(mutedRows).toBeGreaterThan(0);
    expect(report(failures)).toEqual(report([]));
  });

  // Review round 1, I1: ceilings bind every row (spec §5.4), carriers too;
  // the only exception is a row whose DAMP line says no carrier had room
  it('every row ≤ its ceiling × factor + one grain, or its DAMP line says no carrier had headroom', () => {
    const failures = [];
    const exceptions = Object.fromEntries(REGIME_IDS.map((r) => [r, 0]));
    for (const { where, regime, f, muted } of compiled()) {
      const R = REGIMES[regime];
      let excepted = false;
      for (const r of f.rows) {
        const p = IMPACT_PROFILES[r.materialId];
        if (!p) continue;
        const factor = !isShout(r.materialId) ? 1 : r.materialId === f.architecture.hero ? R.heroFactor
          : muted.has(r.materialId) ? R.mutedFactor : R.nonHeroFactor;
        const pct = concPct(f, r);
        if (pct <= p.softCapConcPct * factor + grainPct(f, r) + 1e-9) continue;
        if (f.log.some((l) => l.startsWith(`DAMP ${r.name} stays at `))) { excepted = true; continue; }
        failures.push(`${where}: ${r.materialId} ${pct.toFixed(3)}% > ${p.softCapConcPct * factor}%`);
      }
      if (excepted) exceptions[regime]++;
    }
    console.log('formulas needing the no-headroom exception, per regime:', JSON.stringify(exceptions));
    expect(report(failures)).toEqual(report([]));
  });

  // Review round 1, I3: the template borrows structure, not the bottle
  // The cardLayerFloor guarantee, measured per layer. A layer the card left
  // empty is exempt by design: it must be filled by something (Middlegame
  // scaffolds it with a carrier too), so it is all template fill and is
  // skipped here rather than diluted by its parts.
  it('Grandmaster template fills (rows the card never held) are ≤ 50 % of each layer the card holds', () => {
    const failures = [];
    for (const [label, card] of reachableCards()) {
      const joined = joinAccord(buildBaseAccord(card, NOTE_MATERIALS, MATERIALS), MATERIALS);
      const c = composeRegime(aggregateWithImpact(joined), joined, { regime: 'GRANDMASTER', cosTheta: COS.GRANDMASTER, reason: 'geometry' }, MATERIALS);
      for (const layer of ['top', 'heart', 'base']) {
        if (!joined.some((r) => r.layer === layer)) continue; // empty card layer: exempt (see above)
        const inLayer = c.rows.filter((r) => r.layer === layer);
        const total = inLayer.reduce((s, r) => s + r.parts, 0);
        const fill = inLayer.filter((r) => r.templateFill).reduce((s, r) => s + r.parts, 0);
        if (fill > 0.5 * total + 1e-12) failures.push(`${label} ${layer}: ${(fill / total * 100).toFixed(1)}%`);
      }
    }
    // what the bottle holds that the card never held, % of the weighed concentrate (reported, not bound)
    const stats = {};
    for (const regime of REGIME_IDS) {
      const xs = compiled().filter((x) => x.regime === regime)
        .map(({ f, held }) => f.rows.filter((r) => !held.has(r.materialId)).reduce((s, r) => s + concPct(f, r), 0))
        .sort((a, b) => a - b);
      stats[regime] = { median: xs[Math.floor(xs.length / 2)].toFixed(1), p90: xs[Math.floor(xs.length * 0.9)].toFixed(1), max: xs[xs.length - 1].toFixed(1) };
    }
    console.log('never-held share of concentrate:', JSON.stringify(stats));
    expect(report(failures)).toEqual(report([]));
  });

  it('T1 share ≥ the regime floor', () => {
    const failures = [];
    for (const { where, regime, f } of compiled()) {
      const floor = regimeFloor(f, regime);
      const t1 = t1Pct(f);
      if (t1 < floor - maxGrainPct(f) - 1e-9) failures.push(`${where}: T1 ${t1.toFixed(2)}% < ${floor}%`);
    }
    expect(report(failures)).toEqual(report([]));
  });

  it('at most one primary per register; at most maxShout shout materials, maxShoutPerLayer per layer', () => {
    const failures = [];
    for (const { where, regime, f } of compiled()) {
      const R = REGIMES[regime];
      const shouts = f.rows.filter((r) => isShout(r.materialId));
      if (shouts.length > R.maxShout) failures.push(`${where}: ${shouts.length} shouts`);
      for (const k of ['top', 'heart', 'base']) {
        const n = shouts.filter((r) => r.layer === k).length;
        if (n > R.maxShoutPerLayer) failures.push(`${where}: ${n} shouts in the ${k}`);
      }
      const registers = new Map();
      for (const r of shouts) {
        const reg = IMPACT_PROFILES[r.materialId].register;
        if (reg) registers.set(reg, [...(registers.get(reg) ?? []), r]);
      }
      for (const [reg, members] of registers) {
        if (members.length > 2) failures.push(`${where}: ${members.length} ${reg} rows`);
        if (members.length === 2) {
          const muted = members.some((r) => concPct(f, r) <= R.mutedFactor * IMPACT_PROFILES[r.materialId].softCapConcPct + grainPct(f, r) + 1e-9);
          if (!muted) failures.push(`${where}: two primary ${reg} rows`);
        }
        const hero = f.architecture.hero;
        if (hero && IMPACT_PROFILES[hero].register === reg && members.length > 1 && members.some((r) => r.materialId === hero)) {
          failures.push(`${where}: the hero shares its ${reg} register`);
        }
      }
    }
    expect(report(failures)).toEqual(report([]));
  });

  it('every DAMP / DAMP OUT / PRUNE / SPACE / SCAFFOLD / ROUTE line names a material that the log\'s numbers bear out', () => {
    const failures = [];
    for (const { where, f, held } of compiled()) {
      const inBottle = new Map(f.rows.map((r) => [r.name, r]));
      const fail = (line, why) => failures.push(`${where}: ${why} — ${line}`);
      const droppedLater = (n, line) => f.log.slice(f.log.indexOf(line) + 1).some((l) => l.startsWith(`DROP ${n} · `));
      const namesIn = (list, line) => {
        for (const n of list.split(' and ')) if (!inBottle.has(n)) fail(line, `${n} is not in the bottle`);
      };
      for (const line of f.log) {
        let m;
        if ((m = /^DAMP OUT (.+?) · /.exec(line))) {
          if (inBottle.has(m[1])) fail(line, 'damped out but weighed');
          if (!byName.has(m[1])) fail(line, 'unknown material');
        } else if ((m = /^DAMP (.+?) stays at \d+\.\d+% of concentrate, over its \d+\.\d+% ceiling — no carrier in the \w+ has headroom it can weigh(?: \(part of the excess went to (.+)\))?$/.exec(line))) {
          if (!inBottle.has(m[1]) && !droppedLater(m[1], line)) fail(line, 'stays but not weighed');
          if (m[2]) namesIn(m[2], line);
        } else if ((m = /^DAMP (.+?) held at (\d+\.\d+)% of concentrate \(compounding ceiling\) → excess to (.+)$/.exec(line))) {
          const r = inBottle.get(m[1]);
          if (r && concPct(f, r) > Number(m[2]) + grainPct(f, r) + 1e-9) fail(line, `weighs ${concPct(f, r).toFixed(3)}%`);
          namesIn(m[3], line);
        } else if ((m = /^PRUNE (.+?) · /.exec(line))) {
          if (inBottle.has(m[1])) fail(line, 'pruned but weighed');
          if (!byName.has(m[1])) fail(line, 'unknown material');
        } else if ((m = /^SPACE (.+?) raised to keep \d+% transparent space$/.exec(line))) {
          if (!inBottle.has(m[1]) && !droppedLater(m[1], line)) fail(line, 'raised but not weighed');
        } else if (line.startsWith('SCAFFOLD ')) {
          // an added row is weighed, or a later DROP line says where its share went
          const n = [...byName.keys()].find((x) => line.startsWith(`SCAFFOLD ${x} `));
          if (!n || (!inBottle.has(n) && !droppedLater(n, line))) fail(line, 'names no weighed row');
        } else if ((m = /^ROUTE IFRA .+? held → excess to (.+)$/.exec(line))) {
          namesIn(m[1], line);
        } else if ((m = / → its share goes to (.+)$/.exec(line)) && line.startsWith('DROP ')) {
          namesIn(m[1], line);
        }
      }
      // every row the card did not hold was introduced by a SCAFFOLD line
      for (const r of f.rows) {
        if (!held.has(r.materialId) && !f.log.some((l) => l.startsWith(`SCAFFOLD ${r.name} `))) fail(r.materialId, 'added without a SCAFFOLD line');
      }
      // every shout the card held and the bottle lacks has the line that removed it
      for (const id of held) {
        if (!isShout(id) || f.rows.some((r) => r.materialId === id)) continue;
        const n = nameOf(id);
        if (!f.log.some((l) => l.startsWith(`PRUNE ${n} · `) || l.startsWith(`DAMP OUT ${n} · `) || l.startsWith(`DROP ${n} · `))) fail(id, 'vanished without a line');
      }
    }
    expect(report(failures)).toEqual(report([]));
  });
});

describe.each(Object.entries(BATCHES))('named chess board cases (%s batch)', (_name, batch) => {
  it('×PROUST at WATER, Middlegame: decanal ≤ 1.0 %, indole ≤ 0.5 %, isobutyl_quinoline ≤ 0.6 %, gamma_undecalactone ≤ 2.0 %, T1 ≥ 28 %', () => {
    if (batch !== BATCHES.small) return; // the brief pins the 7 g bottle
    const card = { topNotes: ['Bergamot', 'Aldehydes'], heartNotes: ['Gardenia', 'Violet Absolute'], baseNotes: ['Castoreum', 'Ambroxide'] };
    const f = compile(card, 'MIDDLEGAME', 'WATER', batch);
    expect(brokenInvariants(f, 'WATER', batch)).toEqual([]);
    expect(f.architecture).toMatchObject({ regime: 'MIDDLEGAME', template: null, hero: null });
    expect(pctOf(f, 'decanal')).toBeLessThanOrEqual(1.0);
    expect(pctOf(f, 'indole')).toBeLessThanOrEqual(0.5);
    expect(pctOf(f, 'isobutyl_quinoline')).toBeLessThanOrEqual(0.6);
    expect(pctOf(f, 'gamma_undecalactone')).toBeLessThanOrEqual(2.0);
    expect(t1Pct(f)).toBeGreaterThanOrEqual(28);
  });

  // Review Focus 3: /CHAOS drift runs before the clamp, so it cannot push the
  // hero past 2 × its ceiling. The salt lifts the hero's row (+30 %) and lowers
  // every other row (−30 %), so the top's other rows give the hero their share.
  it('reach 0.30, a salt that lifts the hero: the Avant-Garde decanal hero is over 2 × its ceiling before the clamp, ≤ 2 × + one grain in the bottle', () => {
    const card = { topNotes: ['Bergamot', 'Aldehydes'], heartNotes: ['Heliotrope', 'Violet Absolute'], baseNotes: ['Amber Accord', 'Ambroxide'] };
    const accord = accordOf(card, 'AVANT_GARDE');
    const neutral = stagesOf(accord, { salt: new Uint8Array(32).fill(128), reach: 0.3 });
    expect(neutral.comp.hero).toBe('decanal');
    const h = neutral.composed.findIndex((r) => r.materialId === 'decanal');
    expect(neutral.composed[h].layer).toBe('top');
    const others = neutral.composed.map((r, i) => [r, i]).filter(([r, i]) => i !== h && r.layer === 'top' && !r.reserve);
    expect(others.length).toBeGreaterThanOrEqual(1); // the top holds ≥ 2 rows
    expect(others.every(([, i]) => i % 32 !== h % 32)).toBe(true); // none shares the hero's salt byte
    const salt = new Uint8Array(32).fill(0);
    salt[h % 32] = 255;
    const drifted = stagesOf(accord, { salt, reach: 0.3 });
    const twice = 2 * IMPACT_PROFILES.decanal.softCapConcPct;
    expect(neutral.concPct[h]).toBeLessThanOrEqual(twice);
    expect(drifted.concPct[h]).toBeGreaterThan(twice);
    for (const element of ELEMENTS) {
      const f = compile(card, 'AVANT_GARDE', element, batch, { salt, chaosReach: 0.3 });
      expect(brokenInvariants(f, element, batch), element).toEqual([]);
      expect(f.architecture.hero, element).toBe('decanal');
      const r = f.rows.find((x) => x.materialId === 'decanal');
      expect(r, element).toBeTruthy();
      expect(concPct(f, r), element).toBeLessThanOrEqual(twice + grainPct(f, r) + 1e-9);
      expect(f.log.some((l) => l.startsWith(`DAMP ${r.name} held at ${twice.toFixed(2)}% of concentrate`)), element).toBe(true);
    }
  });

  // Review Focus 4: the hero's 2 × ceiling is more than IFRA allows at FIRE, so
  // IFRA, not the ceiling, sets the hero's dose, and the bottle holds it (own
  // limit and every standard the hero carries).
  it.each([
    ['citral', 'top'],
    ['ylang_ylang_oil', 'heart'],
  ])('Avant-Garde at FIRE: IFRA binds the %s hero (%s) and the bottle holds its limits', (heroId, layer) => {
    const m = byId.get(heroId);
    const rows = [{ materialId: heroId, parts: 50 }];
    for (const id of ['bergamot_oil', 'hedione', 'iso_e_super']) rows.push({ materialId: id, parts: 10 });
    const baseAccord = { rows, geometry: { cosTheta: COS.AVANT_GARDE } };
    // the hero's allowance, % of product: its own limit and each standard it carries
    const allowance = Math.min(
      ...[m.ifraCat4MaxPct, ...(m.ifraConstituents ?? [])
        .filter((c) => c.standardCat4MaxPct != null && c.pctInMaterial > 0)
        .map((c) => c.standardCat4MaxPct / (c.pctInMaterial / 100))].filter((x) => x != null),
    );
    const twiceProduct = 2 * IMPACT_PROFILES[heroId].softCapConcPct * TARGET_PCT.FIRE / 100;
    expect(twiceProduct).toBeGreaterThan(allowance);
    // before IFRA: after the clamp the hero is still above its allowance
    const st = stagesOf(baseAccord);
    expect(st.comp.hero).toBe(heroId);
    const h = st.rows.findIndex((r) => r.materialId === heroId);
    expect(st.rows[h].layer).toBe(layer);
    const concentrateG = batch.grams * TARGET_PCT.FIRE / 100;
    const neat = neatGramsByRow(st.rows, st.split, concentrateG);
    const clamp = clampToCeilings(st.rows, neat, concentrateG, st.arch.regime, heroId, batch.grams, ifraLimits(st.rows), { element: 'FIRE' });
    expect(clamp.neat[h] / batch.grams * 100).toBeGreaterThan(allowance);
    // in the bottle: at or under its own limit and every standard it carries
    const f = computeFormula({ baseAccord, salt: SALT, kit: MATERIALS, batch, modulators: { element: 'FIRE', restWeeks: 4, solTilt: null, chaosReach: null } });
    expect(brokenInvariants(f, 'FIRE', batch)).toEqual([]);
    expect(f.architecture.hero).toBe(heroId);
    const r = f.rows.find((x) => x.materialId === heroId);
    expect(r).toBeTruthy();
    expect(r.neatPct).toBeLessThanOrEqual(m.ifraCat4MaxPct + 1e-9);
    const entries = f.ifra.filter((e) => e.materialId === heroId || (e.materialIds ?? []).includes(heroId));
    expect(entries.length).toBeGreaterThanOrEqual(1);
    for (const e of entries) {
      expect(e.ok, e.standard ?? e.materialId).toBe(true);
      expect(e.neatPct, e.standard ?? e.materialId).toBeLessThanOrEqual(e.limitPct + 1e-9);
    }
    expect(r.neatPct).toBeLessThan(twiceProduct);
  });

  it('Avant-Garde Clove Bud at FIRE: eugenol is the hero and stays within IFRA (its 2 × ceiling is under its IFRA limit)', () => {
    const card = { topNotes: ['Bergamot'], heartNotes: ['Clove Bud'], baseNotes: ['Iso E Super'] };
    const f = compile(card, 'AVANT_GARDE', 'FIRE', batch);
    expect(brokenInvariants(f, 'FIRE', batch)).toEqual([]);
    expect(f.architecture.hero).toBe('eugenol');
    const r = f.rows.find((x) => x.materialId === 'eugenol');
    expect(r).toBeTruthy();
    expect((r.grams * r.stock) / batch.grams * 100).toBeLessThanOrEqual(byId.get('eugenol').ifraCat4MaxPct + 1e-9);
    expect(f.log.some((l) => l.startsWith('ARCHITECTURE AVANT-GARDE · cos θ '))).toBe(true);
  });

  it('Grandmaster on a skeleton\'s own materials picks that skeleton', () => {
    for (const sk of GRANDMASTER_SKELETONS) {
      const baseAccord = {
        rows: sk.rows.map((r) => ({ materialId: r.materialId, parts: r.pct })),
        geometry: { cosTheta: COS.GRANDMASTER, novelty: 0.36, coherence: 0.64 },
      };
      const f = computeFormula({ baseAccord, salt: SALT, kit: MATERIALS, batch, modulators: { element: 'EARTH', restWeeks: 4, solTilt: null, chaosReach: null } });
      expect(f.architecture.template, sk.id).toBe(sk.id);
      expect(f.log[4], sk.id).toBe(`ARCHITECTURE GRANDMASTER · ${sk.name} template · cos θ ${COS.GRANDMASTER.toFixed(3)} (novelty 0.36 · coherence 0.64)`);
    }
  });
});

describe('layer split', () => {
  // Review round 1: Middlegame / Avant-Garde take the split from the card's
  // raw (pre-impact) layer shares, as before the chess board
  it.each(['MIDDLEGAME', 'AVANT_GARDE'])('%s: designSplit = projectToBands(rawLayerShares) of the raw scaffolded card', (regime) => {
    const card = { topNotes: ['Bergamot', 'Aldehydes'], heartNotes: ['Gardenia', 'Violet Absolute'], baseNotes: ['Castoreum', 'Ambroxide'] };
    const f = compile(card, regime, 'WATER', BATCHES.small);
    const joined = joinAccord(buildBaseAccord(card, NOTE_MATERIALS, MATERIALS), MATERIALS);
    const want = projectToBands(rawLayerShares(scaffoldLayers(joined, MATERIALS).rows));
    for (const k of ['top', 'heart', 'base']) expect(f.designSplit[k], k).toBeCloseTo(want[k], 9);
  });
  it('Grandmaster takes its template split', () => {
    const card = { topNotes: ['Bergamot', 'Aldehydes'], heartNotes: ['Gardenia', 'Violet Absolute'], baseNotes: ['Castoreum', 'Ambroxide'] };
    const f = compile(card, 'GRANDMASTER', 'WATER', BATCHES.small);
    const sk = GRANDMASTER_SKELETONS.find((x) => x.id === f.architecture.template);
    expect(f.designSplit).toEqual(sk.split);
  });
});

describe('architecture line and result', () => {
  const card = { topNotes: ['Bergamot'], heartNotes: ['Rose de Mai'], baseNotes: ['Iso E Super', 'Labdanum'] };
  const run = (baseAccord) => computeFormula({
    baseAccord, salt: SALT, kit: MATERIALS, batch: BATCHES.small,
    modulators: { element: 'WATER', restWeeks: 4, solTilt: null, chaosReach: null },
  });
  it('an accord sealed without geometry is a Middlegame, and the log says so after the four source lines', () => {
    const f = run(buildBaseAccord(card, NOTE_MATERIALS, MATERIALS));
    expect(f.architecture).toEqual({ regime: 'MIDDLEGAME', template: null, hero: null, cosTheta: null });
    expect(f.log[4]).toBe('ARCHITECTURE MIDDLEGAME · geometry not sealed with this accord');
  });
  it('unreadable geometry → Middlegame, logged as unreadable', () => {
    const f = run({ ...buildBaseAccord(card, NOTE_MATERIALS, MATERIALS), geometry: { cosTheta: 'x' } });
    expect(f.log[4]).toBe('ARCHITECTURE MIDDLEGAME · geometry unreadable');
  });
  it('a sealed Middlegame names its cos θ', () => {
    const f = run({ ...buildBaseAccord(card, NOTE_MATERIALS, MATERIALS), geometry: { cosTheta: 0.9 } });
    expect(f.architecture).toEqual({ regime: 'MIDDLEGAME', template: null, hero: null, cosTheta: 0.9 });
    expect(f.log[4]).toBe('ARCHITECTURE MIDDLEGAME · cos θ 0.900');
  });
});

describe('aggregateWithImpact / composeRegime (pure)', () => {
  const join = (rows) => joinAccord({ rows }, MATERIALS);
  it('divides parts by impactWeight and leaves the input untouched', () => {
    const rows = join([{ materialId: 'hedione', parts: 3 }, { materialId: 'indole', parts: 3 }]);
    const before = JSON.stringify(rows);
    const out = aggregateWithImpact(rows);
    expect(JSON.stringify(rows)).toBe(before);
    expect(out.map((r) => r.parts)).toEqual([3, 3 / 30]);
  });

  it('a register keeps one primary and one muted; a third voice is pruned and named, its parts to the layer\'s carriers', () => {
    // narcotic: ylang 8/8 = 1, γ-undecalactone 8/16 = 0.5, indole 6/30 = 0.2
    const raw = join([
      { materialId: 'hedione', parts: 5 }, { materialId: 'ylang_ylang_oil', parts: 8 },
      { materialId: 'gamma_undecalactone', parts: 8 }, { materialId: 'indole', parts: 6 },
    ]);
    const c = composeRegime(aggregateWithImpact(raw), raw, { regime: 'MIDDLEGAME', cosTheta: 0.9, reason: 'geometry' }, MATERIALS);
    expect(c.rows.map((r) => r.materialId)).toEqual(['hedione', 'ylang_ylang_oil', 'gamma_undecalactone']);
    expect(c.rows.find((r) => r.materialId === 'gamma_undecalactone').muted).toBe(true);
    expect(c.rows.find((r) => r.materialId === 'hedione').parts).toBeCloseTo(5 + 0.2, 12);
    expect(c.hero).toBeNull();
    expect(c.lines).toContain(`PRUNE ${nameOf('indole')} · a third narcotic voice — the register keeps ${nameOf('ylang_ylang_oil')}`);
  });

  it('Avant-Garde crowns the shout with the largest raw parts; its register keeps only the hero', () => {
    const raw = join([
      { materialId: 'hedione', parts: 5 }, { materialId: 'indole', parts: 9 }, { materialId: 'ylang_ylang_oil', parts: 8 },
    ]);
    const c = composeRegime(aggregateWithImpact(raw), raw, { regime: 'AVANT_GARDE', cosTheta: 0.4, reason: 'geometry' }, MATERIALS);
    expect(c.hero).toBe('indole');
    expect(c.rows.map((r) => r.materialId)).toEqual(['hedione', 'indole']);
    expect(c.lines[0]).toBe('ARCHITECTURE AVANT-GARDE · cos θ 0.400');
    expect(c.lines).toContain(`PRUNE ${nameOf('ylang_ylang_oil')} · the hero holds the narcotic register alone — the register keeps ${nameOf('indole')}`);
  });
});
