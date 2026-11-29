// Chess board Task 3 (spec §2 root causes 1–3, §5.4 settle fixes): no dead-ends.
// Every card the collider can reach compiles at every element and batch: an
// empty layer is scaffolded with a carrier, a one-material base gets a second,
// IFRA excess is water-filled onto the layer's carriers, and a dropped row's
// share goes to the carriers, never to a shout (T4/T5) row.
// Salt fill 128, no /SOL reading, /CHAOS at its default reach.
import { describe, it, expect } from 'vitest';
import {
  computeFormula, FormulaInfeasible, BATCHES, BANDS, TARGET_PCT, MIN_WEIGH_G,
  ETHANOL_G_PER_ML, FILL_MAX, STRENGTH_TOL_PT, LAYERS, joinAccord,
} from '../formulaEngine';
import { buildBaseAccord } from '../baseAccord';
import { MATERIALS } from '../materials';
import { NOTE_MATERIALS } from '../noteInterpretation';
import { isShout } from '../compoundingProfile';
import { scaffoldLayers } from '../chessboard';
import { reachableCards } from './reachableCards';
import { standardTotals } from './standardTotals';

const ELEMENTS = ['AIR', 'WATER', 'EARTH', 'FIRE'];
const SALT = new Uint8Array(32).fill(128);
const byId = new Map(MATERIALS.map((m) => [m.id, m]));
const nameOf = (id) => byId.get(id).name;

const compile = (card, element, batch) => computeFormula({
  baseAccord: buildBaseAccord(card, NOTE_MATERIALS, MATERIALS),
  salt: SALT, kit: MATERIALS, batch,
  modulators: { element, restWeeks: 4, solTilt: null, chaosReach: null },
});

// Every invariant of the global constraints, as a list of broken ones (empty = holds).
function brokenInvariants(f, element, batch) {
  const bad = [];
  if (!(Math.abs(f.actualPct - TARGET_PCT[element]) <= STRENGTH_TOL_PT)) bad.push(`strength ${f.actualPct}`);
  for (const r of f.rows) {
    if (!(r.grams >= MIN_WEIGH_G)) bad.push(`${r.materialId} ${r.grams} g under the floor`);
    if (!(Math.abs(r.grams * 100 - Math.round(r.grams * 100)) < 1e-9)) bad.push(`${r.materialId} not on 0.01 g`);
  }
  const weighed = f.rows.reduce((s, r) => s + r.grams, 0);
  if (!(Math.abs(weighed + f.alcoholGrams - batch.grams) < 0.005)) bad.push('grams do not sum to the batch');
  if (!(f.alcoholGrams >= 0)) bad.push(`ethanol ${f.alcoholGrams}`);
  if (!(batch.grams / ETHANOL_G_PER_ML <= FILL_MAX * batch.vialMl)) bad.push('overfilled vial');
  // weighed split: inside the bands, or outside by at most one grain of the coarsest stock
  const sums = { top: 0, heart: 0, base: 0 };
  for (const r of f.rows) sums[r.layer] += r.grams * r.stock;
  const conc = sums.top + sums.heart + sums.base;
  const tolPt = (0.01 * Math.max(...f.rows.map((r) => r.stock))) / conc * 100;
  for (const k of LAYERS) {
    const share = (sums[k] / conc) * 100;
    const miss = Math.max(0, BANDS[k][0] - share, share - BANDS[k][1]);
    if (miss > tolPt + 1e-9) bad.push(`${k} ${share.toFixed(2)}% outside its band`);
  }
  if (!f.ifra.every((e) => e.ok && e.neatPct <= e.limitPct + 1e-9)) bad.push('an ifra entry is not ok');
  for (const [key, t] of standardTotals(f, batch.grams)) if (t.usage > 1 + 1e-9) bad.push(`IFRA ${key} usage ${t.usage}`);
  return bad;
}

const expectHolds = (f, element, batch) => expect(brokenInvariants(f, element, batch)).toEqual([]);
const neatPct = (f, id, batch) => {
  const r = f.rows.find((x) => x.materialId === id);
  return r ? (r.grams * r.stock) / batch.grams * 100 : 0;
};

describe.each(Object.entries(BATCHES))('named dead-ends (%s batch)', (_name, batch) => {
  it('Clove Bud as the only heart note compiles at FIRE and eugenol holds its IFRA limit', () => {
    // Bergamot (the note) brings Hedione to the heart; under Cardamom the heart
    // holds Eugenol alone and the excess needs the Hedione reserve (spec §2: 177
    // formulas threw "no uncapped heart row")
    for (const top of ['Bergamot', 'Cardamom']) {
      const f = compile({ topNotes: [top], heartNotes: ['Clove Bud'], baseNotes: ['Iso E Super'] }, 'FIRE', batch);
      expectHolds(f, 'FIRE', batch);
      expect(f.rows.some((r) => r.materialId === 'eugenol')).toBe(true);
      expect(neatPct(f, 'eugenol', batch)).toBeLessThanOrEqual(byId.get('eugenol').ifraCat4MaxPct + 1e-9);
      expect(f.log.some((l) => l.startsWith('ROUTE IFRA Eugenol held → excess to '))).toBe(true);
      if (top === 'Cardamom') expect(f.log).toContain(`SCAFFOLD ${nameOf('hedione')} takes ${nameOf('eugenol')}'s IFRA excess in the heart`);
    }
  });

  it('Lemon Verbena + Cardamom top compiles at FIRE; the Citral total ≤ its limit; a ROUTE line names Bergamot', () => {
    const f = compile({ topNotes: ['Lemon Verbena', 'Cardamom'], heartNotes: ['Rose de Mai'], baseNotes: ['Iso E Super', 'Labdanum'] }, 'FIRE', batch);
    expectHolds(f, 'FIRE', batch);
    const citral = f.ifra.find((e) => e.standard === 'Citral');
    expect(citral.neatPct).toBeLessThanOrEqual(citral.limitPct + 1e-9);
    expect(f.log.some((l) => /^ROUTE IFRA Citral held → excess to .*Bergamot/.test(l))).toBe(true);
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

// Named, inspected exceptions (spec G1). Each is a FIRE overfill: a 10%-only
// shout liquid (decanal, cis-3-hexenol, galbanum) carries 9–10% of the
// concentrate as neat, so its 10% stock alone weighs 1.5–1.8 g and the
// weighed stocks pass the batch weight. No Task 3 repair (scaffold, IFRA
// route, drop route) moves mass off a row that is legal but too dilute; the
// compounding ceilings of chess board Task 4 (decanal ≤ 1.0%, cis-3-hexenol
// ≤ 0.9%, galbanum ≤ 1.2% of concentrate) close them, and Task 4 empties
// this list. Keyed by note list (the reachableCards label before the pair).
const OVERFILL_UNTIL_CEILINGS = new Set([
  'Osmanthus+Tiare | Iris Pallida+Gardenia | Australian Sandalwood+Vanilla Absolute FIRE/small',
  'Osmanthus+Tiare | Iris Pallida+Gardenia | Australian Sandalwood+Vanilla Absolute FIRE/large',
  'Aldehydes+Peach Blossom | Iris+Ylang-Ylang Extra+Clove Bud | Sandalwood+Benzoin Siam FIRE/small',
  'Aldehydes+Peach Blossom | Iris+Ylang-Ylang Extra+Clove Bud | Sandalwood+Benzoin Siam FIRE/large',
  'Aldehydes+Peach Blossom | Iris+Ylang-Ylang Extra+Clove Bud | Oud Kyara+Benzoin Siam FIRE/small',
  'Aldehydes+Peach Blossom | Iris+Ylang-Ylang Extra+Clove Bud | Oud Kyara+Benzoin Siam FIRE/large',
  'Violet Leaf+Aldehydes | Muguet+Violet Absolute | Birch Tar+Ambroxide FIRE/small',
  'Violet Leaf+Aldehydes | Muguet+Violet Absolute | Birch Tar+Ambroxide FIRE/large',
  'Violet Leaf+Aldehydes | Muguet+Violet Absolute+Cinnamon Bark | Birch Tar+Ambroxide FIRE/small',
  'Violet Leaf+Aldehydes | Muguet+Violet Absolute+Cinnamon Bark | Birch Tar+Ambroxide FIRE/large',
  'Violet Leaf+Aldehydes | Muguet+Violet Absolute+Cinnamon Bark | Castoreum+Ambroxide FIRE/small',
  'Violet Leaf+Aldehydes | Muguet+Violet Absolute+Cinnamon Bark | Castoreum+Ambroxide FIRE/large',
  'Tiare+Violet Leaf | Tuberose+Iris | Vetiver Bourbon+Sandalwood FIRE/large',
  'Tiare+Violet Leaf | Tuberose+Iris | Civet Absolute+Sandalwood FIRE/large',
  'Tiare+Violet Leaf | Tuberose+Iris+Rose Absolute | Vetiver Bourbon+Sandalwood FIRE/small',
  'Tiare+Violet Leaf | Tuberose+Iris+Rose Absolute | Vetiver Bourbon+Sandalwood FIRE/large',
  'Tiare+Violet Leaf | Tuberose+Iris+Rose Absolute | Civet Absolute+Sandalwood FIRE/large',
  'Galbanum+Violet Leaf | Ambrette Heart+Iris+Rose Absolute | Civet Absolute+Sandalwood FIRE/small',
  'Galbanum+Violet Leaf | Ambrette Heart+Iris+Rose Absolute | Civet Absolute+Sandalwood FIRE/large',
  'Galbanum+Violet Leaf | Ambrette Heart+Iris+Rose Absolute | Vetiver Bourbon+Sandalwood FIRE/small',
  'Galbanum+Violet Leaf | Ambrette Heart+Iris+Rose Absolute | Vetiver Bourbon+Sandalwood FIRE/large',
]);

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
    const excepted = [];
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
          if (OVERFILL_UNTIL_CEILINGS.has(where) && /^weighed stocks exceed the batch weight/.test(err.message)) excepted.push(where);
          else failures.push(`${where}: ${err.message}`);
        }
      }
    }
    expect({ failing: failures.length, first10: failures.slice(0, 10) }).toEqual({ failing: 0, first10: [] });
    // every named exception is still exactly that overfill (none silently fixed or changed)
    expect(excepted.sort()).toEqual([...OVERFILL_UNTIL_CEILINGS].sort());
    expect(compiled).toBe(1584 * 8 - OVERFILL_UNTIL_CEILINGS.size);
  }, 300_000);
});
