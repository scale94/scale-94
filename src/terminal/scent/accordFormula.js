// The opened accord becomes the formula on the compiled artifact (spec §5.3,
// §5.4; P3 ruling 6). Pure: no React, DOM, GL, WASM or WebCrypto.
//
//   (opened accord + salt, spine element/phase + periphery, envelope meta)
//     → { v:1, state, batches:{ small, large }, notes, envelope, modulators, sources }
//
// Both batches compile from the one opened accord: the salt is never stored
// (opened vial, decision 17), so a batch chosen later could not be recomputed.
// A batch the engine cannot satisfy is stored as { state:'infeasible', reason, batch };
// nothing here ever fakes a formula to fill the slot.
import { computeFormula, joinAccord, BATCHES, FormulaInfeasible } from './formulaEngine';
import { readModulators } from './modulators';
import { MATERIALS } from './materials';

export const FORMULA_V = 1;

export function buildAccordFormula({ baseAccord, salt }, { element, phase, periphery }, envelopeMeta, kit = MATERIALS) {
  const m = readModulators({ element, phase, periphery });
  const modulators = {
    element: m.element, restWeeks: m.restWeeks, solTilt: m.solTilt, chaosReach: m.chaosReach,
  };
  // A seal outlives deploys: an accord sealed against an older kit may name a
  // material this kit no longer holds. That is a named state, never a throw —
  // a throw here would leave the altar cooling silently on every ignite.
  let kitGap = null;
  try { joinAccord(baseAccord, kit); }
  catch (err) { kitGap = `the kit no longer holds this accord — ${err.message}`; }
  // Batch lock (spec §3 G4): the 10 g bottle is the 7 g bottle, scaled. The
  // small batch compiles normally; the large one is weighed from the small
  // batch's settled neat % (canonical mode) and keeps its architecture, drops
  // and snaps (its SNAP lines join the inherited log, before the BATCH line).
  // A small batch that is infeasible leaves the large one to compile on its
  // own. canonical / canonicalLog are a compile-time handoff only: their
  // full-precision neat % carry the salt's /CHAOS drift, so they never reach
  // the stored (signed) formula.
  const batches = {};
  let lock = null;
  const compile = (batch, from) => {
    if (kitGap) return { state: 'infeasible', reason: kitGap, batch: { grams: batch.grams, vialMl: batch.vialMl } };
    try {
      const f = computeFormula({
        baseAccord, salt, batch, kit, modulators: { ...modulators, labels: m.labels },
        ...(from ? {
          canonical: from.canonical,
          canonicalLog: [...from.canonicalLog, ...from.log.filter((l) => l.startsWith('SNAP '))],
          canonicalBatchG: from.batch.grams,
        } : {}),
      });
      const stored = { ...f };
      delete stored.canonical;
      delete stored.canonicalLog;
      if (!from) lock = f;
      return {
        state: 'ok',
        ...stored,
        ...(from ? { architecture: from.architecture, dropped: from.dropped, snapped: [...from.snapped, ...f.snapped] } : {}),
      };
    } catch (err) {
      if (!(err instanceof FormulaInfeasible)) throw err;
      return { state: 'infeasible', reason: err.message, batch: { grams: batch.grams, vialMl: batch.vialMl } };
    }
  };
  batches.small = compile(BATCHES.small, null);
  batches.large = compile(BATCHES.large, lock);
  const anyOk = Object.values(batches).some((b) => b.state === 'ok');
  return {
    v: FORMULA_V,
    state: anyOk ? 'ok' : 'infeasible',
    batches,
    notes: baseAccord.notes ?? [],
    envelope: { ...envelopeMeta },
    modulators,
    sources: m.sources,
  };
}
