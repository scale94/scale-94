// Chess board Task 3 (spec §2 root causes 1–3, §5.4 settle fixes): no dead-ends.
// Every card the collider can reach compiles at every element and batch: an
// empty layer is scaffolded with a carrier, a one-material base gets a second,
// IFRA excess is water-filled onto the layer's carriers, and a dropped row's
// share goes to the carriers, never to a shout (T4/T5) row.
// Salt fill 128, no /SOL reading, /CHAOS at its default reach.
import { describe, it, expect } from 'vitest';
import { computeFormula, FormulaInfeasible, BATCHES, joinAccord } from '../formulaEngine';
import { buildBaseAccord } from '../baseAccord';
import { MATERIALS } from '../materials';
import { NOTE_MATERIALS } from '../noteInterpretation';
import { isShout } from '../compoundingProfile';
import { scaffoldLayers } from '../chessboard';
import { reachableCards } from './reachableCards';
import { brokenInvariants } from './formulaInvariants';

const ELEMENTS = ['AIR', 'WATER', 'EARTH', 'FIRE'];
const SALT = new Uint8Array(32).fill(128);
const byId = new Map(MATERIALS.map((m) => [m.id, m]));
const nameOf = (id) => byId.get(id).name;

const compile = (card, element, batch) => computeFormula({
  baseAccord: buildBaseAccord(card, NOTE_MATERIALS, MATERIALS),
  salt: SALT, kit: MATERIALS, batch,
  modulators: { element, restWeeks: 4, solTilt: null, chaosReach: null },
});

const expectHolds = (f, element, batch) => expect(brokenInvariants(f, element, batch)).toEqual([]);
const neatPct = (f, id, batch) => {
  const r = f.rows.find((x) => x.materialId === id);
  return r ? (r.grams * r.stock) / batch.grams * 100 : 0;
};

describe.each(Object.entries(BATCHES))('named dead-ends (%s batch)', (_name, batch) => {
  it('Clove Bud as the only heart note compiles at FIRE and eugenol holds its IFRA limit', () => {
    // Bergamot (the note) brings Hedione to the heart; under Cardamom the heart
    // holds Eugenol alone and the excess needs the Hedione reserve (spec §2: 177
    // formulas threw "no uncapped heart row"). Since the chess board's
    // compounding ceiling (Task 4) Eugenol is held at 1.8% of concentrate
    // before IFRA is reached, so the excess leaves on a DAMP line, not a ROUTE.
    for (const top of ['Bergamot', 'Cardamom']) {
      const f = compile({ topNotes: [top], heartNotes: ['Clove Bud'], baseNotes: ['Iso E Super'] }, 'FIRE', batch);
      expectHolds(f, 'FIRE', batch);
      expect(f.rows.some((r) => r.materialId === 'eugenol')).toBe(true);
      expect(neatPct(f, 'eugenol', batch)).toBeLessThanOrEqual(byId.get('eugenol').ifraCat4MaxPct + 1e-9);
      expect(f.log.some((l) => l.startsWith(`DAMP ${nameOf('eugenol')} held at 1.80% of concentrate (compounding ceiling) → excess to ${nameOf('hedione')}`))).toBe(true);
      if (top === 'Cardamom') expect(f.log).toContain(`SCAFFOLD ${nameOf('hedione')} takes ${nameOf('eugenol')}'s excess over its ceiling in the heart`);
    }
  });

  // Task 4: Citral's compounding ceiling (1.5% of concentrate) now holds it
  // before the summed Citral standard binds, so its excess reaches Bergamot on
  // a DAMP line rather than a ROUTE line
  it('Lemon Verbena + Cardamom top compiles at FIRE; the Citral total ≤ its limit; the excess of Citral goes to Bergamot', () => {
    const f = compile({ topNotes: ['Lemon Verbena', 'Cardamom'], heartNotes: ['Rose de Mai'], baseNotes: ['Iso E Super', 'Labdanum'] }, 'FIRE', batch);
    expectHolds(f, 'FIRE', batch);
    const citral = f.ifra.find((e) => e.standard === 'Citral');
    expect(citral.neatPct).toBeLessThanOrEqual(citral.limitPct + 1e-9);
    expect(f.log.some((l) => /^(ROUTE IFRA Citral held|DAMP Citral .* held at 1\.50% of concentrate \(compounding ceiling\)) → excess to .*Bergamot/.test(l))).toBe(true);
  });

  it('Orris Root as the only top note compiles; the top holds Bergamot; a SCAFFOLD line says so', () => {
    const f = compile({ topNotes: ['Orris Root'], heartNotes: ['Rose de Mai'], baseNotes: ['Labdanum'] }, 'WATER', batch);
    expectHolds(f, 'WATER', batch);
    const top = f.rows.filter((r) => r.layer === 'top').map((r) => r.materialId);
    expect(top).toEqual(['bergamot_oil']);
    expect(f.log).toContain(`SCAFFOLD ${nameOf('bergamot_oil')} carries the top — the card held no top material`);
  });

  it('Aldehydes + Calone top compiles at AIR', () => {
    const f = compile({ topNotes: ['Aldehydes', 'Calone'], heartNotes: ['Iris'], baseNotes: ['White Musk'] }, 'AIR', batch);
    expectHolds(f, 'AIR', batch);
    expect(f.rows.some((r) => r.layer === 'top')).toBe(true);
  });

  // Review Focus 5
  it('a card mapping to one material per layer compiles with ≥ 2 base materials', () => {
    const card = { topNotes: ['Cardamom'], heartNotes: ['Ylang-Ylang Extra'], baseNotes: ['Patchouli Heart'] };
    for (const element of ELEMENTS) {
      const f = compile(card, element, batch);
      expectHolds(f, element, batch);
      expect(f.rows.filter((r) => r.layer === 'base').length, element).toBeGreaterThanOrEqual(2);
      expect(f.log, element).toContain(`SCAFFOLD ${nameOf('iso_e_super')} joins the base — one material alone cannot hold it`);
    }
  });

  it('a dropped row\'s share never lands on a shout row, and the DROP line names its heirs', () => {
    let drops = 0;
    for (const [label, card] of reachableCards().slice(0, 200)) for (const element of ELEMENTS) {
      let f;
      try { f = compile(card, element, batch); } catch (err) { if (err instanceof FormulaInfeasible) continue; throw err; }
      for (const line of f.log.filter((l) => l.startsWith('DROP '))) {
        drops++;
        const heirs = line.split(' → its share goes to ')[1];
        expect(heirs, `${label} ${element}: ${line}`).toBeTruthy();
        for (const name of heirs.split(' and ')) {
          const m = MATERIALS.find((x) => x.name === name);
          expect(m, name).toBeTruthy();
          expect(isShout(m.id), `${label} ${element}: ${line}`).toBe(false);
        }
      }
    }
    expect(drops).toBeGreaterThan(0);
  });
});

describe('scaffoldLayers (pure)', () => {
  it('appends after the card rows, leaves the input untouched, and names each added row', () => {
    const joined = joinAccord({ rows: [{ materialId: 'beta_ionone', parts: 1 }, { materialId: 'patchouli_oil', parts: 2 }] }, MATERIALS);
    const before = JSON.stringify(joined);
    const { rows, lines } = scaffoldLayers(joined, MATERIALS);
    expect(JSON.stringify(joined)).toBe(before);
    expect(rows.slice(0, 2)).toEqual(joined);
    expect(rows.slice(2).map((r) => [r.materialId, r.layer, r.parts])).toEqual([
      ['bergamot_oil', 'top', 1], ['iso_e_super', 'base', 1],
    ]);
    expect(lines).toEqual([
      `SCAFFOLD ${nameOf('bergamot_oil')} carries the top — the card held no top material`,
      `SCAFFOLD ${nameOf('iso_e_super')} joins the base — one material alone cannot hold it`,
    ]);
  });

  it('a base of Iso E Super alone is joined by cedarwood; a kit without the carrier leaves the layer empty', () => {
    const joined = joinAccord({ rows: [{ materialId: 'bergamot_oil', parts: 1 }, { materialId: 'hedione', parts: 1 }, { materialId: 'iso_e_super', parts: 3 }] }, MATERIALS);
    expect(scaffoldLayers(joined, MATERIALS).rows.slice(3).map((r) => [r.materialId, r.parts])).toEqual([['cedarwood_atlas_oil', 1.5]]);
    const kit = MATERIALS.filter((m) => m.id !== 'bergamot_oil');
    const noTop = joinAccord({ rows: [{ materialId: 'hedione', parts: 1 }, { materialId: 'iso_e_super', parts: 1 }, { materialId: 'cedarwood_atlas_oil', parts: 1 }] }, kit);
    expect(scaffoldLayers(noTop, kit)).toEqual({ rows: noTop, lines: [] });
  });
});

describe('sweep: every reachable card compiles', () => {
  it('runs over the 1,584 reachable cards', () => {
    expect(reachableCards().length).toBe(1584);
  });

  it('every reachableCards() card × AIR/WATER/EARTH/FIRE × small/large compiles, and every formula holds bands, strength, floor, IFRA by standard, fill', () => {
    const failures = [];
    let compiled = 0;
    for (const [label, card] of reachableCards()) {
      const notes = label.slice(0, label.lastIndexOf(' ('));
      for (const element of ELEMENTS) for (const [batchName, batch] of Object.entries(BATCHES)) {
        const where = `${notes} ${element}/${batchName}`;
        try {
          const f = compile(card, element, batch);
          compiled++;
          const bad = brokenInvariants(f, element, batch);
          // log honesty: every row the card did not hold was added by a SCAFFOLD line
          const held = new Set(buildBaseAccord(card, NOTE_MATERIALS, MATERIALS).rows.map((r) => r.materialId));
          for (const r of f.rows) {
            if (!held.has(r.materialId) && !f.log.some((l) => l.startsWith(`SCAFFOLD ${r.name} `))) bad.push(`${r.materialId} added without a SCAFFOLD line`);
          }
          if (bad.length) failures.push(`${where}: ${bad.join('; ')}`);
        } catch (err) {
          if (!(err instanceof FormulaInfeasible)) throw err;
          failures.push(`${where}: ${err.message}`);
        }
      }
    }
    expect({ failing: failures.length, first10: failures.slice(0, 10) }).toEqual({ failing: 0, first10: [] });
    // zero infeasible: the compounding ceilings (Task 4) closed the 21 FIRE
    // overfills Task 3 had allow-listed
    expect(compiled).toBe(1584 * 8);
  }, 300_000);
});
