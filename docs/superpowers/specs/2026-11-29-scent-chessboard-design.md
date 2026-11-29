# /SCENT chess board — design

Branch `feature/scent-chessboard` (from `e095b846`). Source research: *Perfumery Chess
Architecture for /SCENT* (author's Deep Research document, kept outside the repo).
This doc records what we take from it, what we change, and why.

## 1. Intent

/SCENT already turns a collision into a sealed, weighable, IFRA-checked formula. That
formula is honest but often unwearable, and some collisions never produce a formula at
all. The chess board makes the formula a composed structure: the collision's geometry
picks the *line* (a sculpted, a serviceable or a high-contrast composition), the card's
notes stay the pieces, and the physical rules (IFRA Cat 4, the 0.05 g floor, the bands,
the strength tolerance, the vial) stay the rules of the board. Phase 2 makes the
collider's 81 nodes read as today's artwork rather than early-stage filler.

## 2. What the current engine does (measured 2026-11-28)

Every card the collider can reach (all ordered domain pairs × 8 dominant families ×
novelty {0.3, 0.7} × animalic {0.2, 0.6} × polarity {0.4, 0.8} → 1,584 unique cards),
× 4 elements × 2 batches = 12,672 formulas, salt fixed, no /SOL or /CHAOS reading:

| Finding | Before (2026-11-28) | After: sweep (MIDDLEGAME) | After: forced AVANT_GARDE | After: forced GRANDMASTER | After: forced MIDDLEGAME |
|---|---|---|---|---|---|
| Formulas compiled (of 12,672) | 11,855 | 12,672 | 12,672 | 12,672 | 12,672 |
| FormulaInfeasible | 817 (6.4 %) | 0 | 0 | 0 | 0 |
| · sub-reasons (no top row, eugenol heart cap, citral binds top, no heart row, every top dropped, overfill, cashmeran base cap) | 256 / 177 / 170 / 88 / 69 / 51 / 6 | none | none | none | none |
| Compiled formulas with ≥ 1 material over its ceiling | 11,785 (99.4 %, research soft cap) | 394 (3.1 %) | 355 (2.8 %) | 230 (1.8 %) | 394 (3.1 %) |
| · of which held by the "no carrier headroom" exception | n/a | 394 | 355 | 230 | 394 |
| · over its ceiling with no exception | n/a | 0 | 0 | 0 | 0 |
| Compiled formulas with T1 < 22 % of concentrate | 7,403 (62 %) | 0 | 5 (0.04 %) | 0 | 0 |
| · with T1 below the regime floor by more than one grain | n/a | 0 | 0 | 0 | 0 |
| Card materials kept (share of the card's own material rows still in the bottle), AIR / WATER / EARTH / FIRE | 64.7 / 81.0 / 91.7 / 96.0 % (of the 11,855 compiled) | 50.9 / 67.4 / 78.0 / 82.6 % | 50.9 / 67.3 / 77.7 / 82.2 % | 53.8 / 71.6 / 82.6 / 86.9 % | 50.9 / 67.4 / 78.0 / 82.6 % |
| Element runs where the 7 g and 10 g bottles hold different materials (of 6,336), batches compiled independently | 3,507 (55 %) | 3,683 (58 %) | 3,664 (58 %) | 3,953 (62 %) | 3,683 (58 %) |
| · same runs through the shipped batch lock (`buildAccordFormula`) | n/a | 0 | n/a | n/a | n/a |

Method of the after columns (measured 2026-11-29, branch feature/scent-chessboard):
the same 1,584 cards × 4 elements × 2 batches = 12,672 formulas, salt fill 128, no /SOL
or /CHAOS reading. Cards carry no geometry in the sweep, so it runs entirely as
MIDDLEGAME (hence its columns equal the forced MIDDLEGAME ones); each forced column
re-compiles all 12,672 with a geometry whose cos θ is the midpoint of that regime's band
(from `REGIME_COS`). "Over its ceiling" is measured for every tier, as the engine now
enforces them (`softCapConcPct` × the regime's hero / non-hero factor for shouts), in the
weighed bottle, with a tolerance of one 0.01 g grain of that row's stock; the before
figure was against the research soft cap, so the two are not like for like. All
remaining over-ceiling formulas are the documented "no carrier headroom" exception (the
row's DAMP line says no carrier had room); every such row is a carrier (cedarwood,
OTNE, ethylene brassylate, phenylethyl alcohol), never a card material or a shout. T1 is measured against 22 % of the weighed
concentrate, and against the regime floor (balsamic floor when the balsamic share is
≥ 20 %) within one grain. The 7 g / 10 g divergence row compiles each batch on its own, as
the before figure did: it did not fall (the engine settles each batch independently), the
batch lock removes it where it matters. Compiling through `buildAccordFormula` (small
batch first, large weighed from its settled neat %) gives 0 of 6,336 runs with different
materials, and 0 runs with an infeasible small batch.

Re-measured 2026-11-29 after the final review (DAMP OUT limited to shouts, §5.4). Before
that fix a non-shout whose smallest weighable dose was over its ceiling was damped out;
the after columns then read: over its ceiling 328 / 297 / 186 / 328, divergence
3,709 / 3,666 / 3,877 / 3,709, card materials kept (MIDDLEGAME) 51.0 / 67.4 / 78.0 /
82.6 %, Avant-Garde 51.1 / 67.3 / 77.7 / 82.2 %, Grandmaster 54.6 / 71.6 / 82.6 /
86.9 %. Limiting DAMP OUT to shouts did not bring card materials back: those rows are
held at their ceiling and then drop under the 0.05 g floor in settle (their DROP line
says the ceiling is under the smallest weighable dose), so the rows the bottle keeps
are the same to within 0.8 pt; it moved 66 more Middlegame formulas onto the
no-headroom exception (their carriers took the held excess). "Card materials kept"
counts the card's material rows (the joined accord) found in the bottle, over all
compiled formulas of a column; the before column counts only the 11,855 that compiled.
The loss against the before engine comes from the chess board itself (impact
weighting, pruned shouts, a ceiling on every row, and at AIR the 0.05 g floor on a
4 % concentrate), not from DAMP OUT.

Root causes:

1. **IFRA routing freezes the wrong rows.** `applyIfraCaps` freezes every member of a
   broken standard and hands the excess only to rows *outside* it. Bergamot carries a
   trace of citral, so it is frozen with a large headroom unused. Clove Bud (80 %
   eugenol) has no other heart row at all.
2. **The card's layer is not the row's layer.** A row lives in its material's kit layer.
   A top note whose materials are heart/base (Orris Root, Castoreum Tincture…) leaves
   the top empty.
3. **Drop redistribution is proportional**, so a dropped carrier's mass lands on the
   potent rows of its layer (the ×PROUST failure).
4. **Every part weighs the same.** Indole at 10 % of a note is 10 % of that note's mass.
5. **7 g and 10 g settle independently**, so the floor drops different rows.

## 3. Goals, non-goals, anti-goals

Goals (Phase 1)

- G1 No dead-ends: every reachable card compiles at every element and batch. A
  `FormulaInfeasible` is thrown only when a hard constraint genuinely cannot be met
  after every permitted repair (we expect none in the sweep; any that remain are named
  in the test and inspected).
- G2 Anti-mud: per-material compounding ceilings, a shout budget, one primary per
  acoustic register, a transparent-space floor, a two-material base.
- G3 Geometry chooses the regime (Grandmaster / Middlegame / Avant-Garde).
- G4 The 7 g and 10 g bottles of one accord hold the same materials.
- G5 Every repair is a line in "What shaped it".
- G6 The dossier never prints `0%` for a material that is in the bottle.

Non-goals

- New materials. (New *stocks* are in scope — see 5.0.)
- Rewriting `NOTE_MATERIALS`. It is author-approved (2026-11-27) and "the accord, as the
  card dreamed it" must stay literal. Impact scaling happens in the engine, so editing
  the stand-in ratios as the research suggests would damp them twice.
- IFRA 52nd Amendment migration, bench/colour-drift notes, exhibition hygiene.
- Rust kernels (`latent_collider.rs` included) and the kernel tab.

Anti-goals (a change that does any of these fails even if tests pass)

- Exceeding an IFRA Cat 4 limit (own or summed by standard), weighing under 0.05 g, a
  layer outside its band, strength outside ±0.5 pt, an overfilled vial.
- Dressing heuristics as measurement: impact weights, ceilings and templates are
  labelled *compounding heuristic (perfumery judgement)* in source and log. No odour
  units, ODT numbers, hours of longevity or sillage claims.
- A bottle that is mostly a stock formula. The card's materials keep their identity.
- Retail perfume names anywhere a visitor reads. Archetype names only (Neo-Chypre,
  Classical Amber, Aldehydic Floral, Green Leather, Solar Marine, Woody-Musk, Narcotic
  Floral, Sacred Resin).
- Faking a formula to fill a slot.

## 4. Approaches considered (Grandmaster regime)

| | What it does | Trade-off |
|---|---|---|
| A. Snap at α 0.80 (research) | Blend 80 % skeleton + 20 % damped card | Polished, but 15–25 % of bottles become one of eight stock formulas; the card barely matters; the dossier's "as the card dreamed it" stops describing the bottle |
| **B. Skeleton as template (chosen)** | Skeleton supplies the layer split, the per-tier mass budget per layer and the carrier choice; the card's own materials fill the tiers | Each bottle stays the visitor's; structure is borrowed, identity is not |
| C. Partial snap | Snap only skeleton materials the card already holds | Fragile: most cards share 1–3 materials with any skeleton |

Author chose **B** (2026-11-29).

## 5. Phase 1 design

### 5.0 Bench: the dilution ladder (author ruling 2026-11-29)

The author will make 1 % ethanol stocks of the six 10 %-only liquids (decanal,
galbanum_oil, cis_3_hexenol, floralozone, gamma_undecalactone, eugenol) and a 2 %
coumarin stock. `materials.js` gains `0.01` on those six and `0.02` on coumarin (57 → 64
bottles); each `stockBasis` says the stock is an author bench dilution, and coumarin's
cites the NIST ThermoML solubility already in its sources (≈ 2.2 % w/w at 5 °C) so 2 %
is under saturation at a cold bench. No other stock changes (ambrox/cashmeran 10 % need
a supplier CoA first). With these, a 0.05 g weighing at AIR 7 g is 0.18 % of
concentrate for the six liquids, under all six ceilings, so DAMP OUT (5.4) becomes rare
rather than routine (it can still fire for a muted secondary at 0.3 × ceiling, e.g.
indole at AIR). DAMP OUT is for shouts (T4/T5) only. Measured 2026-11-29 (1,584 cards,
Middlegame, salt 128): it fires in 114 of 1,584 AIR 7 g bottles (7.2 %) and in none at
WATER, EARTH or FIRE. A non-shout whose smallest weighable dose is over its ceiling
(common at AIR, where 0.05 g of a neat stock is 17.9 % of a 7 g concentrate) is not
damped out: it is held at its ceiling and drops under the floor in settle, and its
DROP line says its ceiling is under its smallest weighable dose.

### 5.1 New pure data: `src/terminal/scent/compoundingProfile.js`

- `IMPACT_PROFILES[materialId] = { tier: 1..5, impactWeight, softCapConcPct, register|null }`
  for all 38 kit materials, from research §1.3. Comment block: compounding heuristic.
  `register` for T4/T5 only: `green` (galbanum, cis-3-hexenol, methyl octine carbonate),
  `marine` (calone, floralozone), `narcotic` (indole, ylang, γ-undecalactone),
  `phenolic` (isobutyl quinoline, eugenol), `radiant` (decanal, citral, javanol).
  Cashmeran / evernyl are T4 with no register.
- `CARRIERS = { top: ['bergamot_oil'], heart: ['hedione', 'phenylethyl_alcohol'],
  base: ['iso_e_super', 'ethylene_brassylate', 'cedarwood_atlas_oil'] }` — the only rows
  the engine may add or route mass to.
- `GRANDMASTER_SKELETONS`: the eight research skeletons as `{ id, name, split,
  rows: [{ materialId, pct, role: 'spine'|'bridge'|'accent' }] }`.
- `REGIMES`: per-regime parameters (table in 5.3). Test: every kit id has a profile,
  every profile id is in the kit, every carrier is T1/T2 in its own layer, every skeleton
  sums to 100 and has its split inside the bands.

### 5.2 Geometry reaches the engine

- At crystallize, `LatentCollider` passes `geometry = { cosTheta, novelty, coherence,
  viability, vClass, path }` with the card; `buildBaseAccord` copies it to
  `baseAccord.geometry` (seal accepts any object; no envelope change).
- `cosTheta` used for the regime is the **sphere-feature cosine** (`parsed.sphereSim`,
  from `analyzeFullEdge`), which the collider computes the same way for every pair.
  Why not the research's four-metric rule: on domains 32–80 the collider sets
  coherence = cos θ, novelty = 1 − cos θ, viability ≡ 0.5, so "coherence ≥ 0.68 ∧ cos θ ≤
  0.78 ∧ novelty ≥ 0.35" can never hold; domains 0–31 come from WASM on a different,
  open-ended viability scale. The other three are kept in the sealed geometry and named
  in the ARCHITECTURE line, but they do not vote.
- `resolveArchitecture(geometry)`: two thresholds on cos θ, chosen from the measured
  distribution over all 3,240 unordered pairs so the shares land near Avant-Garde
  15–20 % (lowest cos θ), Grandmaster 15–25 % (the productive-tension band), Middlegame
  the rest (including near-identity collisions). Thresholds are constants; a test pins
  the shares. Missing or malformed geometry (every accord sealed before this branch) →
  MIDDLEGAME, logged as such.

### 5.3 Regime parameters (compounding heuristics)

| | Grandmaster | Middlegame | Avant-Garde |
|---|---|---|---|
| Ceiling factor on `softCapConcPct` | 1.0 | 1.0 | 1.0, one hero up to 2.0 |
| Non-hero T4/T5 | — | — | damped to 0.5 × ceiling |
| Max T4/T5 materials (total / per layer) | 4 / 2 | 3 / 2 | hero + 2 |
| Register rule | 1 primary + 1 muted (≤ 0.3 × ceiling) | same | hero's register: hero only |
| T1 transparent floor (% of concentrate) | 31 (24 if balsamic resinoids ≥ 20); the template's own T1 share is not a floor — Woody-Musk's 65.5 % would force a carrier-majority bottle (anti-goal) | 28 | 22 |
| Layer split | template split, clamped to bands | from the card (as today) | from the card |

Hero = the card's T4/T5 material with the largest raw parts (ties: first row).

### 5.4 Pipeline (formulaEngine.js stays pure; existing steps kept where named)

```
joinAccord
→ resolveArchitecture(baseAccord.geometry)                       [new]
→ aggregateWithImpact: parts / impactWeight                      [new, all regimes]
→ composeRegime: prune T4/T5 over the count/register rules       [new]
     (lowest damped parts pruned first, logged PRUNE);
     Grandmaster: pick template (affinity = Σ min(card share, skeleton share), ties by
     skeleton order), re-weight each layer's tiers to the template's tier budget; a tier
     the card lacks in a layer goes to that template's carriers (only CARRIERS)
→ fillEmptyLayers + base diversity: an empty layer gets its first carrier; a base with
     < 2 materials gets iso_e_super / cedarwood_atlas_oil  (SCAFFOLD)        [new]
→ projectToBands (or template split) → applySolTilt → applyChaos → neatGramsByRow
→ clampToCeilings: a T4/T5 row whose smallest weighable dose (0.05 g × weakest
     stock) exceeds its ceiling × factor leaves the bottle, logged DAMP OUT (only
     when its layer's carriers have room for all of its mass; otherwise DAMP holds
     it); each row ≤ ceiling × factor (% of concentrate); excess to the layer's
     carriers by headroom, and what no carrier has room for stays on the row (its
     DAMP line says "stays at … no carrier … has headroom"); then raise T1 to the
     floor by taking from the layer's non-carrier rows proportionally (never from a
     T4/T5 hero below its own dose)                 [new, logged DAMP OUT/DAMP/SPACE]
→ settle with two fixes:
     · IFRA routing: water-fill the excess onto rows of the same layer in order of
       headroom across every limit each row belongs to, carriers first, never onto
       T4/T5; a row in the same standard may take mass while that standard holds.
       No taker with headroom → add a carrier. Only if every carrier is bound too →
       FormulaInfeasible (named).
     · Drop routing: a dropped row's mass goes to the layer's carriers by parts
       (equally when none holds parts), never to T4/T5; layer emptied → carrier
       added. A non-shout held at a ceiling under its smallest weighable dose
       drops here; its DROP line says so.
     · After settle the ceilings are held again (holdCeilings: excess to carriers
       by headroom, re-settle, at most 4 rounds); what is still over then stays
       and is logged as staying.
→ roundWeighed → ifraStepDown → bandRepair → snapToNeatFloor (unchanged)
→ assemble
```

Batch lock (G4): `buildAccordFormula` compiles the 7 g batch first and hands the 10 g
compile its settled (pre-rounding) neat % of batch per row, with each row's ceiling
(canonical mode: `canonical`, `canonicalLog`, `canonicalBatchG`). The 10 g batch weighs
exactly those rows at those neat %, scaled to 10 g, through the same weighing steps
(round, IFRA step-down, band repair, snap if overfilled), so it holds the same
materials; a 10 g row weighs more than its 7 g twin, so the floor cannot drop it (if it
ever could, the compile names it as a broken lock rather than hiding it). The 10 g log
is the 7 g log up to its IFRA step-down lines, the 7 g SNAP lines included, then a
`BATCH 10.00 g · the 7.00 g bottle, scaled — the lines above describe the 7.00 g
weighing` line, then the 10 g batch's own SNAP / IFRA lines; it keeps the 7 g
architecture, drops and snaps. The handoff is compile-time only: `canonical` and
`canonicalLog` (full-precision neat % that carry the salt's /CHAOS drift) are stripped
before the formula is stored or sealed. If the 7 g batch is infeasible, the 10 g
compiles on its own.

### 5.5 Log ("What shaped it")

Existing invariant kept: one line each for ELEMENT, /SOL, /LUNAR, /CHAOS, in that order.
After them, new lines in pipeline order, plain words:

- `ARCHITECTURE GRANDMASTER · Neo-Chypre template · cos θ 0.58 (novelty 0.42 · coherence 0.58)`
  / `ARCHITECTURE MIDDLEGAME · geometry not sealed with this accord`
- `PRUNE Calone · a second marine voice — the register keeps Floralozone`
- `SCAFFOLD Bergamot carries the top — the card held no top material`
- `DAMP Indole held at 0.40% of concentrate (compounding ceiling) → excess to Hedione`
- `DAMP OUT Decanal · its smallest weighable dose is over its ceiling at AIR`
- `SPACE Hedione raised to keep 28% transparent space`
- `ROUTE IFRA Citral total held → excess to Bergamot`
- existing SNAP / IFRA step-down / DROP lines (DROP now names its heir)

### 5.6 Dossier

`dossier.js` (and the Markdown export): note-interpretation shares print `toFixed(0)`
at ≥ 5 %, one decimal under 5 %, two under 1 %, `<0.01%` below that. Never `0%` for a
non-zero share.

### 5.7 Tests (RED first)

1. **Coverage sweep** (`formulaChessboard.test.js`): the 1,584 reachable cards × 4
   elements × 2 batches × the three regimes (forced via geometry) → zero
   FormulaInfeasible; every formula holds bands, strength, floor, IFRA by standard, fill.
2. Named regressions: Clove Bud heart (eugenol), Lemon Verbena + Cardamom top at FIRE
   (citral standard), Orris Root as the only top note (empty top), Aldehydes + Calone
   top at AIR (all-T5 top), ×PROUST's six notes at WATER (no T5 over ceiling, T1 ≥ 28 %).
3. Anti-mud properties per regime: ceilings (hero ≤ 2×), T1 floor, ≤ 1 primary per
   register, T4/T5 counts, base ≥ 2 materials.
4. 7 g / 10 g identical material sets for every swept accord.
5. `resolveArchitecture`: thresholds, regime shares over all pairs, missing geometry →
   MIDDLEGAME; `buildBaseAccord` carries geometry; seal/open round-trips it.
6. Log honesty: every added, damped, pruned, routed or dropped row has its line.
7. Skeleton data sanity: each skeleton compiled as a literal accord (Middlegame off,
   damping off) at WATER/EARTH/FIRE × both batches: 0 drops, IFRA ok. If a research
   claim fails, we fix the data and record it here.
   Recorded: Aldehydic Floral dropped benzyl_acetate at WATER / 7 g (7.0 % x 0.70 g =
   0.049 g, under the 0.05 g floor on its neat-only stock); fixed by benzyl_acetate
   7.0 -> 7.2 and citronellol 7.5 -> 7.3 (heart total unchanged).
8. Dossier formatting: methyl octine carbonate at 0.37 % prints `0.37%`.
9. Existing suites stay green, updated only where they pin behaviour this design
   changes on purpose (log length, proportional redistribution); each such edit is
   named in its commit.

## 6. Phase 2 design — collider grid

Constraints: ids and array positions never change (`DOMAIN_SPHERE_MAP` is positional,
and sealed accords carry the domain pair by name). Hues of replaced nodes are kept so
card generation for every other pair is unchanged. Domains 0–31 are computed by the
Rust `latent_collider.rs`, which stays: their names stay as Rust has them; only their
sphere-node mapping (JS) may change. A test asserts every WASM-routed domain's JS name
equals its Rust name.

Block I rework is **sphere-map only** (author ruling 2026-11-29): the 16 Rust names
stay, only their sphere-node mappings change.

### 6.1 Necromantic purge (collider only)

- #65 `Necromantic Engine Synthesis` → **`Sokushinbutsu Entropic Stasis`** (`SOKU`),
  sphere node `sokushinbutsu` (already in the fish-scale cluster).
- Sphere mappings off `necromantic`: #15 RIFT → `gaia_feedback`; #17 Li → `redox`;
  #80 Pluto → `liminality` (name kept; Block VII preserved).
- A test: no collider domain maps to `necromantic` or `necro_engine`, no name contains
  "necro".

### 6.2 Block II — Mercury

`Mercury Phase Boundary` (#26) keeps its Rust name, which already matches the /MERCURY
planet (liquid at room temperature, crust ⇄ melt). Its sphere node moves from
`feigenbaum` (the /CHAOS cascade, unrelated) to `phase_diagram`. Block VII's ☿ stays.

### 6.3 Node changes (author-ruled 2026-11-29)

| id | now | becomes | sphere node | why |
|---|---|---|---|---|
| 4 MYCEL | Mycelial Network Topology | name kept (Rust) | `strangler` → `mycorrhizal` | mapping lied about the node |
| 11 BAUDRL | Baudrillard Simulacra | name kept (Rust) | `pragmatic` → `simulacra` | same |
| 13 SEMIO | Semiotic Code Collapse | name kept (Rust) | `soma_kernel` → `peirce_sign` | same |
| 32 KANT | Kantian Categorical Imperative | **Phenomenology of the Witness** | `phenomenal` | two Kants (V has the Sublime); the witness is the site's observer |
| 36 TOPOS | Grothendieck Topos Theory | **Hyperbolic Horizon Geometry** | `hyperbolic` | /ACCRETION's field |
| 38 BAYES | Bayesian Inference Engine | **Lattice Sieve Hardness** | `lattice_sieve` | /CRYPTOGRAPHY's ML-KEM / ML-DSA |
| 39 LORENZ | Lorenz Strange Attractor | **Ergodic Ocean Mixing** | `ergodic` | /LEDGER's advection ocean; /CHAOS already has FEIGEN |
| 43 CRISPR | CRISPR Gene Editing Cascade | **Volatility Ladder** | `volatility` | the board's top/heart/base physics |
| 44 MORPH | Morphogen Gradient Formation | **Photochemical Rest Drift** | `photochem` | /LUNAR's dark rest window |
| 53 SLLGE | Sillage Projection Model | **Negative Space Composition** | `negative_space` | the engine makes no sillage claims; negative space is what it builds |
| 54 TDA | Persistent Homology TDA | **Drydown Arc** | `drydown` | the bottle's evolution |
| 57 OMEGA | Omega Collider Integration | **Fragrance Intelligence** | `je_ne_sais_quoi` | the gap between a formula and how people perceive, remember and buy it; not `accord_theory`, which #52 already holds (identical vectors would collide at cos θ = 1) |
| 58 ARAPA | Arapaima Biological Armor | **Pirarucu Biological Armor** | `arapaima` (kept) | fish-scale anchor: the uncut armour |
| 60 PoPL | Plata o Plomo Logic Gate | **Narcos · Plata o Plomo** | `plata_plomo` (kept) | fish-scale anchor: the corruption dilemma |
| 65 NECRO | Necromantic Engine Synthesis | **Sokushinbutsu Entropic Stasis** | `necro_engine` → `sokushinbutsu` | fish-scale anchor: purity as stasis; necromantic purge |
| 67 MOIRÉ | Moiré Flat Band Emergence | **Levamisole Cut Exploit** | `moire_fsk` → `levamisole` | fish-scale anchor: the cut; Moiré duplicated Block I GRAPHN |
| 66 TYLER | Tyler Monarch Fight Club | unchanged for now — open | `tyler_monarch` | author may later move it to an unused fish-scale node (`pdw_filter`, `colemak_topo`); a name-only change, no engine impact |

Short labels for renamed nodes are the builder's call (unique, ≤ 6 chars, in the
existing style). No new sphere nodes: every target above already exists in
`nodeFeatures`, so the /CHAOS sphere is untouched.

Everything not listed is kept as is. Block VII is untouched apart from #80's sphere node.

### 6.4 Phase 2 tests

Names unique, shorts unique, ids contiguous 0–80, every sphere node exists in
`nodeFeatures`, WASM-name parity with Rust, no necromantic mapping, parity snapshot
updated deliberately, perfume cards for unchanged pairs unchanged.

## 7. Left to the builder

Exact cos θ thresholds (from the measured distribution), affinity formula details, the
order of carriers within a layer when several have headroom, and log wording within
the patterns above. Each is recorded in the plan when made.
