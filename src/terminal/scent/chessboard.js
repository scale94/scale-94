// /SCENT chess board (spec 2026-11-29 §5.2–§5.4): stages that turn the sealed
// collision geometry into a composition: resolveArchitecture picks the
// regime, aggregateWithImpact damps loud materials, composeRegime prunes the
// shouts and (Grandmaster) borrows a template's structure, scaffoldLayers makes
// sure every layer can hold its share, clampToCeilings holds every shout under
// its compounding ceiling and keeps the transparent space.
// Pure: no React, DOM, GL, WASM or WebCrypto.
import {
  REGIME_COS, CARRIERS, IMPACT_PROFILES, REGIMES, GRANDMASTER_SKELETONS, isShout,
} from './compoundingProfile';
// used inside functions only (formulaEngine imports this module back)
import { MIN_WEIGH_G } from './formulaEngine';

const MIDDLEGAME = (reason) => ({ regime: 'MIDDLEGAME', cosTheta: null, reason });

// geometry: the sealed { cosTheta, ... } or nothing for an old / unsealed accord.
// Never throws; anything that is not a real cosine falls to MIDDLEGAME.
export function resolveArchitecture(geometry) {
  if (geometry === undefined || geometry === null) return MIDDLEGAME('unsealed');
  const cos = typeof geometry === 'object' ? geometry.cosTheta : undefined;
  if (typeof cos !== 'number' || !Number.isFinite(cos) || Math.abs(cos) > 1) return MIDDLEGAME('malformed');
  if (cos < REGIME_COS.avantBelow) return { regime: 'AVANT_GARDE', cosTheta: cos, reason: 'geometry' };
  if (cos < REGIME_COS.grandmasterBelow) return { regime: 'GRANDMASTER', cosTheta: cos, reason: 'geometry' };
  return { regime: 'MIDDLEGAME', cosTheta: cos, reason: 'geometry' };
}

// ── scaffolding (spec §5.4 fillEmptyLayers + base diversity) ────────────────

const SCAFFOLD_LAYERS = ['top', 'heart', 'base'];

// A row in the shape joinAccord gives (stocks strongest first).
const kitRow = (material, parts) => ({
  materialId: material.id, parts, material, layer: material.layer,
  stocks: [...material.stocks].sort((a, b) => b - a), scaffold: true,
});

// rows: joined rows ({ materialId, parts, material, layer, stocks }); kit: the
// material table. Returns new rows (the input rows first, unchanged and in
// order, so they keep their /CHAOS salt index; added rows after) and one
// SCAFFOLD line per added row.
//   · an empty layer gets its first carrier present in the kit at parts = 1
//     (the card's layer is not the row's layer: a top note made of heart and
//     base materials leaves the top empty, spec §2 root cause 2);
//   · a base with fewer than two materials gets iso_e_super (cedarwood_atlas_oil
//     when iso is the one present) at half the present base row's parts.
// Only CARRIERS are ever added. A layer whose carriers are all missing from
// the kit (test fixtures) is left empty, and the engine reports it.
export function scaffoldLayers(rows, kit) {
  const byId = new Map(kit.map((m) => [m.id, m]));
  const out = rows.slice();
  const lines = [];
  for (const layer of SCAFFOLD_LAYERS) {
    if (out.some((r) => r.layer === layer)) continue;
    const material = CARRIERS[layer].map((id) => byId.get(id)).find((m) => m && m.layer === layer);
    if (!material) continue;
    out.push(kitRow(material, 1));
    lines.push(`SCAFFOLD ${material.name} carries the ${layer} — the card held no ${layer} material`);
  }
  const base = out.filter((r) => r.layer === 'base');
  if (base.length === 1) {
    const id = base[0].materialId === 'iso_e_super' ? 'cedarwood_atlas_oil' : 'iso_e_super';
    const material = byId.get(id);
    if (material && material.layer === 'base') {
      out.push(kitRow(material, base[0].parts / 2));
      lines.push(`SCAFFOLD ${material.name} joins the base — one material alone cannot hold it`);
    }
  }
  return { rows: out, lines };
}

// ── impact aggregation (spec §5.4, all regimes) ─────────────────────────────

const profileOf = (id) => IMPACT_PROFILES[id] ?? null;
const isCarrierRow = (r) => CARRIERS[r.layer]?.includes(r.materialId) ?? false;
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const ordinal = (k) => ORDINALS[k] ?? `${k + 1}th`;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

// rows → new rows with parts / impactWeight (compounding heuristic): a loud
// material needs fewer parts to be heard. A material with no profile (test
// fixtures) keeps its parts.
export function aggregateWithImpact(rows) {
  return rows.map((r) => ({ ...r, parts: r.parts / (profileOf(r.materialId)?.impactWeight ?? 1) }));
}

// ── regime composition (spec §5.3, §5.4 composeRegime) ──────────────────────

const REGIME_LABEL = { GRANDMASTER: 'GRANDMASTER', MIDDLEGAME: 'MIDDLEGAME', AVANT_GARDE: 'AVANT-GARDE' };

function architectureLine(arch, template) {
  if (arch.reason === 'unsealed') return 'ARCHITECTURE MIDDLEGAME · geometry not sealed with this accord';
  if (arch.reason === 'malformed' || !isNum(arch.cosTheta)) return 'ARCHITECTURE MIDDLEGAME · geometry unreadable';
  const g = arch.geometry && typeof arch.geometry === 'object' ? arch.geometry : {};
  const named = template ? ` · ${template.name} template` : '';
  const more = isNum(g.novelty) && isNum(g.coherence)
    ? ` (novelty ${g.novelty.toFixed(2)} · coherence ${g.coherence.toFixed(2)})` : '';
  return `ARCHITECTURE ${REGIME_LABEL[arch.regime]}${named} · cos θ ${arch.cosTheta.toFixed(3)}${more}`;
}

// The skeleton whose material shares overlap the card's most:
// Σ_m min(cardShare_m, skeletonShare_m), cardShare from the raw parts of every
// row (%), skeletonShare its pct; ties keep the earlier skeleton.
export function pickTemplate(rawRows) {
  const total = rawRows.reduce((s, r) => s + r.parts, 0);
  const share = new Map();
  for (const r of rawRows) share.set(r.materialId, (share.get(r.materialId) ?? 0) + (r.parts / total) * 100);
  let best = null;
  let bestScore = -Infinity;
  for (const sk of GRANDMASTER_SKELETONS) {
    const score = sk.rows.reduce((s, x) => s + Math.min(share.get(x.materialId) ?? 0, x.pct), 0);
    if (score > bestScore + 1e-12) { best = sk; bestScore = score; }
  }
  return best;
}

// Tier → template group (compounding heuristic): T1 space, T2 body,
// T3 character, T4–5 accent. A material with no profile counts as body.
const GROUPS = ['space', 'body', 'character', 'accent'];
const groupOf = (id) => {
  const t = profileOf(id)?.tier ?? 2;
  return t === 1 ? 'space' : t === 2 ? 'body' : t === 3 ? 'character' : 'accent';
};

const newKitRow = (material, parts) => ({
  materialId: material.id, parts, material, layer: material.layer,
  stocks: [...material.stocks].sort((a, b) => b - a), scaffold: true,
});

// rows: impact-damped joined rows; rawRows: the same rows before damping
// (same order); arch: resolveArchitecture's result plus the sealed geometry
// ({ regime, cosTheta, reason, geometry }); kit: the material table (needed
// only to add a carrier a layer lacks).
// Returns { rows, hero, template, split, lines }:
//   · hero (Avant-Garde only): the shout with the largest raw parts (ties:
//     first row);
//   · per register one primary (largest damped parts) and one muted (next,
//     flagged muted: true); a further voice is pruned; in Avant-Garde the
//     hero's register keeps only the hero;
//   · then shouts over maxShoutPerLayer in a layer, then over maxShout in the
//     bottle, are pruned, quietest first (the hero never);
//   · a pruned row's parts go to its layer's carriers (by parts; a carrier
//     from the kit when the layer holds none);
//   · Grandmaster: the template's structure — its split, and per layer each
//     group's parts rescaled to the template's group share (see rescaleLayer).
// Line order: ARCHITECTURE, then PRUNE / SCAFFOLD as they happen.
export function composeRegime(rows, rawRows, arch, kit = []) {
  const regime = REGIMES[arch.regime] ? arch.regime : 'MIDDLEGAME';
  const R = REGIMES[regime];
  const byId = new Map(kit.map((m) => [m.id, m]));
  let out = rows.map((r) => ({ ...r }));
  const name = (i) => out[i].material.name;

  let hero = null;
  if (regime === 'AVANT_GARDE') {
    let best = -1;
    rawRows.forEach((r, i) => {
      if (isShout(r.materialId) && (best < 0 || r.parts > rawRows[best].parts)) best = i;
    });
    if (best >= 0) hero = rawRows[best].materialId;
  }
  const template = regime === 'GRANDMASTER' ? pickTemplate(rawRows) : null;
  const lines = [architectureLine({ ...arch, regime }, template)];

  const pruned = new Set();
  const isHero = (i) => out[i].materialId === hero;
  // the hero first, then loudest damped parts, then row order
  const keepOrder = (a, b) => (isHero(b) - isHero(a)) || (out[b].parts - out[a].parts) || (a - b);
  const prune = (i, why, keeps) => {
    pruned.add(i);
    lines.push(`PRUNE ${name(i)} · ${why} — ${keeps}`);
  };
  const shouts = () => out.map((_, i) => i).filter((i) => !pruned.has(i) && isShout(out[i].materialId));
  const registerOf = (i) => profileOf(out[i].materialId)?.register ?? null;
  const byRegister = () => {
    const m = new Map();
    for (const i of shouts()) {
      const reg = registerOf(i);
      if (reg) m.set(reg, [...(m.get(reg) ?? []), i]);
    }
    for (const members of m.values()) members.sort(keepOrder);
    return m;
  };

  for (const [reg, members] of byRegister()) {
    const keeper = members[0];
    if (hero && isHero(keeper)) {
      for (const i of members.slice(1)) prune(i, `the hero holds the ${reg} register alone`, `the register keeps ${name(keeper)}`);
    } else {
      members.slice(2).forEach((i, k) => prune(i, `a ${ordinal(k + 2)} ${reg} voice`, `the register keeps ${name(keeper)}`));
    }
  }
  for (const layer of SCAFFOLD_LAYERS) {
    const inLayer = shouts().filter((i) => out[i].layer === layer).sort(keepOrder);
    const kept = inLayer.slice(0, R.maxShoutPerLayer);
    inLayer.slice(R.maxShoutPerLayer).forEach((i, k) => prune(i,
      `a ${ordinal(R.maxShoutPerLayer + k)} shout in the ${layer}`,
      `the ${layer} keeps ${kept.map(name).join(' and ')}`));
  }
  {
    const all = shouts().sort(keepOrder);
    const kept = all.slice(0, R.maxShout);
    all.slice(R.maxShout).forEach((i, k) => prune(i,
      `a ${ordinal(R.maxShout + k)} shout in the bottle`,
      `the bottle keeps ${kept.map(name).join(' and ')}`));
  }
  // muted: the second voice of each register that kept two
  for (const members of byRegister().values()) if (members.length > 1) out[members[1]].muted = true;

  // pruned parts go to the layer's carriers
  for (const i of [...pruned].sort((a, b) => a - b)) {
    const layer = out[i].layer;
    let carriers = out.map((_, j) => j).filter((j) => !pruned.has(j) && out[j].layer === layer && isCarrierRow(out[j]));
    if (carriers.length === 0) {
      const material = CARRIERS[layer].map((id) => byId.get(id)).find((m) => m && m.layer === layer);
      if (!material) continue; // a kit with no carrier in this layer (fixtures)
      out.push(newKitRow(material, 0));
      lines.push(`SCAFFOLD ${material.name} takes ${name(i)}'s share in the ${layer}`);
      carriers = [out.length - 1];
    }
    const sum = carriers.reduce((s, j) => s + out[j].parts, 0);
    for (const j of carriers) out[j].parts += out[i].parts * (sum > 0 ? out[j].parts / sum : 1 / carriers.length);
  }
  out = out.filter((_, i) => !pruned.has(i));

  if (template) {
    for (const layer of SCAFFOLD_LAYERS) out = rescaleLayer(out, layer, template, byId, lines);
  }
  return { rows: out, hero, template, split: template ? { ...template.split } : null, lines };
}

// Grandmaster (spec §4 approach B): within one layer, the card's groups are
// rescaled so the layer stands in the template's group proportions:
//   · a space or body group the template has and the card lacks (a fill) gets
//     its template share, on the template's carrier rows of that group in the
//     layer (any template carrier row in the layer when none is of that group;
//     the layer's first kit carrier when the template has none there): only
//     CARRIERS are added;
//   · the card's groups hold the rest of the layer, never less than
//     REGIMES.GRANDMASTER.cardLayerFloor of it (a template layer made only of
//     carriers must not rescale the card's own material to nothing);
//   · within that rest, the groups the template also has stand in template
//     proportion, so a character or accent group the card lacks has its share
//     spread over the groups present; a group the template lacks (an orphan)
//     keeps its card proportion to them.
// Rows inside a group keep their ratios; the layer keeps its total parts.
function rescaleLayer(rows, layer, template, byId, lines) {
  const out = rows.map((r) => ({ ...r }));
  const idx = out.map((_, i) => i).filter((i) => out[i].layer === layer);
  const tShare = Object.fromEntries(GROUPS.map((g) => [g, 0]));
  const tRows = template.rows.filter((x) => byId.get(x.materialId)?.layer === layer);
  for (const x of tRows) tShare[groupOf(x.materialId)] += x.pct;
  const tTotal = GROUPS.reduce((s, g) => s + tShare[g], 0);
  if (!(tTotal > 0)) return out;
  const cardParts = Object.fromEntries(GROUPS.map((g) => [g, 0]));
  for (const i of idx) cardParts[groupOf(out[i].materialId)] += out[i].parts;
  const cardTotal = GROUPS.reduce((s, g) => s + cardParts[g], 0);
  const layerTotal = cardTotal || 1;

  const t = (g) => tShare[g] / tTotal;
  const has = (g) => cardParts[g] > 0;
  const fills = GROUPS.filter((g) => (g === 'space' || g === 'body') && tShare[g] > 0 && !has(g));
  const fillT = fills.reduce((s, g) => s + t(g), 0);
  const cardShare = cardTotal > 0
    ? (fills.length ? Math.max(1 - fillT, REGIMES.GRANDMASTER.cardLayerFloor) : 1) : 0;
  const present = GROUPS.filter((g) => has(g) && tShare[g] > 0);
  const orphans = GROUPS.filter((g) => has(g) && !(tShare[g] > 0));
  const presentParts = present.reduce((s, g) => s + cardParts[g], 0);
  const presentT = present.reduce((s, g) => s + t(g), 0);
  const target = {};
  for (const g of present) target[g] = cardShare * (presentParts / cardTotal) * (t(g) / presentT) * layerTotal;
  for (const g of orphans) target[g] = cardShare * (cardParts[g] / cardTotal) * layerTotal;
  for (const g of fills) target[g] = (1 - cardShare) * (t(g) / fillT) * layerTotal;

  for (const g of [...present, ...orphans]) {
    const k = target[g] / cardParts[g];
    for (const i of idx) if (groupOf(out[i].materialId) === g) out[i].parts *= k;
  }
  for (const g of fills) {
    if (!(target[g] > 0)) continue;
    const isTemplateCarrier = (x) => CARRIERS[layer].includes(x.materialId) && byId.has(x.materialId);
    let takers = tRows.filter((x) => isTemplateCarrier(x) && groupOf(x.materialId) === g);
    if (takers.length === 0) takers = tRows.filter(isTemplateCarrier);
    if (takers.length === 0) {
      const id = CARRIERS[layer].find((c) => byId.get(c)?.layer === layer);
      if (!id) continue;
      takers = [{ materialId: id, pct: 1 }];
    }
    const sum = takers.reduce((s, x) => s + x.pct, 0);
    for (const x of takers) {
      const parts = target[g] * (x.pct / sum);
      const at = out.findIndex((r) => r.materialId === x.materialId);
      if (at >= 0) { out[at].parts += parts; continue; }
      const material = byId.get(x.materialId);
      out.push(newKitRow(material, parts));
      lines.push(`SCAFFOLD ${material.name} holds the ${g} of the ${layer} — the ${template.name} template asks for it`);
    }
  }
  return out;
}

// ── compounding ceilings and transparent space (spec §5.4 clampToCeilings) ──

const SPACE_TAKERS = { heart: ['hedione'], base: ['iso_e_super', 'ethylene_brassylate'] };
const BALSAMIC = ['benzoin_siam_resinoid', 'labdanum_resinoid'];

// One clamp record as a log line. names(indices) → the names to print (the
// engine re-renders these once settle is done, naming where the mass ended up).
export function clampLine(e, rows, names = (js) => js.map((j) => rows[j].material.name)) {
  const n = rows[e.index].material.name;
  if (e.kind === 'DAMP_OUT') return `DAMP OUT ${n} · its smallest weighable dose is over its ceiling at ${e.element}`;
  if (e.kind === 'DAMP') {
    const to = names(e.takers);
    return `DAMP ${n} held at ${e.pct.toFixed(e.pct < 0.1 ? 3 : 2)}% of concentrate (compounding ceiling)${to.length ? ` → excess to ${to.join(' and ')}` : ''}`;
  }
  return `SPACE ${n} raised to keep ${e.floor}% transparent space`;
}

// Runs after applyChaos and neatGramsByRow, so /CHAOS drift cannot push a
// shout over its ceiling (Review Focus 3). rows: the composed rows (reserves
// included); neat: their neat grams; regime: the regime id; hero: the hero's
// materialId or null. Ceilings are % of the design concentrate (concentrateG).
//   1. DAMP OUT: a shout whose smallest weighable dose (0.05 g × weakest stock)
//      is over its ceiling leaves the bottle; its neat goes to the carriers.
//   2. DAMP: ceiling = softCapConcPct × factor (heroFactor for the hero,
//      mutedFactor for a register's muted row, nonHeroFactor otherwise); the
//      excess goes to the layer's carriers by headroom under their own ceilings,
//      carriers already in the bottle first, reserves after.
//   3. SPACE: tier-1 mass is raised to the regime floor (t1Floor, or
//      t1FloorBalsamic when weighable benzoin + labdanum ≥ 20 % of
//      concentrate; kept one weighing grain above it, see below) on
//      hedione (heart) and iso_e_super then ethylene_brassylate (base), split in
//      proportion to those layers' concentrate, taken from that layer's
//      non-carrier, non-hero, non-tier-1 rows by their neat (its tier-2/3
//      carriers only when those run out).
// IFRA is not this stage's job: settle routes any IFRA excess afterwards.
// Returns { neat, active, lines, entries, activations, ceilPct }: entries are the
// records behind lines (clampLine re-renders them), activations maps a reserve
// index to what it took first, ceilPct each row's ceiling (% of concentrate,
// Infinity when none) for the weighing steps.
export function clampToCeilings(rows, neat0, concentrateG, regime, hero, batchG, limits, opts = {}) {
  const R = REGIMES[regime] ?? REGIMES.MIDDLEGAME;
  const element = opts.element ?? '';
  const neat = neat0.slice();
  const active = rows.map((r, i) => !r.reserve || neat[i] > 0);
  const entries = [];
  const activations = new Map();
  const nameOf = (i) => rows[i].material.name;
  const capG = (i) => {
    const p = profileOf(rows[i].materialId);
    return p ? (p.softCapConcPct / 100) * concentrateG : Infinity;
  };
  const factor = (i) => {
    if (rows[i].materialId === hero) return R.heroFactor;
    return rows[i].muted ? R.mutedFactor : R.nonHeroFactor;
  };
  const ceilingG = (i) => capG(i) * factor(i);
  const smallestG = (i) => MIN_WEIGH_G * rows[i].stocks[rows[i].stocks.length - 1];
  const take = (j, g, what) => {
    neat[j] += g;
    if (!active[j]) {
      active[j] = true;
      if (rows[j].reserve && !activations.has(j)) activations.set(j, what);
    }
  };
  // grams from row i to its layer's carriers by headroom; returns the takers
  const toCarriers = (i, grams, what) => {
    const pool = rows.map((_, j) => j).filter((j) => j !== i && rows[j].layer === rows[i].layer && isCarrierRow(rows[j]));
    if (pool.length === 0) return [];
    const takers = [];
    let left = grams;
    for (const [k0, all] of [pool.filter((j) => active[j]), pool.filter((j) => !active[j])].entries()) {
      if (!(left > 1e-15)) break;
      // reserves: only those that could weigh their portion (all of it to the
      // first one when none could)
      let group = all;
      if (k0 === 1 && all.length > 1) {
        const share = left / all.length;
        const able = all.filter((j) => share >= smallestG(j));
        group = able.length ? able : [all[0]];
      }
      const room = group.map((j) => Math.max(0, capG(j) - neat[j]));
      const roomSum = room.reduce((s, x) => s + x, 0);
      if (!(roomSum > 1e-15)) continue;
      const x = Math.min(left, roomSum);
      group.forEach((j, k) => {
        if (room[k] > 0) { take(j, x * (room[k] / roomSum), what); takers.push(j); }
      });
      left -= x;
    }
    if (left > 1e-15) {
      // every carrier at its own ceiling: the first one in the bottle holds the rest
      const j = pool.find((k) => active[k]) ?? pool[0];
      take(j, left, what);
      if (!takers.includes(j)) takers.push(j);
    }
    return takers.sort((a, b) => a - b);
  };

  // 1. DAMP OUT
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!active[i] || !isShout(r.materialId) || !profileOf(r.materialId)) continue;
    if (!(smallestG(i) > ceilingG(i) * (1 + 1e-9))) continue;
    const g = neat[i];
    neat[i] = 0;
    active[i] = false;
    const takers = toCarriers(i, g, `${nameOf(i)}'s share`);
    entries.push({ kind: 'DAMP_OUT', index: i, element, takers });
  }
  // 2. DAMP
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!active[i] || !isShout(r.materialId) || !profileOf(r.materialId)) continue;
    const excess = neat[i] - ceilingG(i);
    if (!(excess > 1e-12)) continue;
    neat[i] = ceilingG(i);
    const takers = toCarriers(i, excess, `${nameOf(i)}'s excess over its ceiling`);
    entries.push({ kind: 'DAMP', index: i, pct: profileOf(r.materialId).softCapConcPct * factor(i), takers });
  }
  // 3. SPACE
  const sumOf = (pred) => rows.reduce((s, r, i) => s + (active[i] && pred(r, i) ? neat[i] : 0), 0);
  // balsamic resinoids count only where they can be weighed (a resinoid under
  // its smallest dose drops in settle and leaves no balsamic body behind)
  const weighable = (r, i) => neat[i] >= MIN_WEIGH_G * r.stocks[r.stocks.length - 1];
  const balsamic = sumOf((r, i) => BALSAMIC.includes(r.materialId) && weighable(r, i)) / concentrateG * 100 >= 20;
  const floor = balsamic && R.t1FloorBalsamic != null ? R.t1FloorBalsamic : R.t1Floor;
  // rounding guard: weighing to 0.01 g can take up to a grain off the space
  // rows, so the floor is kept one grain (of the coarsest stock a space taker
  // would weigh from) above the stated value
  const grainPct = Math.max(0, ...['heart', 'base'].flatMap((k) => SPACE_TAKERS[k])
    .map((id) => rows.findIndex((r) => r.materialId === id))
    .filter((j) => j >= 0)
    .map((j) => {
      const st = rows[j].stocks;
      const s = st.find((x) => neat[j] / x >= MIN_WEIGH_G) ?? st[st.length - 1];
      return (0.01 * s / concentrateG) * 100;
    }));
  let deficit = ((floor + grainPct) / 100) * concentrateG - sumOf((r) => profileOf(r.materialId)?.tier === 1);
  if (deficit > 1e-12) {
    const layers = ['heart', 'base'].filter((k) => SPACE_TAKERS[k].some((id) => rows.some((r) => r.materialId === id && r.layer === k)));
    const giversOf = (k, carriersToo) => rows.map((_, j) => j).filter((j) => active[j] && neat[j] > 0
      && rows[j].layer === k && rows[j].materialId !== hero && profileOf(rows[j].materialId)?.tier !== 1
      && (carriersToo ? isCarrierRow(rows[j]) : !isCarrierRow(rows[j])));
    const raised = new Map(); // index → grams
    for (const carriersToo of [false, true]) {
      if (!(deficit > 1e-12) || layers.length === 0) break;
      const conc = Object.fromEntries(layers.map((k) => [k, sumOf((r) => r.layer === k)]));
      const capacity = Object.fromEntries(layers.map((k) => [k, giversOf(k, carriersToo).reduce((s, j) => s + neat[j], 0)]));
      const concSum = layers.reduce((s, k) => s + conc[k], 0);
      const want = Object.fromEntries(layers.map((k) => [k, concSum > 0 ? deficit * (conc[k] / concSum) : deficit / layers.length]));
      const got = Object.fromEntries(layers.map((k) => [k, Math.min(want[k], capacity[k])]));
      // what one layer cannot give, the other may
      for (const k of layers) {
        const spill = want[k] - got[k];
        for (const o of layers) if (o !== k && spill > 0) got[o] = Math.min(capacity[o], got[o] + spill);
      }
      for (const k of layers) {
        let g = got[k];
        if (!(g > 1e-12)) continue;
        const givers = giversOf(k, carriersToo);
        const pool = givers.reduce((s, j) => s + neat[j], 0);
        const takers = SPACE_TAKERS[k].map((id) => rows.findIndex((r) => r.materialId === id && r.layer === k)).filter((j) => j >= 0);
        // a reserve raised by less than its smallest weighable dose would only
        // drop again: it is raised to that dose when the layer can give it
        const first = takers[0];
        if (!active[first] && g < smallestG(first) && smallestG(first) * (1 + 1e-6) < pool) g = smallestG(first) * (1 + 1e-6);
        for (const j of givers) neat[j] -= g * (neat[j] / pool);
        let left = g;
        for (const j of takers) {
          if (!(left > 1e-15)) break;
          const x = Math.min(left, Math.max(0, capG(j) - neat[j]));
          if (!(x > 0)) continue;
          take(j, x, 'the transparent-space floor');
          raised.set(j, (raised.get(j) ?? 0) + x);
          left -= x;
        }
        if (left > 1e-15) {
          const j = takers.find((o) => active[o]) ?? takers[0];
          take(j, left, 'the transparent-space floor');
          raised.set(j, (raised.get(j) ?? 0) + left);
        }
        deficit -= g;
      }
    }
    for (const j of [...raised.keys()].sort((a, b) => a - b)) entries.push({ kind: 'SPACE', index: j, floor });
  }
  const lines = entries.map((e) => clampLine(e, rows));
  // each shout's ceiling as % of concentrate, for the weighing steps after settle
  const ceilPct = rows.map((r, i) => (isShout(r.materialId) && profileOf(r.materialId)
    ? profileOf(r.materialId).softCapConcPct * factor(i) : Infinity));
  return { neat, active, lines, entries, activations, ceilPct };
}
