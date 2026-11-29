// Test helper (chess board, global constraints): every invariant a compiled
// formula must hold, as a list of broken ones (empty = holds). Shared by the
// dead-end sweep (Task 3) and the chess board sweep (Task 4).
import {
  BANDS, TARGET_PCT, MIN_WEIGH_G, ETHANOL_G_PER_ML, FILL_MAX, STRENGTH_TOL_PT, LAYERS,
} from '../formulaEngine';
import { standardTotals } from './standardTotals';

export function brokenInvariants(f, element, batch) {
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

// Weighed concentrate (Σ grams × stock) and one row's share of it, in %.
export const weighedConcentrate = (f) => f.rows.reduce((s, r) => s + r.grams * r.stock, 0);
export const concPct = (f, r) => (r.grams * r.stock) / weighedConcentrate(f) * 100;
// One 0.01 g grain of a row's stock, as % of the weighed concentrate.
export const grainPct = (f, r) => (0.01 * r.stock) / weighedConcentrate(f) * 100;
