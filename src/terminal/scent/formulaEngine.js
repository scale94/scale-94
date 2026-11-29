// Fragrance formula engine (spec §7.2). Pure: no React, DOM, GL, WASM or WebCrypto.
//
// computeFormula turns a base accord (parts per kit material) plus the
// modulators into a weighable formula for one batch. The pipeline is factored
// into small pure steps so later tasks can insert modulation between them:
//
//   joinAccord → resolveArchitecture → aggregateWithImpact → composeRegime
//   → scaffoldLayers (chessboard.js) → withReserves →
//   rawLayerShares → projectToBands (Grandmaster: the template split) →
//   applySolTilt → applyChaos (per-row drift) → neatGramsByRow →
//   clampToCeilings (chessboard.js: DAMP OUT, DAMP, SPACE) → settle (IFRA
//   cap ⇄ stock selection; IFRA limits are per standard, summed across rows —
//   ifraLimits; excess and dropped shares go to the layer's CARRIERS)
//   → roundWeighed (per-layer largest remainder) → ifraStepDown →
//   ceilingStepDown → bandRepair
//   → (only if the batch overfills: snapToNeatFloor, then weigh again)
//   → assemble (+ strength guard)
//
// Batch lock (spec §3 G4): a result carries `canonical` (its settled neat %
// per row) and `canonicalLog`; computeFormula given those skips everything up
// to and including settle and weighs the same rows at its own batch size.
//
// The log carries exactly one line per source (ELEMENT, /SOL, /LUNAR, /CHAOS),
// then ARCHITECTURE, prune, scaffold, damp / space, IFRA route, drop-out,
// snap and IFRA step-down lines (the batch's own weighing last). A line that names where mass went names the
// rows that hold it in the bottle (drop heirs followed to the end).
//
// No dead-ends (chess board spec §5.4): the engine adds or routes mass only to
// CARRIERS (compoundingProfile.js), never to a shout (T4/T5) row. A carrier the
// card does not hold rides along as a reserve row (parts 0, inactive) until
// IFRA excess, a ceiling's excess, the space floor or a dropped share reaches it.

import { CARRIERS, IMPACT_PROFILES, isShout } from './compoundingProfile';
import {
  scaffoldLayers, resolveArchitecture, aggregateWithImpact, composeRegime, clampToCeilings, clampLine,
  holdCeilings,
} from './chessboard';

export const TARGET_PCT = Object.freeze({ AIR: 4, WATER: 10, EARTH: 18, FIRE: 25 });
export const BANDS = Object.freeze({ top: [15, 25], heart: [30, 40], base: [40, 55] });
export const BATCHES = Object.freeze({
  small: Object.freeze({ grams: 7.0, vialMl: 10 }),
  large: Object.freeze({ grams: 10.0, vialMl: 15 }),
});
export const MIN_WEIGH_G = 0.05;
export const ETHANOL_G_PER_ML = 0.789;
export const FILL_MAX = 0.9;
export const STRENGTH_TOL_PT = 0.5;
export const SOL_MAX_SHIFT_PT = 5;
export const CHAOS_DEFAULT_REACH = 0.15;
export const CHAOS_REACH_RANGE = Object.freeze([0.05, 0.30]);
export const SALT_BYTES = 32;

export const LAYERS = Object.freeze(['top', 'heart', 'base']);

export const TYPE_NAMES = Object.freeze({
  AIR: 'Eau de Cologne',
  WATER: 'Eau de Toilette',
  EARTH: 'Eau de Parfum',
  FIRE: 'Extrait',
});

// Tolerance for float comparisons against the 0.05 g floor.
const WEIGH_EPS = 1e-12;

export class FormulaInfeasible extends Error {
  constructor(message, { layer = null, materialId = null } = {}) {
    super(message);
    this.name = 'FormulaInfeasible';
    this.layer = layer;
    this.materialId = materialId;
  }
}

export const round2 = (x) => Math.round(x * 100) / 100;
const round9 = (x) => Math.round(x * 1e9) / 1e9;
const stockLabel = (s) => `${+(s * 100).toFixed(4)}%`;

// ── validation ──────────────────────────────────────────────────────────────

const isAbsent = (x) => x === null || x === undefined;
const isFiniteNumber = (x) => typeof x === 'number' && Number.isFinite(x);

function validate(modulators, batch, salt) {
  const { element, restWeeks, solTilt, chaosReach } = modulators || {};
  if (!Object.prototype.hasOwnProperty.call(TARGET_PCT, element)) {
    throw new RangeError(`unknown element: ${String(element)}`);
  }
  if (!Number.isInteger(restWeeks) || restWeeks < 2 || restWeeks > 8) {
    throw new RangeError(`restWeeks must be an integer in 2–8, got ${String(restWeeks)}`);
  }
  if (!batch || !(batch.grams > 0) || !(batch.vialMl > 0)) {
    throw new RangeError('batch must have positive grams and vialMl');
  }
  if (batch.grams / ETHANOL_G_PER_ML > FILL_MAX * batch.vialMl) {
    throw new RangeError('batch overfills its vial');
  }
  if (!isAbsent(solTilt) && !(isFiniteNumber(solTilt) && solTilt >= -1 && solTilt <= 1)) {
    throw new RangeError(`solTilt must be a number in −1–1 or null, got ${String(solTilt)}`);
  }
  const [lo, hi] = CHAOS_REACH_RANGE;
  if (!isAbsent(chaosReach) && !(isFiniteNumber(chaosReach) && chaosReach >= lo && chaosReach <= hi)) {
    throw new RangeError(`chaosReach must be a number in ${lo}–${hi} or null, got ${String(chaosReach)}`);
  }
  const { labels } = modulators;
  if (!isAbsent(labels)) {
    if (typeof labels !== 'object') throw new RangeError('labels must be an object or null');
    for (const k of ['lunar', 'sol', 'solAbsent', 'chaos']) {
      if (!isAbsent(labels[k]) && typeof labels[k] !== 'string') {
        throw new RangeError(`labels.${k} must be a string or null, got ${String(labels[k])}`);
      }
    }
  }
  if (!salt || salt.length !== SALT_BYTES) {
    throw new RangeError(`salt must be ${SALT_BYTES} bytes`);
  }
  for (let i = 0; i < SALT_BYTES; i++) {
    if (!Number.isInteger(salt[i]) || salt[i] < 0 || salt[i] > 255) {
      throw new RangeError(`salt[${i}] is not a byte`);
    }
  }
}

// ── step 0: join the accord to the kit ──────────────────────────────────────

// A material may appear only once (ruling R20): IFRA limits are checked per
// row, so two rows of one material could each sit at the limit and together
// weigh twice it.
export function joinAccord(baseAccord, kit) {
  const byId = new Map(kit.map((m) => [m.id, m]));
  const seen = new Set();
  return baseAccord.rows.map(({ materialId, parts }) => {
    if (seen.has(materialId)) throw new RangeError(`duplicate material in accord: ${materialId}`);
    seen.add(materialId);
    const material = byId.get(materialId);
    if (!material) throw new RangeError(`material not in kit: ${materialId}`);
    if (!LAYERS.includes(material.layer)) throw new RangeError(`bad layer on ${materialId}`);
    if (!(parts > 0)) throw new RangeError(`parts must be positive on ${materialId}`);
    const stocks = [...material.stocks].sort((a, b) => b - a);
    return { materialId, parts, material, layer: material.layer, stocks };
  });
}

// ── step 1: layer shares, projected into the bands ──────────────────────────

export function rawLayerShares(rows) {
  const sums = { top: 0, heart: 0, base: 0 };
  for (const r of rows) sums[r.layer] += r.parts;
  const total = sums.top + sums.heart + sums.base;
  return { top: (sums.top / total) * 100, heart: (sums.heart / total) * 100, base: (sums.base / total) * 100 };
}

// Clamp each share into its band, then spread the residual across the layers
// that still have room, in proportion to that room; repeat until < 1e-12.
export function projectToBands(shares) {
  const s = {};
  for (const k of LAYERS) s[k] = Math.min(BANDS[k][1], Math.max(BANDS[k][0], shares[k]));
  for (let iter = 0; iter < 64; iter++) {
    const residual = 100 - (s.top + s.heart + s.base);
    if (Math.abs(residual) < 1e-12) break;
    const room = {};
    let roomSum = 0;
    for (const k of LAYERS) {
      room[k] = residual > 0 ? BANDS[k][1] - s[k] : s[k] - BANDS[k][0];
      if (room[k] < 0) room[k] = 0;
      roomSum += room[k];
    }
    if (!(roomSum > 0)) {
      throw new FormulaInfeasible(`bands cannot absorb a residual of ${residual} pt`);
    }
    for (const k of LAYERS) {
      const next = s[k] + residual * (room[k] / roomSum);
      s[k] = Math.min(BANDS[k][1], Math.max(BANDS[k][0], next));
    }
  }
  return s;
}

// ── step 1b: /SOL tilt ──────────────────────────────────────────────────────

// Moves solTilt × SOL_MAX_SHIFT_PT points from top to base (+) or base to top
// (−), clamped so both stay inside their bands. Heart is untouched. Returns
// the new shares and the shift actually applied to the top (base gets −shift).
export function applySolTilt(shares, solTilt) {
  const want = solTilt * SOL_MAX_SHIFT_PT;
  // room is floored at 0 so float dust on a band edge never flips the direction
  const room = want >= 0
    ? Math.min(shares.top - BANDS.top[0], BANDS.base[1] - shares.base)
    : Math.min(BANDS.top[1] - shares.top, shares.base - BANDS.base[0]);
  const d = Math.sign(want) * Math.min(Math.abs(want), Math.max(0, room));
  return {
    shares: { top: shares.top - d, heart: shares.heart, base: shares.base + d },
    topShift: -d,
    baseShift: d,
  };
}

const signedPt = (x) => {
  const mag = Math.abs(x).toFixed(1);
  return `${x < 0 && mag !== '0.0' ? '−' : '+'}${mag}`;
};

// ── step 1c: /CHAOS per-row drift ───────────────────────────────────────────

// Each row's parts become parts × (1 + reach·u), u = salt[i % 32] / 127.5 − 1
// (i = the row's index in baseAccord.rows), then renormalised so every layer
// keeps its total parts. A row's within-layer share therefore moves by a
// ratio inside [(1−reach)/(1+reach), (1+reach)/(1−reach)]. Reserve rows are
// skipped (they hold no parts; the card's rows sit first, so each keeps its
// salt index). Pure: returns new row objects.
export function applyChaos(rows, salt, reach) {
  const drifted = rows.map((r, i) => {
    if (r.reserve) return r.parts;
    const u = salt[i % SALT_BYTES] / 127.5 - 1;
    return r.parts * (1 + reach * u);
  });
  const before = { top: 0, heart: 0, base: 0 };
  const after = { top: 0, heart: 0, base: 0 };
  rows.forEach((r, i) => { before[r.layer] += r.parts; after[r.layer] += drifted[i]; });
  return rows.map((r, i) => ({ ...r, parts: drifted[i] * (before[r.layer] / after[r.layer]) }));
}

// ── step 2: neat grams per row ──────────────────────────────────────────────

export function neatGramsByRow(rows, layerShares, concentrateG) {
  const layerParts = { top: 0, heart: 0, base: 0 };
  for (const r of rows) layerParts[r.layer] += r.parts;
  return rows.map((r) => concentrateG * (layerShares[r.layer] / 100) * (r.parts / layerParts[r.layer]));
}

// ── step 2b: reserve carriers ───────────────────────────────────────────────

const isCarrier = (r) => CARRIERS[r.layer]?.includes(r.materialId) ?? false;

// Appends one reserve row ({ …, parts: 0, reserve: true }) per CARRIERS
// material of the kit that the rows do not hold. A reserve is inactive in
// settle until IFRA excess or a dropped share reaches it.
export function withReserves(rows, kit) {
  const held = new Set(rows.map((r) => r.materialId));
  const byId = new Map(kit.map((m) => [m.id, m]));
  const out = rows.slice();
  for (const layer of LAYERS) {
    for (const id of CARRIERS[layer]) {
      const material = byId.get(id);
      if (held.has(id) || !material || material.layer !== layer) continue;
      const stocks = [...material.stocks].sort((a, b) => b - a);
      out.push({ materialId: id, parts: 0, material, layer, stocks, reserve: true });
    }
  }
  return out;
}

// The rows of a layer that may take routed mass: its carriers (held or
// reserve). A kit with no carrier in that layer (test fixtures) falls back to
// the layer's other non-shout rows, as before the chess board.
function routePool(rows, layer) {
  const carriers = [];
  const others = [];
  rows.forEach((r, j) => {
    if (r.layer !== layer || isShout(r.materialId)) return;
    (isCarrier(r) ? carriers : others).push(j);
  });
  return carriers.length > 0 ? carriers : others;
}

// ── step 3: IFRA limits, grouped by standard (author decision B) ────────────

// IFRA counts a restricted substance from every source in the bottle: a row
// that IS the substance (its own cap) and every natural that carries it
// (ifraConstituents). So a limit is a standard, not a row: rows of one
// standard are summed. Citral (STD 021) covers 5392-40-5, geranial and neral,
// which is why the key is the standard, never the CAS.
//
// Each limit is Σ wᵢ · neatPctᵢ ≤ 1 over its member rows, with
//   wᵢ = 1 / ownCap                         for a row's own limit, and
//   wᵢ = (pctInMaterial / 100) / stdLimit   for a constituent.
// With one limit per standard this is "Σ substance % ≤ limit"; it also reads
// STD 089's "sum of % of their limits ≤ 100" correctly.

const ownStandardKey = (r) => {
  const src = r.material.sources?.ifraSource;
  return src && src.unrestricted !== true && src.url ? src.url : `own:${r.materialId}`;
};

// Limits in first-appearance order (row order; a row's own limit before its
// constituents), so a kit with only own caps behaves exactly as per-row caps.
export function ifraLimits(rows) {
  const byKey = new Map();
  const limits = [];
  const add = (key, standard, limitPct, i, w, viaConstituent) => {
    let L = byKey.get(key);
    if (!L) {
      L = { key, standard, limitPct, members: [], viaConstituent: false };
      byKey.set(key, L);
      limits.push(L);
    }
    const m = L.members.find((x) => x.i === i);
    if (m) m.w += w; else L.members.push({ i, w });
    if (viaConstituent) L.viaConstituent = true;
  };
  rows.forEach((r, i) => {
    const cap = r.material.ifraCat4MaxPct;
    if (cap != null) {
      add(ownStandardKey(r), r.material.sources?.ifraSource?.standard ?? r.material.name, cap, i, 1 / cap, false);
    }
    for (const c of r.material.ifraConstituents ?? []) {
      if (c.standardCat4MaxPct == null || !(c.pctInMaterial > 0)) continue;
      add(c.standardUrl ?? `std:${c.standard}`, c.standard ?? c.name, c.standardCat4MaxPct, i,
        c.pctInMaterial / 100 / c.standardCat4MaxPct, true);
    }
  });
  return limits;
}

// Σ wᵢ · neatPctᵢ for one limit; neatPctOf(i) gives a row's neat % of batch.
const usageOf = (L, neatPctOf_) => round9(L.members.reduce((s, m) => s + m.w * neatPctOf_(m.i), 0));

// Water-fills each broken limit (spec §5.4, replaces freeze-and-hand-outside):
//   while some limit L has usage u > 1:
//     donor = live member of L with the largest w_L (ties: lower index)
//     taker = a carrier of the donor's layer (held or reserve), not a shout,
//             with the smallest w_L (0 if not a member) below the donor's,
//             that has headroom in every other limit it belongs to
//             (ties: lower index)
//     move x = min(donor grams, (u − 1)·batchG/100 / (w_donor − w_taker),
//                  taker's headroom in its other limits) grams donor → taker
// A donor with no taker yields to the next-heaviest member. When no member
// has a taker with headroom, a carrier whose other limit is full may take
// anyway when that limit holds a heavier live member of the carrier's layer
// (so routing it next repairs it); when no member has a taker at all,
// FormulaInfeasible names the heaviest. Takers are CARRIERS only
// (global constraint), so a limit's own member — Bergamot under Citral — may
// take mass while the standard holds. A kit with no carrier in a layer (test
// fixtures) uses that layer's non-shout rows instead.
//
// opts.reserveOk(j): may reserve row j receive mass (default: yes).
// opts.onMove(L, donor, taker, grams): called for every move.
// Returns a new neat array; a reserve that received mass has neat > 0.
export function applyIfraCaps(rows, neat, active, batchG, limits = ifraLimits(rows), opts = {}) {
  const reserveOk = opts.reserveOk ?? (() => true);
  const out = neat.slice();
  const on = active.slice();
  const pct = (i) => (on[i] ? (out[i] / batchG) * 100 : 0);
  const usage = (L) => L.members.reduce((s, m) => s + m.w * pct(m.i), 0);
  const byRow = limitsByRow(limits, rows.length);
  const weightIn = (L, i) => L.members.find((m) => m.i === i)?.w ?? 0;
  const pools = new Map(LAYERS.map((k) => [k, routePool(rows, k)]));
  // a limit L2 ≠ L that row j would push up by taking from d can be repaired
  // by routing it next when it holds a heavier live member in j's layer
  const repairable = (L2, d, j) => {
    const wj = weightIn(L2, j);
    return L2.members.some((m) => m.i !== j && m.i !== d && on[m.i] && out[m.i] > 0
      && rows[m.i].layer === rows[j].layer && m.w > wj);
  };
  // grams row j can take from donor d before a limit other than L breaks;
  // with lenient, limits that can be repaired next do not count
  const headroomG = (L, d, j, lenient) => {
    let cap = Infinity;
    for (const L2 of byRow[j]) {
      if (L2 === L) continue;
      const delta = weightIn(L2, j) - weightIn(L2, d);
      if (!(delta > 0)) continue;
      if (lenient && repairable(L2, d, j)) continue;
      cap = Math.min(cap, (Math.max(0, 1 - usage(L2)) / delta) * (batchG / 100));
    }
    return cap;
  };
  const maxIter = 64 * (rows.length + 1) * (limits.length + 1);
  for (let iter = 0; ; iter++) {
    if (iter > maxIter) throw new FormulaInfeasible('IFRA routing did not settle');
    const L = limits.find((x) => usage(x) > 1 + 1e-12);
    if (!L) break;
    const u = usage(L);
    const donors = L.members.filter((m) => on[m.i] && out[m.i] > 0)
      .sort((p, q) => q.w - p.w || p.i - q.i);
    let moved = false;
    // second pass: a taker whose other limit is already full may still take,
    // and that limit is routed in turn (the citral row hands Bergamot its
    // grams while Bergamot takes a capped neighbour's excess)
    for (const strict of [true, false]) {
      for (const { i: d, w: wd } of donors) {
        let best = null;
        for (const j of pools.get(rows[d].layer)) {
          if (j === d || !(on[j] || (rows[j].reserve && reserveOk(j)))) continue;
          const wj = weightIn(L, j);
          if (!(wj < wd)) continue;
          const room = headroomG(L, d, j, !strict);
          if (!(room > 1e-12)) continue;
          if (best === null || wj < best.w) best = { j, w: wj, room };
        }
        if (best === null) continue;
        const need = ((u - 1) * batchG) / 100 / (wd - best.w);
        const x = Math.min(out[d], need, best.room);
        out[d] -= x;
        out[best.j] += x;
        on[best.j] = true;
        if (opts.onMove) opts.onMove(L, d, best.j, x);
        moved = true;
        break;
      }
      if (moved) break;
    }
    if (!moved) {
      const d = donors[0].i;
      throw new FormulaInfeasible(
        `IFRA ${L.standard}: no ${rows[d].layer} row with headroom left to take ${rows[d].materialId}'s excess`,
        { layer: rows[d].layer, materialId: rows[d].materialId },
      );
    }
  }
  return out;
}

// True when no limit containing row i is broken by the given weighed grams.
function limitsHold(limits, byRow, i, grams, stocks, batchG) {
  const pct = (j) => neatPctOf(grams[j], stocks[j] ?? 0, batchG);
  for (const L of byRow[i] ?? []) if (usageOf(L, pct) > 1) return false;
  return true;
}

const limitsByRow = (limits, n) => {
  const byRow = Array.from({ length: n }, () => []);
  for (const L of limits) for (const m of L.members) byRow[m.i].push(L);
  return byRow;
};

// Compounding ceilings in the weighed bottle (chess board §5.4): ceilPct[i] is
// row i's ceiling as % of the weighed concentrate (Σ grams × stock over active
// rows); Infinity or missing = none. A row other than a shout may sit up to
// one 0.01 g grain of its stock over it (what weighing to the grain cannot
// avoid; at AIR a neat grain is several points); a shout, weighed from dilute
// stocks, is held strictly by these checks. One exception the checks cannot
// remove: ceilingStepDown never weighs a row under the 0.05 g floor, so a
// shout already at the floor (typically a muted row at 0.3 × its ceiling) can
// sit up to one grain of its stock over its ceiling. True when every ceiled
// row in `which` holds (all ceiled rows when which is omitted).
const overCeiling = (rows, ceilPct, grams, stocks, j, conc) =>
  round9((grams[j] * stocks[j] / conc) * 100) - ceilPct[j]
  - (isShout(rows[j].materialId) ? 0 : (0.01 * stocks[j] / conc) * 100);
function ceilingsHold(rows, ceilPct, grams, stocks, active, which) {
  if (!ceilPct) return true;
  let conc = 0;
  for (let j = 0; j < grams.length; j++) if (active[j]) conc += grams[j] * stocks[j];
  const check = which ?? ceilPct.map((_, j) => j);
  for (const j of check) {
    if (!active[j] || !(ceilPct[j] < Infinity)) continue;
    if (overCeiling(rows, ceilPct, grams, stocks, j, conc) > 1e-9) return false;
  }
  return true;
}

// After rounding and the IFRA step-down the weighed concentrate can sit a
// little under the design one, so a row held at its ceiling of the design
// concentrate can read more than a grain over it in the bottle: step it down
// 0.01 g at a time (never under 0.05 g) until every ceiling holds, within a
// grain, in the weighed bottle.
// A grain-level correction, like rounding: not logged.
export function ceilingStepDown(rows, grams, stocks, active, ceilPct) {
  const out = grams.slice();
  if (!ceilPct) return out;
  for (let iter = 0; iter < 64 * rows.length; iter++) {
    let conc = 0;
    for (let j = 0; j < rows.length; j++) if (active[j]) conc += out[j] * stocks[j];
    let pick = -1;
    let most = 0;
    for (let j = 0; j < rows.length; j++) {
      if (!active[j] || !(ceilPct[j] < Infinity) || !(out[j] > MIN_WEIGH_G + WEIGH_EPS)) continue;
      const over = overCeiling(rows, ceilPct, out, stocks, j, conc);
      if (over > Math.max(most, 1e-9)) { most = over; pick = j; }
    }
    if (pick < 0) break;
    out[pick] = round2(out[pick] - 0.01);
  }
  return out;
}

// ── step 4: stock selection ─────────────────────────────────────────────────

// Strongest stock s (stocks sorted descending) with neat / s ≥ MIN_WEIGH_G,
// or null when even the weakest stock weighs under the floor.
export function selectStock(stocks, neatG) {
  for (const s of stocks) if (neatG / s >= MIN_WEIGH_G - WEIGH_EPS) return s;
  return null;
}

// Row c is a carrier under the floor and the last carrier its layer has left
// (no other carrier held or in reserve). Lifts it to the smallest weighable
// dose (0.05 g of its weakest stock) by taking the shortfall from the layer's
// other active rows, in proportion to what each holds above its own smallest
// weighable dose, so no giver falls under the floor and the layer keeps its
// grams. A row snapped to the neat floor (pinned) never gives: that would
// undo its snap. Only when every limit c belongs to still holds there. Returns
// { neat, takenG } or null.
function raiseLastCarrier(rows, neat, active, droppedSet, c, batchG, limits, pinned) {
  const r = rows[c];
  if (!isCarrier(r)) return null;
  const otherCarrier = routePool(rows, r.layer).some((j) => j !== c && isCarrier(rows[j])
    && (active[j] || (rows[j].reserve && !droppedSet.has(j))));
  if (otherCarrier) return null;
  const floorOf = (j) => MIN_WEIGH_G * rows[j].stocks[rows[j].stocks.length - 1];
  const need = floorOf(c) * (1 + 1e-9) - neat[c];
  if (!(need > 0)) return null;
  const givers = [];
  let pool = 0;
  for (let j = 0; j < rows.length; j++) {
    if (j === c || !active[j] || rows[j].layer !== r.layer || pinned.has(j)) continue;
    const surplus = neat[j] - floorOf(j) * (1 + 1e-9);
    if (surplus > 0) { givers.push([j, surplus]); pool += surplus; }
  }
  if (!(pool > need)) return null;
  const out = neat.slice();
  out[c] += need;
  for (const [j, surplus] of givers) out[j] -= need * (surplus / pool);
  const pct = (i) => (active[i] || i === c ? (out[i] / batchG) * 100 : 0);
  for (const L of limits) {
    if (L.members.some((m) => m.i === c) && usageOf(L, pct) > 1) return null;
  }
  return { neat: out, takenG: need };
}

// The rows that would take row i's share if it dropped now.
// A transparent-space (tier 1) row hands its share to the layer's tier-1
// carriers when it has any, so a drop never thins the transparent space.
const heirsFor = (rows, active, droppedSet, i) => {
  const heirs = routePool(rows, rows[i].layer)
    .filter((j) => j !== i && (active[j] || (rows[j].reserve && !droppedSet.has(j))));
  if (IMPACT_PROFILES[rows[i].materialId]?.tier !== 1) return heirs;
  const space = heirs.filter((j) => IMPACT_PROFILES[rows[j].materialId]?.tier === 1);
  return space.length ? space : heirs;
};

// How a dropped share splits over its heirs: by parts, equally when none
// holds parts. [[index, fraction]] for the heirs that take anything.
function heirShares(rows, heirs) {
  const partsSum = heirs.reduce((sum, j) => sum + rows[j].parts, 0);
  return heirs.map((j) => [j, partsSum > 0 ? rows[j].parts / partsSum : 1 / heirs.length])
    .filter(([, f]) => f > 0);
}

// Drops row `worst` (it fits no stock and no lift saves it) and hands its neat
// grams to its layer's carriers (held or reserve, never a shout row; split by
// parts, equally when none holds parts). Mutates neat / active / droppedSet /
// activations; returns the dropped record ({ materialId, reason, index, heirs:
// the receiving row indices }).
function dropRow(rows, neat, active, droppedSet, worst, activations) {
  const r = rows[worst];
  const weakest = r.stocks[r.stocks.length - 1];
  active[worst] = false;
  droppedSet.add(worst);
  const heirs = heirsFor(rows, active, droppedSet, worst);
  if (heirs.length === 0) {
    // the layer may still hold card rows: then it was its last carrier that
    // could not be weighed, and nothing may take a share but a carrier
    const others = rows.some((x, j) => j !== worst && active[j] && x.layer === r.layer);
    throw new FormulaInfeasible(
      others
        ? `the ${r.layer}'s last carrier (${r.materialId}) dropped out with no carrier left to take its share`
        : `every ${r.layer} row dropped out (last: ${r.materialId})`,
      { layer: r.layer, materialId: r.materialId },
    );
  }
  const split = heirShares(rows, heirs);
  const takers = split.map(([j]) => j);
  for (const [j, share] of split) {
    neat[j] += neat[worst] * share;
    if (!active[j]) {
      active[j] = true;
      if (!activations.has(j)) activations.set(j, `${r.material.name}'s share`);
    }
  }
  neat[worst] = 0;
  return {
    materialId: r.materialId,
    reason: `under ${MIN_WEIGH_G.toFixed(2)} g even from its weakest stock (${stockLabel(weakest)})`,
    index: worst,
    heirs: takers,
  };
}

// Settles IFRA caps and stock selection together (ruling R1): cap, select,
// and if a row fits no stock, drop the worst such row, hand its neat grams to
// its layer's carriers (dropRow), and go again until stable. A layer whose
// last card row drops keeps its carriers, so it can only empty out when its
// carriers fail the floor too. Reserves start inactive unless start[i] > 0;
// a row in `excluded` (damped out by clampToCeilings) never takes part.
// The layer's last carrier is never dropped while the layer's other rows can
// lift it to its smallest weighable dose (raiseLastCarrier): a dropped trace
// handed to a lone carrier would otherwise empty the layer.
// Returns { active, neat, stocks, dropped, routes, activations, raises }:
//   dropped     [{ materialId, reason, index, heirs: row indices }]
//   routes      [{ limit, taker }] once per (limit, taker) pair, in order
//   activations Map index → what the reserve took first
//   raises      [{ index, takenG }] each lift of a last carrier
export function settle(rows, neat0, batchG, limits = ifraLimits(rows), pinned = new Set(), excluded = new Set()) {
  const active = rows.map((r, i) => !excluded.has(i) && (!r.reserve || neat0[i] > 0));
  let neat = neat0.map((x, i) => (excluded.has(i) ? 0 : x));
  const dropped = [];
  const droppedSet = new Set(excluded);
  const routes = [];
  const routeKeys = new Set();
  const activations = new Map();
  const name = (i) => rows[i].material.name;
  const onMove = (L, d, j) => {
    const key = `${L.key}|${j}`;
    if (!routeKeys.has(key)) { routeKeys.add(key); routes.push({ limit: L, taker: j }); }
    if (rows[j].reserve && !active[j] && !activations.has(j)) activations.set(j, `${name(d)}'s IFRA excess`);
  };
  const reserveOk = (j) => !droppedSet.has(j);
  const raises = [];
  for (let iter = 0; iter <= 2 * rows.length + 1; iter++) {
    neat = applyIfraCaps(rows, neat, active, batchG, limits, { reserveOk, onMove });
    for (let j = 0; j < rows.length; j++) if (!active[j] && rows[j].reserve && neat[j] > 0) active[j] = true;
    // rows that fit no stock: the card's rows before the carriers (a carrier
    // is where a dropped share goes, so it drops last and may yet be weighed),
    // then worst (smallest dose ÷ weakest stock) first
    const failing = [];
    for (let i = 0; i < rows.length; i++) {
      if (!active[i] || selectStock(rows[i].stocks, neat[i]) !== null) continue;
      failing.push([i, neat[i] / rows[i].stocks[rows[i].stocks.length - 1], isCarrier(rows[i]) ? 1 : 0]);
    }
    failing.sort((p, q) => p[2] - q[2] || p[1] - q[1] || p[0] - q[0]);
    const worst = failing.length ? failing[0][0] : -1;
    if (worst < 0) {
      const stocks = rows.map((r, i) => (active[i] ? selectStock(r.stocks, neat[i]) : null));
      return { active, neat, stocks, dropped, routes, activations, raises };
    }
    const raise = raiseLastCarrier(rows, neat, active, droppedSet, worst, batchG, limits, pinned);
    if (raise) {
      neat = raise.neat;
      raises.push({ index: worst, takenG: raise.takenG });
      continue;
    }
    // Only carriers are left failing (they sort last). Of the failing rows
    // of this layer, drop first the one whose share lets an heir be weighed
    // (two failing carriers: the one that can take the other's share stays);
    // a last carrier with no heir at all is never dropped while another
    // failing row of its layer can hand it its share.
    let victim = worst;
    if (isCarrier(rows[worst])) {
      const layerFailing = failing.filter(([i]) => rows[i].layer === rows[worst].layer).map(([i]) => i);
      const lands = (c) => heirShares(rows, heirsFor(rows, active, droppedSet, c))
        .some(([j, f]) => selectStock(rows[j].stocks, neat[j] + neat[c] * f) !== null);
      const stranded = (c) => heirsFor(rows, active, droppedSet, c).length === 0;
      victim = layerFailing.find(lands) ?? layerFailing.find((c) => !stranded(c)) ?? worst;
    }
    dropped.push(dropRow(rows, neat, active, droppedSet, victim, activations));
  }
  throw new FormulaInfeasible('formula did not settle');
}

// ── step 5: round weighed grams (largest remainder, rulings R2 + R17) ───────

// Every active row is weighed at floor(exact, 0.01 g) or one grain above it.
// The largest-remainder pass runs per layer (R17): each layer's target is the
// Σ of its settled neat grams (settle only moves grams within a layer, so this
// is the design split × concentrate). Within a layer, rows take their extra
// grain in order of largest remainder, but only while that brings the layer's
// Σ neat closer to its target and keeps the row under its IFRA limit. Plain
// per-row rounding can drift many grains the same way; this keeps each
// layer's Σ neat within about half a grain × stock of its target, so the
// bottle's split follows the design split and not just its total.
//
// Every row's floor is set before any grain goes up, so a grain-up is checked
// against the IFRA limits (decision B: summed by standard, across layers)
// with every other row already in the bottle.
export function roundWeighed(rows, neat, stocks, active, batchG, limits = ifraLimits(rows), ceilPct = null) {
  const byRow = limitsByRow(limits, rows.length);
  const grams = neat.map(() => 0);
  const exact = neat.map(() => 0);
  for (let i = 0; i < rows.length; i++) {
    if (!active[i]) continue;
    exact[i] = neat[i] / stocks[i];
    grams[i] = round2(Math.max(MIN_WEIGH_G, Math.floor(exact[i] * 100 + 1e-9) / 100));
  }
  for (const layer of LAYERS) {
    const order = [];
    let deficit = 0;
    for (let i = 0; i < rows.length; i++) {
      if (!active[i] || rows[i].layer !== layer) continue;
      deficit += neat[i] - grams[i] * stocks[i];
      order.push({ i, rem: exact[i] - grams[i] });
    }
    order.sort((a, b) => b.rem - a.rem || a.i - b.i);
    for (const { i } of order) {
      const step = 0.01 * stocks[i];
      if (!(Math.abs(deficit - step) < Math.abs(deficit))) continue;
      const prev = grams[i];
      grams[i] = round2(prev + 0.01);
      if (!limitsHold(limits, byRow, i, grams, stocks, batchG) || !ceilingsHold(rows, ceilPct, grams, stocks, active, [i])) {
        grams[i] = prev;
        continue;
      }
      deficit -= step;
    }
  }
  return grams;
}

// Shares (of 100) of the weighed neat grams per layer: the split the bottle
// actually holds, after rounding, IFRA step-down and band repair.
export function weighedSplitOf(rows) {
  const sums = { top: 0, heart: 0, base: 0 };
  for (const r of rows) sums[r.layer] += r.grams * r.stock;
  const total = sums.top + sums.heart + sums.base;
  return {
    top: (sums.top / total) * 100,
    heart: (sums.heart / total) * 100,
    base: (sums.base / total) * 100,
  };
}

// Σ over layers of how far each weighed share sits outside its band (pt).
export function bandMiss(split) {
  let miss = 0;
  for (const k of LAYERS) miss += Math.max(0, BANDS[k][0] - split[k], split[k] - BANDS[k][1]);
  return miss;
}

// ── step 7: band repair (ruling R17) ────────────────────────────────────────

// Per-layer rounding keeps each layer near its target, but a layer designed on
// a band edge (or the grains of the other layers) can still tip the weighed
// split just outside BANDS. While it is outside, try every single-grain move
// (one row ±0.01 g; never under 0.05 g, never over its IFRA limit, never past
// the batch weight, strength kept within ±0.5 pt) and take the one that cuts
// the total band miss most; stop when no move cuts it.
//
// Tolerance rule: what is left outside a band is what no single 0.01 g grain
// can fix. Each layer was rounded to within half a grain of its target, so a
// share can miss its band by at most one grain of the coarsest weighed stock,
// as a share of the weighed concentrate:
//   0.01 g × max stock ÷ Σ(grams × stock) × 100   (pt)
export function bandRepair(rows, grams, stocks, active, batchG, targetPct, limits = ifraLimits(rows), ceilPct = null) {
  const byRow = limitsByRow(limits, rows.length);
  const out = grams.slice();
  const live = [];
  for (let i = 0; i < rows.length; i++) if (active[i]) live.push(i);
  const view = () => live.map((i) => ({ layer: rows[i].layer, grams: out[i], stock: stocks[i] }));
  const strengthOk = () => {
    const neat = live.reduce((s, i) => s + out[i] * stocks[i], 0);
    return Math.abs(round9((neat / batchG) * 100) - targetPct) <= STRENGTH_TOL_PT;
  };
  let miss = bandMiss(weighedSplitOf(view()));
  for (let iter = 0; iter < 4 * live.length && miss > 1e-12; iter++) {
    let best = null;
    for (const i of live) {
      for (const d of [-0.01, 0.01]) {
        const next = round2(out[i] + d);
        if (next < MIN_WEIGH_G - WEIGH_EPS) continue;
        const prev = out[i];
        out[i] = next;
        if (d > 0 && !limitsHold(limits, byRow, i, out, stocks, batchG)) { out[i] = prev; continue; }
        // a grain up can break the row's ceiling, a grain down every other row's
        if (!ceilingsHold(rows, ceilPct, out, stocks, active, d > 0 ? [i] : undefined)) { out[i] = prev; continue; }
        const weighed = live.reduce((s, j) => s + out[j], 0);
        const m = bandMiss(weighedSplitOf(view()));
        const ok = weighed <= batchG + WEIGH_EPS && strengthOk();
        out[i] = prev;
        if (ok && m < miss - 1e-12 && (best === null || m < best.m - 1e-12)) best = { i, next, m };
      }
    }
    if (best === null) break;
    out[best.i] = best.next;
    miss = best.m;
  }
  return out;
}

// ── step 8: snap to the neat floor (author ruling, 2026-11-27) ──────────────

// A dose under 0.05 g neat must be weighed from a dilute stock. From a 1%
// stock that is up to 5 g of solution, which can overfill the batch (the
// solids with no cited 10% solubility: coumarin, ambrox, cashmeran). Only
// when the weighed formula overfills does the heaviest such row that also
// has a neat stock (crystals, for a solid) snap up to 0.05 g neat, provided
// every IFRA limit it belongs to still holds there. The grams it gains come
// from the other rows of its layer that have not snapped themselves, in
// proportion to their neat grams, so the layer share and the strength are
// unchanged. A snapped row is pinned: it never gives grams back. Returns { neat, record } for a
// fresh settle, or null when no row can snap.
export function snapToNeatFloor(rows, w, batchG, limits = ifraLimits(rows), pinned = new Set(), ceilPct = null) {
  const byRow = limitsByRow(limits, rows.length);
  const candidates = [];
  for (let i = 0; i < rows.length; i++) {
    if (!w.active[i] || !(w.stocks[i] < 1) || rows[i].stocks[0] !== 1) continue;
    if (!(w.neat[i] < MIN_WEIGH_G - WEIGH_EPS)) continue;
    // a snap that would put a row over its compounding ceiling never happens
    if (ceilPct && ceilPct[i] < Infinity) {
      const conc = w.neat.reduce((sum, x, j) => sum + (w.active[j] ? x : 0), 0);
      if ((MIN_WEIGH_G / conc) * 100 > ceilPct[i]) continue;
    }
    candidates.push(i);
  }
  candidates.sort((a, b) => w.grams[b] - w.grams[a] || a - b);
  for (const c of candidates) {
    const delta = MIN_WEIGH_G - w.neat[c];
    const givers = [];
    let pool = 0;
    for (let j = 0; j < rows.length; j++) {
      // a snapped row never gives back: that would undo its snap (ping-pong)
      if (j !== c && w.active[j] && rows[j].layer === rows[c].layer && !pinned.has(j) && w.neat[j] > 0) {
        givers.push(j);
        pool += w.neat[j];
      }
    }
    if (!(pool > delta)) continue;
    const neat = w.neat.map((x, i) => (w.active[i] ? x : 0));
    neat[c] = MIN_WEIGH_G;
    for (const j of givers) neat[j] -= delta * (w.neat[j] / pool);
    const pct = (i) => (neat[i] / batchG) * 100;
    if (byRow[c].some((L) => usageOf(L, pct) > 1)) continue;
    const r = rows[c];
    const form = r.material.physicalState === 'solid' ? 'crystals' : 'neat';
    const fromGrams = round2(w.grams[c]);
    return {
      neat,
      record: {
        index: c,
        materialId: r.materialId,
        fromStock: w.stocks[c],
        fromGrams,
        takenG: round9(delta),
        line: `SNAP ${r.material.name} → ${MIN_WEIGH_G.toFixed(2)} g ${form} · from its ${stockLabel(w.stocks[c])} stock it weighed ${fromGrams.toFixed(2)} g and overfilled the ${batchG.toFixed(2)} g batch; the rest of the ${r.layer} gives up ${delta.toFixed(3)} g`,
      },
    };
  }
  return null;
}

// Final guard: the ±0.5 pt strength invariant is never returned violated.
export function assertStrength(actualPct, targetPct) {
  if (!(Math.abs(actualPct - targetPct) <= STRENGTH_TOL_PT)) {
    throw new FormulaInfeasible(
      `strength ${actualPct}% is outside ${targetPct} ± ${STRENGTH_TOL_PT} pt`,
    );
  }
}

const neatPctOf = (grams, stock, batchG) => round9(((grams * stock) / batchG) * 100);

// ── step 6: IFRA step-down after rounding ───────────────────────────────────

// Limits in order; while one is broken, the member carrying most of it (that
// can still lose a grain) steps down 0.01 g. For a row's own cap that is the
// row itself, as before; a standard summed across rows names its total.
export function ifraStepDown(rows, grams, stocks, active, batchG, limits = ifraLimits(rows)) {
  const out = grams.slice();
  const lines = [];
  const pct = (i) => (active[i] ? neatPctOf(out[i], stocks[i], batchG) : 0);
  for (const L of limits) {
    while (usageOf(L, pct) > 1) {
      let pick = -1;
      let most = -Infinity;
      for (const m of L.members) {
        if (!active[m.i] || !(out[m.i] > MIN_WEIGH_G + WEIGH_EPS)) continue;
        const share = m.w * pct(m.i);
        if (share > most) { most = share; pick = m.i; }
      }
      if (pick < 0) {
        const r = rows[L.members.find((m) => active[m.i])?.i ?? L.members[0].i];
        throw new FormulaInfeasible(
          L.viaConstituent
            ? `IFRA: ${L.standard} total cannot be weighed under its limit`
            : `IFRA: ${r.materialId} cannot be weighed under its limit`,
          { layer: r.layer, materialId: r.materialId },
        );
      }
      out[pick] = round2(out[pick] - 0.01);
      const why = L.viaConstituent ? ` (${L.standard} total)` : '';
      lines.push(`IFRA ${rows[pick].material.name} stepped down 0.01 g → ${out[pick].toFixed(2)} g${why}`);
    }
  }
  return { grams: out, lines };
}

// ── assemble ────────────────────────────────────────────────────────────────

// canonical / canonicalLog / canonicalBatchG (batch lock, spec §3 G4):
// another batch's result.canonical, the log lines this batch inherits (that
// batch's canonicalLog and SNAP lines) and that batch's grams; this batch is
// then that batch, scaled (computeCanonical).
export function computeFormula({
  baseAccord, salt, modulators, batch, kit, canonical: lockRows = null, canonicalLog: lockLog = null, canonicalBatchG = null,
}) {
  validate(modulators, batch, salt);
  const { element, restWeeks, solTilt, chaosReach } = modulators;
  if (!isAbsent(lockRows)) {
    if (!Array.isArray(lockRows) || lockRows.length === 0 || !Array.isArray(lockLog) || !(canonicalBatchG > 0)) {
      throw new RangeError('canonical must be a non-empty array, with its canonicalLog and canonicalBatchG');
    }
    return computeCanonical({ canonical: lockRows, canonicalLog: lockLog, canonicalBatchG, batch, kit, element, targetPct: TARGET_PCT[element], restWeeks });
  }
  // P3 ruling 4: a label names the reading inside its source's line; the
  // numbers after the arrow stay the engine's own.
  const labels = modulators.labels || {};
  const named = (src, clause) => (clause ? `${src} ${clause} →` : `${src} →`);
  const targetPct = TARGET_PCT[element];
  const batchG = batch.grams;

  const joined = joinAccord(baseAccord, kit);
  // chess board (spec §5.4): the regime from the sealed geometry, loud
  // materials damped, the shouts pruned (Grandmaster: a template's structure),
  // then every layer scaffolded so it can hold its share
  const arch = resolveArchitecture(baseAccord.geometry);
  const comp = composeRegime(aggregateWithImpact(joined), joined, { ...arch, geometry: baseAccord.geometry }, kit);
  const scaffold = scaffoldLayers(comp.rows, kit);
  for (const k of LAYERS) {
    if (!scaffold.rows.some((r) => r.layer === k)) {
      throw new FormulaInfeasible(`accord has no ${k} row`, { layer: k });
    }
  }
  const composed = withReserves(scaffold.rows, kit);
  // Middlegame / Avant-Garde: the split comes from the card's raw (pre-impact)
  // layer shares, scaffolded the same way, as before the chess board; the
  // Grandmaster borrows its template's split
  let designSplit = projectToBands(comp.split ?? rawLayerShares(scaffoldLayers(joined, kit).rows));
  let solLine = labels.solAbsent || '/SOL unwitnessed — the sun left the top notes alone';
  if (!isAbsent(solTilt)) {
    const tilt = applySolTilt(designSplit, solTilt);
    designSplit = tilt.shares;
    solLine = `${named('/SOL', labels.sol)} top ${signedPt(tilt.topShift)} pt / base ${signedPt(tilt.baseShift)} pt`;
  }
  const reach = isAbsent(chaosReach) ? CHAOS_DEFAULT_REACH : chaosReach;
  const chaosLine = isAbsent(chaosReach)
    ? '/CHAOS periphery unwitnessed — default reach'
    : (labels.chaos
      ? `/CHAOS ${labels.chaos} → salt ±${(reach * 100).toFixed(0)}% per-row drift`
      : `/CHAOS salt → ±${(reach * 100).toFixed(0)}% per-row drift`);
  const rows = applyChaos(composed, salt, reach);
  const concentrateG = (batchG * targetPct) / 100;
  const limits = ifraLimits(rows);
  // after /CHAOS, so drift cannot push a shout over its ceiling
  const clamp = clampToCeilings(rows, neatGramsByRow(rows, designSplit, concentrateG), concentrateG,
    arch.regime, comp.hero, batchG, limits, { element });
  const neat0 = clamp.neat;
  const dampedOut = new Set(clamp.entries.filter((e) => e.kind === 'DAMP_OUT').map((e) => e.index));

  // ceilings for the weighing steps; a row left over its ceiling for want of
  // carrier room (its DAMP line says so) is exempt from them
  const ceilPct = clamp.ceilPct.slice();
  let exempt = clamp.exempt.slice();
  const clampEntries = clamp.entries.slice();
  const weigh = (start, pinned) => {
    let s = settle(rows, start, batchG, limits, pinned, dampedOut);
    remember(s);
    // a dropped share or IFRA excess lands on carriers by parts: hold the
    // ceilings again and re-settle (a few rounds at most)
    for (let round = 0; round < 4; round++) {
      const h = holdCeilings(rows, s.neat, s.active, concentrateG, arch.regime, comp.hero, exempt);
      if (h.entries.length === 0) break;
      clampEntries.push(...h.entries);
      exempt = h.exempt;
      exempt.forEach((x, i) => { if (x) ceilPct[i] = Infinity; });
      for (const [j, what] of h.activations) if (!activationOf.has(j)) activationOf.set(j, what);
      s = settle(rows, h.neat, batchG, limits, pinned, dampedOut);
      remember(s);
    }
    // what is still over its ceiling after the last round stays, and says so
    const tally = holdCeilings(rows, s.neat, s.active, concentrateG, arch.regime, comp.hero, exempt, { tally: true });
    clampEntries.push(...tally.entries);
    exempt = tally.exempt;
    exempt.forEach((x, i) => { if (x) ceilPct[i] = Infinity; });
    return { ...s, ...weighSettled(rows, s, batchG, targetPct, limits, ceilPct) };
  };
  // routes, reserve activations and drop heirs are kept from the first settle
  // that made them: a re-settle after a snap starts from grams already routed
  const routesSeen = new Map();
  const activationOf = new Map(clamp.activations);
  const heirsOf = new Map();
  const raisedOf = new Map();
  const remember = (s) => {
    // a re-settle starts from grams already lifted: what it lifts again adds up
    for (const x of s.raises) raisedOf.set(x.index, (raisedOf.get(x.index) ?? 0) + x.takenG);
    for (const { limit, taker } of s.routes) {
      const key = `${limit.key}|${taker}`;
      if (!routesSeen.has(key)) routesSeen.set(key, { standard: limit.standard, taker });
    }
    for (const [j, what] of s.activations) if (!activationOf.has(j)) activationOf.set(j, what);
    for (const d of s.dropped) if (!heirsOf.has(d.index)) heirsOf.set(d.index, d.heirs);
  };
  const { w, snapped } = snapWhileOverfilled(rows, weigh(neat0), batchG, limits, ceilPct, weigh);
  const { active, dropped, stepLines } = w;
  const bottle = assembleBottle(rows, w, batchG, targetPct, limits);

  // Log honesty (Task 3 review m2): a row named as taking mass may itself have
  // dropped later and passed it on; every line names where the mass ended up,
  // following drop heirs to rows still in the bottle.
  const finalHolders = (indices) => {
    const out = [];
    const seen = new Set();
    const walk = (j) => {
      if (seen.has(j)) return;
      seen.add(j);
      if (active[j]) { out.push(j); return; }
      for (const h of heirsOf.get(j) ?? []) walk(h);
    };
    for (const j of indices) walk(j);
    return out.sort((x, y) => x - y);
  };
  const namesOf = (indices) => finalHolders(indices).map((j) => rows[j].material.name);
  const routeLines = new Set();
  for (const { standard, taker } of routesSeen.values()) {
    const to = namesOf([taker]);
    if (to.length) routeLines.add(`ROUTE IFRA ${standard} held → excess to ${to.join(' and ')}`);
  }
  // one line per clamped row: a later hold of the same row joins its takers
  // (and its final residual) to the first record
  const merged = [];
  const dampOf = new Map();
  for (const e of clampEntries) {
    const prev = e.kind === 'DAMP' ? dampOf.get(e.index) : undefined;
    if (!prev) {
      const copy = { ...e, takers: [...(e.takers ?? [])] };
      merged.push(copy);
      if (e.kind === 'DAMP') dampOf.set(e.index, copy);
      continue;
    }
    for (const j of e.takers) if (!prev.takers.includes(j)) prev.takers.push(j);
    if (e.stays != null) prev.stays = e.stays;
  }
  const clampLines = merged.map((e) => clampLine(e, rows, namesOf));
  const dropLines = dropped.map((d) => {
    const r = rows[d.index];
    const heirs = namesOf(heirsOf.get(d.index) ?? d.heirs);
    // a row whose ceiling is under its smallest weighable dose (a non-shout,
    // never damped out, §5.4) drops because of that ceiling: its line says so
    const c = clamp.ceilPct[d.index];
    const smallestPct = (MIN_WEIGH_G * r.stocks[r.stocks.length - 1] / concentrateG) * 100;
    const why = c < Infinity && smallestPct > c
      ? ` — its ${c.toFixed(2)}% ceiling is under its smallest weighable dose at ${element}`
      : '';
    return `DROP ${r.material.name} · ${d.reason}${why} → its share goes to ${heirs.join(' and ')}`;
  });
  const reserveLines = [...activationOf]
    .filter(([j]) => active[j])
    .map(([j, what]) => `SCAFFOLD ${rows[j].material.name} takes ${what} in the ${rows[j].layer}`);
  const raiseLines = [...raisedOf]
    .filter(([j]) => active[j])
    .map(([j, takenG]) => `SCAFFOLD ${rows[j].material.name} raised to its smallest weighable dose — the rest of the ${rows[j].layer} gives up ${takenG < 0.0001 ? '< 0.0001' : takenG.toFixed(4)} g`);

  // Batch lock (G4): everything up to this batch's own weighing (snap, IFRA
  // step-down) is the accord's composition, shared by both batches. Drop
  // lines are settle's, so they sit before the weighing lines.
  const canonicalLog = [
    `ELEMENT ${element} → ${TYPE_NAMES[element]} · ${targetPct.toFixed(1)}% concentrate`,
    solLine,
    `${named('/LUNAR', labels.lunar)} ${restWeeks} weeks in the dark`,
    chaosLine,
    ...comp.lines,
    ...scaffold.lines,
    ...clampLines,
    ...routeLines,
    ...reserveLines,
    ...raiseLines,
    ...dropLines,
  ];
  // the settled (pre-rounding) neat % of batch per row in the bottle, with the
  // ceiling the weighing steps held it to (null: none, or exempt)
  const canonical = [];
  for (let i = 0; i < rows.length; i++) {
    if (!active[i]) continue;
    canonical.push({
      materialId: rows[i].materialId,
      layer: rows[i].layer,
      neatPct: (w.neat[i] / batchG) * 100,
      ceilPct: ceilPct[i] < Infinity ? ceilPct[i] : null,
    });
  }

  return {
    element,
    targetPct,
    actualPct: bottle.actualPct,
    batch: { grams: batch.grams, vialMl: batch.vialMl },
    fillMl: batchG / ETHANOL_G_PER_ML,
    rows: bottle.rows,
    alcoholGrams: bottle.alcoholGrams,
    designSplit: { top: designSplit.top, heart: designSplit.heart, base: designSplit.base },
    weighedSplit: weighedSplitOf(bottle.rows),
    restWeeks,
    ifra: bottle.ifra,
    dropped: dropped.map(({ materialId, reason }) => ({ materialId, reason })),
    snapped: snapped.map(({ materialId, fromStock, fromGrams, takenG }) => ({ materialId, fromStock, fromGrams, takenG })),
    architecture: {
      regime: arch.regime, template: comp.template?.id ?? null, hero: comp.hero, cosTheta: arch.cosTheta,
    },
    canonical,
    canonicalLog,
    log: [...canonicalLog, ...snapped.map((s) => s.line), ...stepLines],
  };
}

// ── shared weighing tail ────────────────────────────────────────────────────

// Settled neat → weighed grams: roundWeighed → ifraStepDown → ceilingStepDown
// → bandRepair. s: { neat, stocks, active }.
function weighSettled(rows, s, batchG, targetPct, limits, ceilPct) {
  const rounded = roundWeighed(rows, s.neat, s.stocks, s.active, batchG, limits, ceilPct);
  const step = ifraStepDown(rows, rounded, s.stocks, s.active, batchG, limits);
  const held = ceilingStepDown(rows, step.grams, s.stocks, s.active, ceilPct);
  const grams = bandRepair(rows, held, s.stocks, s.active, batchG, targetPct, limits, ceilPct);
  return { stepLines: step.lines, grams };
}

// Only while the weighed batch overfills: snap a row to the neat floor and
// weigh again (reweigh(neat, pinned) → a fresh weighing). Returns { w, snapped }.
function snapWhileOverfilled(rows, w0, batchG, limits, ceilPct, reweigh) {
  let w = w0;
  const snapped = [];
  for (let iter = 0; iter < rows.length; iter++) {
    const weighed = w.grams.reduce((sum, g, i) => sum + (w.active[i] ? g : 0), 0);
    if (round2(batchG - weighed) >= 0) break;
    const snap = snapToNeatFloor(rows, w, batchG, limits, new Set(snapped.map((x) => x.index)), ceilPct);
    if (!snap) break; // nothing can snap: assembleBottle throws the overfill
    snapped.push(snap.record);
    w = reweigh(snap.neat, new Set(snapped.map((x) => x.index)));
  }
  return { w, snapped };
}

// ── batch lock: the canonical (scaled neat %) mode (spec §3 G4) ─────────────

// The large batch is the small batch, scaled: the rows are the small batch's
// canonical rows, neat = neatPct / 100 × batchG, stock = selectStock, then
// the shared weighing tail and the snap. Architecture, composition, the
// ceiling clamp and settle are skipped: a row scaled up weighs more than its
// small-batch twin, so it always finds a stock. architecture, dropped and the
// small batch's snaps are the small batch's (the caller copies them). The log
// is the inherited lines, then a BATCH line saying they describe the other
// batch's weighing, then this batch's own SNAP / IFRA lines.
function computeCanonical({ canonical, canonicalLog, canonicalBatchG, batch, kit, element, targetPct, restWeeks }) {
  const batchG = batch.grams;
  const byId = new Map(kit.map((m) => [m.id, m]));
  const rows = canonical.map(({ materialId, layer, neatPct }) => {
    const material = byId.get(materialId);
    if (!material) throw new RangeError(`material not in kit: ${materialId}`);
    if (material.layer !== layer) throw new RangeError(`bad layer on ${materialId}`);
    if (!(neatPct > 0)) throw new RangeError(`canonical neatPct must be positive on ${materialId}`);
    const stocks = [...material.stocks].sort((a, b) => b - a);
    return { materialId, parts: neatPct, material, layer, stocks };
  });
  const limits = ifraLimits(rows);
  const ceilPct = canonical.map((c) => (isFiniteNumber(c.ceilPct) ? c.ceilPct : Infinity));
  const weigh = (neat) => {
    const active = rows.map(() => true);
    const stocks = rows.map((r, i) => {
      const s = selectStock(r.stocks, neat[i]);
      if (s === null) {
        // never expected (a scaled-up row weighs more): a broken lock is named, never hidden
        throw new FormulaInfeasible(`batch lock: ${r.materialId} cannot be weighed in the ${batchG.toFixed(2)} g batch`,
          { layer: r.layer, materialId: r.materialId });
      }
      return s;
    });
    const s = { active, neat, stocks };
    return { ...s, ...weighSettled(rows, s, batchG, targetPct, limits, ceilPct) };
  };
  const neat0 = canonical.map((c) => (c.neatPct / 100) * batchG);
  const { w, snapped } = snapWhileOverfilled(rows, weigh(neat0), batchG, limits, ceilPct, weigh);
  const bottle = assembleBottle(rows, w, batchG, targetPct, limits);
  const sums = { top: 0, heart: 0, base: 0 };
  for (const c of canonical) sums[c.layer] += c.neatPct;
  const total = sums.top + sums.heart + sums.base;
  return {
    element,
    targetPct,
    actualPct: bottle.actualPct,
    batch: { grams: batch.grams, vialMl: batch.vialMl },
    fillMl: batchG / ETHANOL_G_PER_ML,
    rows: bottle.rows,
    alcoholGrams: bottle.alcoholGrams,
    designSplit: { top: (sums.top / total) * 100, heart: (sums.heart / total) * 100, base: (sums.base / total) * 100 },
    weighedSplit: weighedSplitOf(bottle.rows),
    restWeeks,
    ifra: bottle.ifra,
    dropped: [],
    snapped: snapped.map(({ materialId, fromStock, fromGrams, takenG }) => ({ materialId, fromStock, fromGrams, takenG })),
    architecture: null,
    canonical: canonical.map((c) => ({ ...c })),
    canonicalLog: canonicalLog.slice(),
    // the inherited lines describe the other batch's weighing: one line says so
    log: [
      ...canonicalLog,
      `BATCH ${batchG.toFixed(2)} g · the ${canonicalBatchG.toFixed(2)} g bottle, scaled — the lines above describe the ${canonicalBatchG.toFixed(2)} g weighing`,
      ...snapped.map((s) => s.line),
      ...w.stepLines,
    ],
  };
}

// ── assemble ────────────────────────────────────────────────────────────────

// The weighed bottle: its rows, IFRA entries, strength (guarded) and ethanol
// (an overfill throws). w: { active, stocks, grams }.
function assembleBottle(rows, w, batchG, targetPct, limits) {
  const { active, stocks, grams } = w;
  const outRows = [];
  const ifra = [];
  let neatSum = 0;
  let weighedSum = 0;
  for (let i = 0; i < rows.length; i++) {
    if (!active[i]) continue;
    const r = rows[i];
    const neatPct = neatPctOf(grams[i], stocks[i], batchG);
    neatSum += grams[i] * stocks[i];
    weighedSum += grams[i];
    outRows.push({
      materialId: r.materialId,
      name: r.material.name,
      cas: r.material.cas,
      layer: r.layer,
      stock: stocks[i],
      grams: grams[i],
      neatPct,
    });
    const limitPct = r.material.ifraCat4MaxPct;
    if (limitPct != null) {
      ifra.push({ materialId: r.materialId, neatPct, limitPct, ok: neatPct <= limitPct });
    }
  }

  // One entry per standard that a constituent contributes to (decision B):
  // its summed neat % against the standard's limit.
  const pctOf = (i) => (active[i] ? neatPctOf(grams[i], stocks[i], batchG) : 0);
  for (const L of limits) {
    if (!L.viaConstituent) continue;
    const materialIds = L.members.filter((m) => active[m.i]).map((m) => rows[m.i].materialId);
    if (materialIds.length === 0) continue;
    const usage = usageOf(L, pctOf);
    ifra.push({ standard: L.standard, materialIds, neatPct: round9(usage * L.limitPct), limitPct: L.limitPct, ok: usage <= 1 });
  }

  const actualPct = round9((neatSum / batchG) * 100);
  assertStrength(actualPct, targetPct);

  const alcoholGrams = round2(batchG - weighedSum);
  if (alcoholGrams < 0) {
    // name the heaviest dilute row (the one a stronger stock would shrink most);
    // the heaviest row overall when every stock is neat
    const pool = outRows.some((r) => r.stock < 1) ? outRows.filter((r) => r.stock < 1) : outRows;
    const heaviest = pool.reduce((a, b) => (b.grams > a.grams ? b : a));
    throw new FormulaInfeasible(
      `weighed stocks exceed the batch weight (heaviest dilute row: ${heaviest.materialId})`,
      { layer: heaviest.layer, materialId: heaviest.materialId },
    );
  }

  return { rows: outRows, ifra, actualPct, alcoholGrams };
}
