# /SCENT Chess Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every collision the collider can reach compiles to a wearable, IFRA-compliant, weighable formula whose structure is chosen by the collision's geometry; the collider's 81 nodes read as today's artwork.

**Architecture:** A new pure data module (`compoundingProfile.js`) holds impact tiers, ceilings, carriers, registers, regimes and the eight skeletons. A new pure module (`chessboard.js`) runs the pre-gram stages (regime, impact aggregation, composition, scaffolding, ceiling clamp). `formulaEngine.js` keeps its pipeline and gains headroom-aware IFRA routing, carrier-only drop routing, reserve carrier rows and a canonical (batch-locked) mode. Phase 2 edits collider data only (`domains.js`, a new `domainSphereMap.js`).

**Tech Stack:** Plain ES modules, React 18 (collider view only), Vitest 4.

**Spec:** `docs/superpowers/specs/2026-11-29-scent-chessboard-design.md`

## Global Constraints

- IFRA 51st Cat 4: no own or summed-by-standard limit exceeded, ever (`ifraLimits` semantics unchanged).
- Weighed amount ≥ 0.05 g, rounded to 0.01 g; layer splits inside Top 15–25 / Heart 30–40 / Base 40–55; strength within ±0.5 pt of 4 / 10 / 18 / 25 %; non-negative ethanol; fill (batch ÷ 0.789) ≤ 90 % of vial.
- `formulaEngine.js`, `chessboard.js`, `compoundingProfile.js`: pure — no React, DOM, GL, WASM or WebCrypto.
- Heuristic values (tiers, impactWeight, ceilings, templates, thresholds) are commented as *compounding heuristic (perfumery judgement)*; no odour units, ODT numbers, longevity hours or sillage claims in code, log or UI.
- Archetype names only, never retail perfume names, in anything a visitor reads (log, dossier).
- Log: lines 0–3 stay ELEMENT, /SOL, /LUNAR, /CHAOS in that order; new lines follow.
- The engine may add or route mass only to `CARRIERS` (bergamot_oil · hedione, phenylethyl_alcohol · iso_e_super, ethylene_brassylate, cedarwood_atlas_oil), never to a T4/T5 row.
- `NOTE_MATERIALS` / `NOTE_RATIONALE` are not edited.
- Rust (`content/rust_kernels/**`) and the kernel tab are not touched. Collider domain ids, array positions and hues never change.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push.

## Review Focus

1. An accord sealed before this branch (no `geometry`) is opened at the altar → Middlegame, both batches compile with identical materials, no throw.
2. A crafted envelope whose `geometry.cosTheta` is NaN, a string, or outside [−1, 1] → Middlegame, no throw (a crafted dossier must never take /SCENT down).
3. /CHAOS at reach 0.30 with salt bytes 255 pushes a hero above its ceiling → the clamp runs after chaos, so the bottle still holds the ceiling.
4. Avant-Garde hero whose 2× ceiling exceeds its IFRA limit at FIRE (eugenol, Clove Bud) → IFRA wins, the hero sits at or under the limit.
5. A card that maps to a single material per layer (or only carriers) → still compiles; base gets a second material; T1 floor holds.

Each line's test lives in the task named in brackets: 1 → Task 5, 2 → Task 2, 3 → Task 4, 4 → Task 4, 5 → Task 3.

---

## File structure

| File | Responsibility |
|---|---|
| Create `src/terminal/scent/compoundingProfile.js` | pure data: `IMPACT_PROFILES`, `CARRIERS`, `REGISTERS`, `REGIMES`, `REGIME_COS`, `GRANDMASTER_SKELETONS` |
| Create `src/terminal/scent/chessboard.js` | pure stages: `resolveArchitecture`, `aggregateWithImpact`, `composeRegime`, `scaffoldLayers`, `clampToCeilings` |
| Modify `src/terminal/scent/formulaEngine.js` | reserve rows, IFRA water-fill, carrier drop routing, canonical mode, new log lines, `architecture` in result |
| Modify `src/terminal/scent/accordFormula.js` | 7 g first, 10 g from its canonical |
| Modify `src/terminal/scent/baseAccord.js` | copy `card.geometry` to `baseAccord.geometry` |
| Modify `src/terminal/scent/materials.js` | 1 % stocks on six liquids, 2 % coumarin |
| Modify `src/terminal/scent/dossier.js`, `dossierMarkdown.js` | `formatShare` |
| Create `src/terminal/collider/geometry.js` | `geometryOf(result)` |
| Create `src/terminal/collider/domainSphereMap.js` | `DOMAIN_SPHERE_MAP` moved out of `LatentCollider.jsx` |
| Modify `src/terminal/collider/domains.js` | Phase 2 names |
| Modify `src/terminal/views/LatentCollider.jsx` | import the map; pass geometry at crystallize |
| Create `src/terminal/scent/__tests__/reachableCards.js` | the 1,584-card generator (shared by sweeps) |
| Tests | `compoundingProfile.test.js`, `chessboard.test.js`, `formulaDeadEnds.test.js`, `formulaChessboard.test.js`, `batchLock.test.js`, `collider/__tests__/geometry.test.js`, `collider/__tests__/grid.test.js` |

---

## Phase 1

### Task 1: Compounding profile data + dilution ladder

**Files:**
- Create: `src/terminal/scent/compoundingProfile.js`
- Modify: `src/terminal/scent/materials.js` (stocks + `stockBasis` of decanal, galbanum_oil, cis_3_hexenol, floralozone, gamma_undecalactone, eugenol, coumarin)
- Test: `src/terminal/scent/__tests__/compoundingProfile.test.js`

**Interfaces:**
- Produces:
  - `IMPACT_PROFILES: Record<materialId, { tier: 1|2|3|4|5, impactWeight: number, softCapConcPct: number, register: 'green'|'marine'|'narcotic'|'phenolic'|'radiant'|null }>` — values verbatim from the research table (spec §5.1); ambrox tier 2, impactWeight 2.5; floralozone tier 4, weight 14 (the research's "T4/T5" rows take the lower tier number).
  - `CARRIERS: { top: ['bergamot_oil'], heart: ['hedione','phenylethyl_alcohol'], base: ['iso_e_super','ethylene_brassylate','cedarwood_atlas_oil'] }`
  - `isShout(materialId) → boolean` (tier ≥ 4)
  - `REGIMES: { GRANDMASTER, MIDDLEGAME, AVANT_GARDE }` each `{ id, maxShout, maxShoutPerLayer, heroFactor, nonHeroFactor, mutedFactor: 0.3, t1Floor, t1FloorBalsamic? }` with spec §5.3 values: GM `{maxShout:4, perLayer:2, heroFactor:1, nonHeroFactor:1, t1Floor:31, t1FloorBalsamic:24}`, MG `{3, 2, 1, 1, 28}`, AG `{maxShout:3 (hero + 2), perLayer:2, heroFactor:2, nonHeroFactor:0.5, t1Floor:22}`.
  - `GRANDMASTER_SKELETONS: Array<{ id, name, split:{top,heart,base}, rows: Array<{ materialId, pct, role:'spine'|'bridge'|'accent' }> }>` — the eight from research §2, ids `neo_chypre, classical_amber, aldehydic_floral, green_leather, solar_marine, woody_musk, narcotic_floral, sacred_resin`, names `Neo-Chypre, Classical Amber, Aldehydic Floral, Green Leather, Solar Marine, Woody-Musk, Narcotic Floral, Sacred Resin`.
  - `REGIME_COS` placeholder `{ avantBelow: null, grandmasterBelow: null }` (filled in Task 2).
  - materials.js: `stocks` gain `0.01` on the six liquids (`[0.1, 0.01]`) and coumarin becomes `[1, 0.02, 0.01]`.

- [ ] **Step 1: Write the failing tests** in `compoundingProfile.test.js`:
  - `every kit material has a profile and every profile is a kit material` (set equality with `MATERIALS.map(m => m.id)`, 38).
  - `every carrier is tier 1 or 2 and lives in its own layer`.
  - `registers are exactly the research groups` (green = galbanum_oil, cis_3_hexenol, methyl_octine_carbonate; marine = calone, floralozone; narcotic = indole, ylang_ylang_oil, gamma_undecalactone; phenolic = isobutyl_quinoline, eugenol; radiant = decanal, citral, javanol; all other materials `null`).
  - `each skeleton sums to 100 ± 0.05, its split is inside BANDS, and its rows sit in the layers the kit says` (split recomputed from rows by kit layer equals `split` ± 0.05).
  - `the six liquids carry a 1% stock and coumarin a 2% stock` (`stocks` contains `0.01` / `0.02`; `stockBasis` mentions "author bench dilution"; coumarin's cites its existing NIST ThermoML source).
  - `every skeleton compiles as a literal accord at WATER, EARTH, FIRE × both batches with 0 drops and every IFRA entry ok` — feed `{ rows: skeleton.rows.map(r => ({ materialId: r.materialId, parts: r.pct })) }` to `computeFormula` with `restWeeks: 4`, `solTilt: null`, `chaosReach: null`, salt `new Uint8Array(32).fill(128)`. This pins the research's claim against today's engine; after Task 4 the test passes `geometry` for GRANDMASTER (cos inside the GM band) and keeps the same assertions.
- [ ] **Step 2: Run** `npx vitest run src/terminal/scent/__tests__/compoundingProfile.test.js` — expected FAIL (module missing).
- [ ] **Step 3: Implement** `compoundingProfile.js` (deep-frozen, header comment: heuristics, source = research §1.3 and §2) and the materials.js stock edits. If a skeleton fails the compile test, correct the skeleton data (smallest change that passes) and add a line to spec §5.7 item 7 naming what was wrong.
- [ ] **Step 4: Run** the new test plus `materials.test.js`, `ifraStandards.test.js`, `formulaCoverage.test.js` — expected PASS (update any test that pins the old stock lists, naming it in the commit).
- [ ] **Step 5: Commit** `feat(scent): compounding profile + 1% / 2% bench dilutions`

### Task 2: Geometry sealed with the accord; regime resolution

**Files:**
- Create: `src/terminal/collider/domainSphereMap.js` (move `DOMAIN_SPHERE_MAP` verbatim from `LatentCollider.jsx:328-414`, export it)
- Create: `src/terminal/collider/geometry.js`
- Create: `src/terminal/scent/chessboard.js` (first export only)
- Modify: `src/terminal/views/LatentCollider.jsx` (import map; `sealAccordForSpine({ ...card, pair, geometry: geometryOf(result) }, …)` at `:589`)
- Modify: `src/terminal/scent/baseAccord.js`, `src/terminal/scent/compoundingProfile.js` (`REGIME_COS` values)
- Test: `src/terminal/collider/__tests__/geometry.test.js`, `src/terminal/scent/__tests__/chessboard.test.js`

**Interfaces:**
- Produces:
  - `geometryOf(result) → { cosTheta, novelty, coherence, viability, vClass, path: 'wasm'|'js' } | null` — `cosTheta = result.sphereSim`; numbers rounded to 6 dp; `null` when `sphereSim` is not finite.
  - `sphereCosine(domA, domB) → number` in `geometry.js` (wraps `analyzeFullEdge(DOMAIN_SPHERE_MAP[a].nodeId, DOMAIN_SPHERE_MAP[b].nodeId).sim`) — used by tests and threshold tuning.
  - `buildBaseAccord(card, …)` returns `{ rows, notes, geometry }` when `card.geometry` is a plain object, otherwise `{ rows, notes }` (unchanged shape for old callers).
  - `resolveArchitecture(geometry) → { regime: 'GRANDMASTER'|'MIDDLEGAME'|'AVANT_GARDE', cosTheta: number|null, reason: 'geometry'|'unsealed'|'malformed' }`. Rule: `cos < REGIME_COS.avantBelow` → AVANT_GARDE; `cos < REGIME_COS.grandmasterBelow` → GRANDMASTER; else MIDDLEGAME. Missing geometry → `unsealed`; non-finite or |cos| > 1 → `malformed`; both MIDDLEGAME.

- [ ] **Step 1: Write the failing tests**
  - geometry.test: `geometryOf reads sphereSim as cosTheta and names the path` (fixture result with `viaWasm: true` → `'wasm'`); `geometryOf returns null when sphereSim is missing`.
  - chessboard.test: `regime shares over all 3,240 unordered domain pairs land at AVANT_GARDE 15–20 %, GRANDMASTER 15–25 %, MIDDLEGAME the rest` (iterate `ALL_DOMAINS` pairs a < b with `sphereCosine`); `missing geometry → MIDDLEGAME / unsealed`; **Review Focus 2:** `cosTheta NaN, '0.5', 1.5, -2 → MIDDLEGAME / malformed, no throw`; `buildBaseAccord carries card.geometry; a card without it yields no geometry key`; `seal → open round-trips geometry` (use the existing seal test helpers in `src/terminal/lib/__tests__`).
- [ ] **Step 2: Run** both files — FAIL.
- [ ] **Step 3: Implement.** Pick `REGIME_COS` from the measured distribution (sort the 3,240 cosines; `avantBelow` ≈ 18th percentile, `grandmasterBelow` ≈ 38th), round to 3 dp, and write the measured percentiles in a comment beside the constants.
- [ ] **Step 4: Run** the two files plus `src/terminal/collider/__tests__` and `src/terminal/lib/__tests__` — PASS.
- [ ] **Step 5: Commit** `feat(scent): seal the collision's geometry; resolveArchitecture`

### Task 3: No dead-ends — reserve carriers, IFRA water-fill, carrier drop routing, scaffolding

**Files:**
- Modify: `src/terminal/scent/formulaEngine.js` (`applyIfraCaps`, `settle`, `computeFormula`)
- Modify: `src/terminal/scent/chessboard.js` (`scaffoldLayers`)
- Create: `src/terminal/scent/__tests__/reachableCards.js`, `src/terminal/scent/__tests__/formulaDeadEnds.test.js`

**Interfaces:**
- Consumes: `CARRIERS`, `isShout`, `IMPACT_PROFILES` (Task 1).
- Produces:
  - `reachableCards() → Array<[label, card]>` — all ordered pairs of `ALL_DOMAINS` (a ≠ b) × dominant ∈ 8 families × novelty {0.3, 0.7} × animalicIntensity {0.2, 0.6} × polarity {0.4, 0.8} through `buildPerfumeCard(a, b, { novelty, accord: { dominant: { id }, animalicIntensity, polarity } })`, deduped by note list (1,584 today).
  - `scaffoldLayers(rows, kit) → { rows, lines }` — an empty layer gets its first carrier at `parts = 1` (`SCAFFOLD <name> carries the <layer> — the card held no <layer> material`); a base with fewer than two materials gets `iso_e_super` (or `cedarwood_atlas_oil` when iso is the one present) at half the present base row's parts (`SCAFFOLD <name> joins the base — one material alone cannot hold it`).
  - Reserve rows: after scaffolding, `computeFormula` appends one row per `CARRIERS` material absent from its layer, `{ …, parts: 0, reserve: true }`, inactive in `settle` until it receives mass. `applyChaos` skips reserve rows (existing rows keep their salt index). A reserve that ends active is in `rows` and its first activation logs `SCAFFOLD <name> takes <what> in the <layer>`.
  - `applyIfraCaps` algorithm (replaces freeze-and-hand-outside):
    ```
    while some limit L has usage u > 1:
      donor  = live member of L with the largest w_L        (ties: lower index)
      taker  = active-or-reserve row in donor's layer, not shout, with the smallest
               w_L (0 if not a member), that has headroom in every limit it belongs to
               (carriers before other rows at equal w_L)
      if no taker: throw FormulaInfeasible(`IFRA ${L.standard}: no ${layer} row with headroom left to take ${donor}'s excess`)
      move x = min(donor grams, (u − 1)·batchG/100 / (w_donor − w_taker),
                   taker's headroom in its other limits) grams donor → taker
    ```
    Log one `ROUTE IFRA <standard> held → excess to <taker name>` per (limit, taker) pair.
  - `settle` drop routing: a dropped row's neat goes to the active-or-reserve carriers of its layer, split by their parts (reserves equally), never to shout rows; the DROP line becomes `DROP <name> · <reason> → its share goes to <heir names>`. A layer whose last non-reserve row drops keeps its reserves, so `every … row dropped out` can no longer be thrown while a carrier exists.

- [ ] **Step 1: Write the failing tests** in `formulaDeadEnds.test.js` (all at both batches, salt fill 128, no /SOL, /CHAOS):
  - `Clove Bud as the only heart note compiles at FIRE and eugenol holds its IFRA limit` (card: top Bergamot, heart Clove Bud, base Iso E Super).
  - `Lemon Verbena + Cardamom top compiles at FIRE; the Citral total ≤ its limit; a ROUTE line names Bergamot`.
  - `Orris Root as the only top note compiles; the top holds Bergamot; a SCAFFOLD line says so`.
  - `Aldehydes + Calone top compiles at AIR`.
  - **Review Focus 5:** `a card mapping to one material per layer compiles with ≥ 2 base materials`.
  - `sweep: every reachableCards() card × AIR/WATER/EARTH/FIRE × small/large compiles, and every formula holds bands, strength, floor, IFRA by standard, fill` — reuse the invariant helpers from `formulaCoverage.test.js` (`standardTotals`, `expectWeighedSplitInBands`); on failure list the first 10 `where` + messages.
- [ ] **Step 2: Run** `npx vitest run src/terminal/scent/__tests__/formulaDeadEnds.test.js` — FAIL (817 infeasible expected in the sweep).
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** the new file and the whole `src/terminal/scent/__tests__` — PASS. Existing tests that pin proportional redistribution or the old infeasible messages are updated to the new behaviour; name each in the commit body.
- [ ] **Step 5: Commit** `fix(scent): no dead-ends — carriers take IFRA and drop excess, empty layers scaffolded`

### Task 4: Anti-mud — impact aggregation, regimes, ceilings, negative space

**Files:**
- Modify: `src/terminal/scent/chessboard.js` (`aggregateWithImpact`, `composeRegime`, `clampToCeilings`)
- Modify: `src/terminal/scent/formulaEngine.js` (`computeFormula` wiring, `architecture` in result)
- Create: `src/terminal/scent/__tests__/formulaChessboard.test.js`

**Interfaces:**
- Consumes: Task 1 data, `resolveArchitecture` (Task 2), reserves + routing (Task 3).
- Produces:
  - `aggregateWithImpact(rows) → rows` — `parts / impactWeight`.
  - `composeRegime(rows, rawRows, regime) → { rows, hero: materialId|null, template: skeleton|null, split: {top,heart,base}|null, lines }`:
    - hero (AVANT_GARDE only) = shout row with the largest raw parts (ties: first row).
    - prune shout rows over `maxShout` / `maxShoutPerLayer`, and per register keep one primary (largest damped parts) + one muted (next); further rows of the register are pruned; in AVANT_GARDE the hero's register keeps only the hero. Pruned parts go to the layer's carriers. Line: `PRUNE <name> · <why> — the register keeps <name>`.
    - GRANDMASTER: template = skeleton with the largest `Σ_m min(cardShare_m, skeletonShare_m)` (cardShare from raw parts over all rows; ties: array order); `split` = template split; each layer's rows are grouped into space (T1) / body (T2) / character (T3) / accent (T4–5) and each group's parts rescaled to the template's group share in that layer; a space or body group the card lacks goes to the template's carrier rows in that layer; a missing character or accent group's share is spread over the groups present. Line: `ARCHITECTURE GRANDMASTER · <template name> template · cos θ <3dp> (novelty <2dp> · coherence <2dp>)`; other regimes `ARCHITECTURE MIDDLEGAME|AVANT-GARDE · cos θ …` or `ARCHITECTURE MIDDLEGAME · geometry not sealed with this accord` / `… geometry unreadable`.
  - `clampToCeilings(rows, neat, concentrateG, regime, hero, batchG, limits) → { neat, active, lines }` — runs after `applyChaos` and `neatGramsByRow`:
    1. DAMP OUT: a shout row whose `0.05 × weakest stock` neat grams exceed its ceiling is deactivated, its neat to carriers (`DAMP OUT <name> · its smallest weighable dose is over its ceiling at <element>`).
    2. ceiling = `softCapConcPct × factor / 100 × concentrateG` with factor = heroFactor for the hero, mutedFactor for a register's muted row, nonHeroFactor otherwise (GM/MG: 1); excess to the layer's carriers by headroom under their own ceilings (`DAMP <name> held at <x.xx>% of concentrate (compounding ceiling) → excess to <name>`).
    3. T1 floor (`t1Floor`, or `t1FloorBalsamic` when benzoin + labdanum ≥ 20 % of concentrate): deficit raised on hedione (heart) and iso_e_super then ethylene_brassylate (base) in proportion to those layers' concentrate, taken from that layer's non-carrier, non-hero rows by their neat (`SPACE <name> raised to keep <n>% transparent space`).
  - `computeFormula` result gains `architecture: { regime, template: id|null, hero: materialId|null, cosTheta: number|null }`.
  - Pipeline order inside `computeFormula`: `joinAccord → resolveArchitecture → aggregateWithImpact → composeRegime → scaffoldLayers → reserves → projectToBands(rawLayerShares) or template split → applySolTilt → applyChaos → neatGramsByRow → clampToCeilings → settle → …unchanged`.

- [ ] **Step 1: Write the failing tests** in `formulaChessboard.test.js`. Force each regime with `geometry: { cosTheta: <mid of its band> }` on the accord.
  - `sweep × 3 regimes × 4 elements × 2 batches: every formula compiles and holds every invariant` (same helpers as Task 3).
  - `no shout material exceeds its ceiling × factor (hero ≤ 2×) as % of the weighed concentrate` — tolerance: one 0.01 g grain of its stock.
  - `T1 share ≥ the regime floor` (same grain tolerance).
  - `at most one primary per register; at most maxShout shout materials, maxShoutPerLayer per layer`.
  - `×PROUST (Bergamot, Aldehydes · Gardenia, Violet Absolute · Castoreum, Ambroxide) at WATER 7 g, Middlegame: decanal ≤ 1.0 %, indole ≤ 0.5 %, isobutyl_quinoline ≤ 0.6 %, gamma_undecalactone ≤ 2.0 %, T1 ≥ 28 %`.
  - `Grandmaster on a skeleton's own materials picks that skeleton` (each of the eight).
  - **Review Focus 3:** `reach 0.30, salt all 255: the hero of an Avant-Garde Galbanum card stays ≤ 2 × its ceiling`.
  - **Review Focus 4:** `Avant-Garde Clove Bud at FIRE: eugenol is the hero and stays within IFRA`.
  - `every DAMP / DAMP OUT / PRUNE / SPACE / SCAFFOLD / ROUTE line names a material that the log's numbers bear out` — for each DAMP line, the named material's weighed % ≤ the stated value + one grain.
  - Update `compoundingProfile.test.js` skeleton compile to pass GM geometry.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** all of `src/terminal/scent/__tests__` — PASS. `formulaModulators.test.js` tail assertions accept the new line prefixes (ARCHITECTURE, PRUNE, SCAFFOLD, DAMP, DAMP OUT, SPACE, ROUTE).
- [ ] **Step 5: Commit** `feat(scent): the chess board — impact, regimes, ceilings, negative space`

### Task 5: One bottle, two sizes — batch lock

**Files:**
- Modify: `src/terminal/scent/formulaEngine.js` (canonical mode), `src/terminal/scent/accordFormula.js`
- Create: `src/terminal/scent/__tests__/batchLock.test.js`

**Interfaces:**
- Produces:
  - `computeFormula` result gains `canonical: Array<{ materialId, layer, neatPct }>` — the settled (pre-rounding) neat % of batch per active row, and `canonicalLog: string[]` (log lines before SNAP / IFRA step-down).
  - `computeFormula({ …, canonical, canonicalLog })`: skips architecture, composition, clamp and settle; neat = `neatPct / 100 × batchG`; stock = `selectStock`; then `roundWeighed → ifraStepDown → bandRepair → snapToNeatFloor → assemble`; `log = canonicalLog + this batch's SNAP / IFRA lines`; `architecture` copied from the first result by the caller.
  - `buildAccordFormula`: compile `small` normally; if ok, compile `large` with `small.canonical`; if `small` is infeasible, compile `large` normally.

- [ ] **Step 1: Write the failing tests**
  - `for every reachableCards() card × element, the small and large batches hold the same material set` (both ok).
  - **Review Focus 1:** `an accord without geometry (sealed before this branch) → both batches ok, MIDDLEGAME, same materials`.
  - `large batch log starts with the small batch's lines up to its SNAP / IFRA lines`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `src/terminal/scent/__tests__` and `src/terminal/mercury/__tests__` (altar) — PASS.
- [ ] **Step 5: Commit** `fix(scent): the 10 g bottle is the 7 g bottle, scaled`

### Task 6: Dossier never prints 0 %

**Files:**
- Modify: `src/terminal/scent/dossier.js:130`, `src/terminal/scent/dossierMarkdown.js` (the same note line)
- Test: `src/terminal/scent/__tests__/dossier.test.js`, `dossierMarkdown.test.js`

**Interfaces:**
- Produces: `formatShare(fraction) → string` exported from `dossier.js`: ≥ 0.05 → `toFixed(0)` + `%`; ≥ 0.01 → 1 dp; ≥ 0.0001 → 2 dp; > 0 → `<0.01%`.

- [ ] **Step 1: Failing tests:** `formatShare(0.003736) === '0.37%'`, `formatShare(0.042) === '4.2%'`, `formatShare(0.4) === '40%'`, `formatShare(0.00001) === '<0.01%'`; a dossier rendered from a Violet Leaf note contains no ` 0%`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** dossier suites — PASS.
- [ ] **Step 5: Commit** `fix(dossier): trace materials print their share, never 0%`

## Phase 2

### Task 7: Grid — necromantic purge, fish-scale anchors, Mercury, Block I maps

**Files:**
- Modify: `src/terminal/collider/domains.js`, `src/terminal/collider/domainSphereMap.js`
- Create: `src/terminal/collider/__tests__/grid.test.js`
- Modify (snapshot): `src/terminal/collider/__tests__/__snapshots__/perfumeCard.parity.test.js.snap`

**Interfaces:** values from spec §6.1–6.3:
- names: #58 `Pirarucu Biological Armor`, #60 `Narcos · Plata o Plomo`, #65 `Sokushinbutsu Entropic Stasis` (short `SOKU`), #67 `Levamisole Cut Exploit`; other shorts the builder's call (unique, ≤ 6 chars).
- sphere nodes: #4 `mycorrhizal`, #11 `simulacra`, #13 `peirce_sign`, #15 `gaia_feedback`, #17 `redox`, #26 `phase_diagram`, #65 `sokushinbutsu`, #67 `levamisole`, #80 `liminality`; clusters from `nodeFeatures`' entry for that node.

- [ ] **Step 1: Failing tests** in `grid.test.js`:
  - `ids are 0–80, contiguous, in array order; DOMAIN_SPHERE_MAP has 81 entries`.
  - `names and shorts are unique`.
  - `every mapped sphere node exists in nodeFeatures and its cluster matches the map`.
  - `no domain maps to necromantic or necro_engine; no domain name contains "necro"`.
  - `domains 0–31 carry exactly the names in content/rust_kernels/src/kernels/latent_collider.rs` (read the file with `fs`, parse `name: "…"` from the two `ConceptDomain` tables in order).
  - `hues are unchanged` (pin the 81 hues from today's `domains.js` as a literal array in the test).
  - `the four fish-scale anchors are present: Pirarucu, Narcos, Sokushinbutsu, Levamisole`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.**
- [ ] **Step 4: Run** `src/terminal/collider/__tests__` and `src/terminal/scent/__tests__` with `-u` only for the parity snapshot; inspect the snapshot diff: only renamed names/shorts may change. Re-run the Task 2 share test; if a share left its range, retune `REGIME_COS` and update its comment.
- [ ] **Step 5: Commit** `feat(collider): retire the necromantic node; fish-scale anchors; Mercury on its phase diagram`

### Task 8: Grid — Blocks III, IV, V

**Files:** `src/terminal/collider/domains.js`, `domainSphereMap.js`, `grid.test.js`, parity snapshot.

**Interfaces:** spec §6.3: #32 `Phenomenology of the Witness`→`phenomenal`, #36 `Hyperbolic Horizon Geometry`→`hyperbolic`, #38 `Lattice Sieve Hardness`→`lattice_sieve`, #39 `Ergodic Ocean Mixing`→`ergodic`, #43 `Volatility Ladder`→`volatility`, #44 `Photochemical Rest Drift`→`photochem`, #53 `Negative Space Composition`→`negative_space`, #54 `Drydown Arc`→`drydown`, #57 `Fragrance Intelligence`→`je_ne_sais_quoi`.

- [ ] **Step 1: Failing test:** `grid.test.js` gains `Blocks III–V carry the ruled names and nodes` (table literal) and `no domain renamed or remapped in Tasks 7–8 shares its sphere node with any other domain` (Block VII and untouched nodes already share nodes and stay as they are; this pins #57 ≠ #52 and that every new target is fresh).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** Check `LatentCollider.jsx` and `useColliderNarrative.js` for any branch keyed on an old name or short (`grep -n "SLLGE\|OMEGA\|LORENZ\|BAYES\|TOPOS\|CRISPR\|MORPH\|TDA\|KANT"`) and update it.
- [ ] **Step 4: Run** collider + scent tests (snapshot `-u`, inspected as in Task 7); re-run the regime share test.
- [ ] **Step 5: Commit** `feat(collider): Blocks III–V speak for today's tabs`

## Verification

### Task 9: Full suite, lint, build

- [ ] `npx vitest run` — all pass (baseline before this branch: 4,680 passed / 2 skipped).
- [ ] `npm run lint` — 0 errors, warnings ≤ 143.
- [ ] `npm run build` — succeeds.
- [ ] Re-run the probe sweep numbers from spec §2 on the new engine and append a "after" column to that table in the spec (infeasible, over-ceiling, T1 < floor, 7 g/10 g divergence).
- [ ] Commit `docs(scent): chess board — measured after`
