// /SCENT chess board: compounding profile (spec 2026-11-29 §5.1, §5.3).
//
// Every number in this file is a compounding heuristic (perfumery judgement),
// not a measured or cited chemistry value: impact tiers, impactWeight,
// softCapConcPct, registers, regime parameters and the eight skeletons.
// No odour units, thresholds, longevity or sillage claim is made or implied.
// The kit's chemistry (CAS, IFRA, solubility) stays in materials.js.
//
// tier         1 transparent / space, 2 body, 3 character, 4 shout (T4/T5 merged
//              under the lower number), see isShout().
// impactWeight how loud a part is: the engine divides raw parts by it.
// softCapConcPct  heuristic ceiling, % of concentrate (the IFRA ceilings in
//              materials.js still bind separately and are never loosened).
// register     T4 rows only: the sensory family two shouts must not share.
//
// Source: the author-supplied compounding research, §1.3 (tiers, impactWeight,
// soft caps; ambrox pinned tier 2 / 2.5 and floralozone tier 4 / 14 by ruling,
// "T4/T5" rows take the lower number) and §2 (skeletons).
//
// Pure data: no React, DOM, GL, WASM or WebCrypto.

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

const p = (tier, impactWeight, softCapConcPct, register = null) => ({ tier, impactWeight, softCapConcPct, register });

export const IMPACT_PROFILES = deepFreeze({
  hedione: p(1, 1, 35),
  iso_e_super: p(1, 1, 30),
  ethylene_brassylate: p(1, 1, 20),
  habanolide: p(1, 1, 18),
  bergamot_oil: p(2, 2, 25),
  phenylethyl_alcohol: p(2, 2, 18),
  citronellol: p(2, 2, 14),
  hydroxycitronellal: p(2, 2, 8.4),
  benzyl_acetate: p(2, 2, 14),
  cedarwood_atlas_oil: p(2, 2, 16),
  olibanum_oil: p(2, 2, 18),
  benzoin_siam_resinoid: p(2, 2, 18),
  ambrox: p(2, 2.5, 12),
  petitgrain_bigarade_oil: p(3, 4, 12),
  black_pepper_oil: p(3, 4, 9),
  cardamom_oil: p(3, 4, 7),
  geraniol: p(3, 4, 9),
  beta_ionone: p(3, 4, 12),
  patchouli_oil: p(3, 4, 14),
  vetiver_oil: p(3, 4, 14),
  labdanum_resinoid: p(3, 4, 16),
  coumarin: p(3, 4, 6),
  vanillin: p(3, 4, 8),
  cashmeran: p(4, 7, 4.5),
  evernyl: p(4, 8, 6.5),
  ylang_ylang_oil: p(4, 8, 2.9, 'narcotic'),
  eugenol: p(4, 9, 1.8, 'phenolic'),
  citral: p(4, 10, 1.5, 'radiant'),
  floralozone: p(4, 14, 1.5, 'marine'),
  calone: p(5, 16, 1.2, 'marine'),
  galbanum_oil: p(5, 16, 1.2, 'green'),
  gamma_undecalactone: p(5, 16, 2, 'narcotic'),
  javanol: p(5, 20, 1.8, 'radiant'),
  cis_3_hexenol: p(5, 24, 0.9, 'green'),
  decanal: p(5, 25, 1, 'radiant'),
  indole: p(5, 30, 0.5, 'narcotic'),
  isobutyl_quinoline: p(5, 30, 0.6, 'phenolic'),
  methyl_octine_carbonate: p(5, 40, 0.04, 'green'),
});

// The only rows the engine may add or route mass to. All tier 1 or 2.
export const CARRIERS = deepFreeze({
  top: ['bergamot_oil'],
  heart: ['hedione', 'phenylethyl_alcohol'],
  base: ['iso_e_super', 'ethylene_brassylate', 'cedarwood_atlas_oil'],
});

export const isShout = (materialId) => (IMPACT_PROFILES[materialId]?.tier ?? 0) >= 4;

// Spec §5.3. maxShout counts T4/T5 rows in total, maxShoutPerLayer per layer.
export const REGIMES = deepFreeze({
  GRANDMASTER: {
    id: 'GRANDMASTER', maxShout: 4, maxShoutPerLayer: 2, heroFactor: 1, nonHeroFactor: 1,
    mutedFactor: 0.3, t1Floor: 31, t1FloorBalsamic: 24,
    // template rescale (chess board Task 4): in a layer where the template asks
    // for carriers the card lacks, the card's own groups still hold at least
    // this share of the layer (compounding heuristic, perfumery judgement)
    cardLayerFloor: 0.5,
  },
  MIDDLEGAME: {
    id: 'MIDDLEGAME', maxShout: 3, maxShoutPerLayer: 2, heroFactor: 1, nonHeroFactor: 1,
    mutedFactor: 0.3, t1Floor: 28,
  },
  // hero + 2 others
  AVANT_GARDE: {
    id: 'AVANT_GARDE', maxShout: 3, maxShoutPerLayer: 2, heroFactor: 2, nonHeroFactor: 0.5,
    mutedFactor: 0.3, t1Floor: 22,
  },
});

// Filled in Task 2 from the measured cos-theta distribution.
// Regime thresholds on the collision's sphere cosine (compounding heuristic
// (perfumery judgement)): low cosine = the two domains disagree = avant-garde.
// Measured over all 3,240 unordered domain pairs (sphereCosine, 16-D), re-measured
// after Tasks 7-8 (Mercury onto phase_diagram, Block I off necromantic, Blocks III-V remapped):
//   min 0.361 · p15 0.553 · p18 0.572 · p20 0.586 · p36 0.661 · p38 0.666 · p40 0.673 · max 1
// avantBelow ~ 18th percentile, grandmasterBelow ~ 38th percentile, 3 dp.
// Resulting shares (printed): AVANT_GARDE 582 pairs = 17.96 %, GRANDMASTER 646 = 19.94 %, MIDDLEGAME 2012 = 62.10 %.
export const REGIME_COS = deepFreeze({ avantBelow: 0.572, grandmasterBelow: 0.666 });

// Eight archetype skeletons, transcribed from the author-supplied research §2
// (compounding heuristic, perfumery judgement; archetype names only).
// pct is % of concentrate; each row sits in its kit layer; roles mark what the
// row does for the architecture: spine (carries it), bridge (joins layers),
// accent (a small shout).
const row = (materialId, pct, role) => ({ materialId, pct, role });

export const GRANDMASTER_SKELETONS = deepFreeze([
  {
    id: 'neo_chypre', name: 'Neo-Chypre', split: { top: 22, heart: 33, base: 45 },
    rows: [
      row('bergamot_oil', 21.3, 'spine'),
      row('patchouli_oil', 8.5, 'spine'),
      row('labdanum_resinoid', 7.5, 'spine'),
      row('evernyl', 3.5, 'spine'),
      row('iso_e_super', 17.5, 'bridge'),
      row('hedione', 16.0, 'bridge'),
      row('phenylethyl_alcohol', 8.0, 'bridge'),
      row('citronellol', 8.0, 'bridge'),
      row('ethylene_brassylate', 7.5, 'bridge'),
      row('gamma_undecalactone', 1.0, 'accent'),
      row('galbanum_oil', 0.7, 'accent'),
      row('javanol', 0.5, 'accent'),
    ],
  },
  {
    id: 'classical_amber', name: 'Classical Amber', split: { top: 18, heart: 32, base: 50 },
    rows: [
      row('bergamot_oil', 18.0, 'spine'),
      row('labdanum_resinoid', 13.5, 'spine'),
      row('benzoin_siam_resinoid', 10.5, 'spine'),
      row('vanillin', 4.5, 'spine'),
      row('coumarin', 4.0, 'spine'),
      row('hedione', 14.5, 'bridge'),
      row('iso_e_super', 10.0, 'bridge'),
      row('phenylethyl_alcohol', 7.5, 'bridge'),
      row('beta_ionone', 7.5, 'bridge'),
      row('patchouli_oil', 7.5, 'bridge'),
      row('ylang_ylang_oil', 1.7, 'accent'),
      row('eugenol', 0.8, 'accent'),
    ],
  },
  {
    id: 'aldehydic_floral', name: 'Aldehydic Floral', split: { top: 19, heart: 38, base: 43 },
    rows: [
      row('decanal', 0.7, 'spine'),
      row('bergamot_oil', 18.3, 'spine'),
      row('phenylethyl_alcohol', 7.5, 'spine'),
      row('citronellol', 7.3, 'spine'),
      row('benzyl_acetate', 7.2, 'spine'),
      row('ylang_ylang_oil', 2.2, 'spine'),
      row('iso_e_super', 15.5, 'bridge'),
      row('hedione', 13.5, 'bridge'),
      row('ethylene_brassylate', 10.5, 'bridge'),
      row('habanolide', 8.5, 'bridge'),
      row('vetiver_oil', 5.0, 'bridge'),
      row('vanillin', 2.5, 'accent'),
      row('javanol', 1.0, 'accent'),
      row('indole', 0.3, 'accent'),
    ],
  },
  {
    id: 'green_leather', name: 'Green Leather', split: { top: 20, heart: 32, base: 48 },
    rows: [
      row('isobutyl_quinoline', 0.405, 'spine'),
      row('galbanum_oil', 0.80, 'spine'),
      row('vetiver_oil', 8.5, 'spine'),
      row('evernyl', 4.6, 'spine'),
      row('labdanum_resinoid', 7.5, 'spine'),
      row('bergamot_oil', 18.46, 'bridge'),
      row('iso_e_super', 16.5, 'bridge'),
      row('hedione', 15.0, 'bridge'),
      row('cedarwood_atlas_oil', 10.5, 'bridge'),
      row('beta_ionone', 9.5, 'bridge'),
      row('phenylethyl_alcohol', 7.5, 'bridge'),
      row('cis_3_hexenol', 0.70, 'accent'),
      row('methyl_octine_carbonate', 0.035, 'accent'),
    ],
  },
  {
    id: 'solar_marine', name: 'Solar Marine', split: { top: 23, heart: 36, base: 41 },
    rows: [
      row('hedione', 23.0, 'spine'),
      row('bergamot_oil', 21.3, 'spine'),
      row('ambrox', 8.0, 'spine'),
      row('calone', 0.6, 'spine'),
      row('iso_e_super', 16.0, 'bridge'),
      row('habanolide', 10.0, 'bridge'),
      row('hydroxycitronellal', 7.5, 'bridge'),
      row('cedarwood_atlas_oil', 6.6, 'bridge'),
      row('phenylethyl_alcohol', 5.5, 'bridge'),
      row('floralozone', 0.8, 'accent'),
      row('cashmeran', 0.4, 'accent'),
      row('citral', 0.3, 'accent'),
    ],
  },
  {
    id: 'woody_musk', name: 'Woody-Musk', split: { top: 16, heart: 32, base: 52 },
    rows: [
      row('hedione', 24.5, 'spine'),
      row('iso_e_super', 22.0, 'spine'),
      row('habanolide', 10.5, 'spine'),
      row('ethylene_brassylate', 8.5, 'spine'),
      row('ambrox', 7.5, 'spine'),
      row('bergamot_oil', 16.0, 'bridge'),
      row('beta_ionone', 7.5, 'bridge'),
      row('cedarwood_atlas_oil', 2.7, 'bridge'),
      row('javanol', 0.5, 'accent'),
      row('cashmeran', 0.3, 'accent'),
    ],
  },
  {
    id: 'narcotic_floral', name: 'Narcotic Floral', split: { top: 17, heart: 39, base: 44 },
    rows: [
      row('benzyl_acetate', 10.0, 'spine'),
      row('phenylethyl_alcohol', 8.0, 'spine'),
      row('ylang_ylang_oil', 2.4, 'spine'),
      row('gamma_undecalactone', 1.4, 'spine'),
      row('indole', 0.4, 'spine'),
      row('hedione', 16.0, 'bridge'),
      row('iso_e_super', 14.0, 'bridge'),
      row('benzoin_siam_resinoid', 10.0, 'bridge'),
      row('bergamot_oil', 9.5, 'bridge'),
      row('labdanum_resinoid', 8.0, 'bridge'),
      row('ethylene_brassylate', 7.5, 'bridge'),
      row('petitgrain_bigarade_oil', 7.5, 'bridge'),
      row('vanillin', 3.5, 'accent'),
      row('javanol', 1.0, 'accent'),
      row('eugenol', 0.8, 'accent'),
    ],
  },
  {
    id: 'sacred_resin', name: 'Sacred Resin', split: { top: 19, heart: 30, base: 51 },
    rows: [
      row('olibanum_oil', 14.5, 'spine'),
      row('cedarwood_atlas_oil', 9.5, 'spine'),
      row('labdanum_resinoid', 7.5, 'spine'),
      row('black_pepper_oil', 7.5, 'spine'),
      row('vetiver_oil', 5.4, 'spine'),
      row('hedione', 17.5, 'bridge'),
      row('iso_e_super', 13.5, 'bridge'),
      row('bergamot_oil', 11.5, 'bridge'),
      row('beta_ionone', 8.0, 'bridge'),
      row('phenylethyl_alcohol', 4.5, 'bridge'),
      row('vanillin', 0.4, 'accent'),
      row('isobutyl_quinoline', 0.2, 'accent'),
    ],
  },
]);
