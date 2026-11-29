import { describe, it, expect } from 'vitest';
import { yearOf } from '../../sol/delayStack';
import { CORE_PHOTON_YEARS } from '../../sol/solPhysics';
import { compileKernel, ELEMENT_MAP, countFilledHouses } from '../compileKernel';

const FULL_SPINE = {
  trend: { label: 'degrowth', velocity: 0.9, volume: 1200 },
  council: { pair: ['ELINOR OSTROM', 'NORBERT WIENER'],
             directive: 'You are synthesizing OSTROM × WIENER inside a post-capitalist structural frame.',
             trajectory: 'FOUNDATION', paradoxCount: 3 },
  phase: 'SMOKE DISSOLUTION',
  element: 'FIRE',
};

const FULL_PERIPHERY = {
  ciphers: { sealed: 1, verifies: 2, unlocks: 1 },
  transmissions: { count: 4, ledgerDepth: 2, lastKernel: 'FSF-12.1.0' },
  essences: { collisions: 2, crystallized: 1, polarity: 'RADIANT' },
  lunarRead: { phase: 'Waxing Gibbous', illum: 0.82 },
  houses: { ecocide: 1, ledger: null, privacy: 3, surveillance: null },
  art: { resonances: 1, lastSim: 0.83, bifurcations: 14, chimeras: 1,
         lastR: 3.72, lyapunov: 0.021, regime: 'CHAOS' },
  ecocideSim: { phase: 'COLLAPSE', rift: 0.72 },
  ledgerVerdict: 'REJECTED',
};

const ENGINE = {
  regime: 'ARMOR_DENSE_CHAOS', integrity: 87.5, lyapunov: 0.42, axiomsActive: 7,
  inSanctuary: false, armorDensity: 1.61, layers: 12, burnStatus: 'POST-WINDOW',
};

const OPTS = { compiledAt: '2026-07-09T12:00:00.000Z' };

describe('compileKernel', () => {
  it('is deterministic: same inputs → identical source and hash', async () => {
    const a = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    const b = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(a.source).toBe(b.source);
    expect(a.hash).toBe(b.hash);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('different element → different hash', async () => {
    const a = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    const b = await compileKernel({ ...FULL_SPINE, element: 'WATER' }, FULL_PERIPHERY, ENGINE, OPTS);
    expect(a.hash).not.toBe(b.hash);
  });

  it('header carries name, fork version, build hash prefix, and the axiom', async () => {
    const { source, hash } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(source).toContain('KERNEL OF QUINTESSENCE :: FORK OF FISH SCALE 11.2 :: BUILD 0x' + hash.slice(0, 8).toUpperCase());
    expect(source).toContain('THIS IS A SEALED VIAL. CARRY IT OUT.');
    expect(source).toContain('Theory that cannot be compiled does not yet exist as knowledge.');
  });

  it('maps all four elements to daemon state and atom role (spec §3.2)', () => {
    expect(ELEMENT_MAP.FIRE).toEqual({ atom: 'Boson', daemon: 'TheDevil' });
    expect(ELEMENT_MAP.AIR).toEqual({ atom: 'Boson', daemon: 'TheDevil' });
    expect(ELEMENT_MAP.EARTH).toEqual({ atom: 'Fermion', daemon: 'TheMask' });
    expect(ELEMENT_MAP.WATER).toEqual({ atom: 'Fermion', daemon: 'TheMask' });
  });

  it('compiles dryness from the phase and embeds the directive', async () => {
    const { source } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(source).toContain('dryness_coefficient: 85'); // SMOKE DISSOLUTION
    expect(source).toContain('post-capitalist structural frame');
  });

  it('bpm >= 160 → Plata; the verdict keys off trend velocity via r', async () => {
    const hot = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);      // v=0.9 → r=3.88 → bpm>160
    expect(hot.meta.verdict).toBe('PLATA');
    expect(hot.source).toContain('PlataOPlomo::Plata');
    const cold = await compileKernel(
      { ...FULL_SPINE, trend: { label: 'stasis', velocity: 0.0 } },
      FULL_PERIPHERY, ENGINE, OPTS);                                                // v=0 → r=2.8 → bpm<160
    expect(cold.meta.verdict).toBe('PLOMO');
    expect(cold.source).toContain('PlataOPlomo::Plomo');
  });

  it('empty houses compile as None with the witness comment', async () => {
    const bare = { ciphers: null, transmissions: null, essences: null, lunarRead: null,
                   houses: { ecocide: null, ledger: null, privacy: null, surveillance: null },
                   art: null, ecocideSim: null, ledgerVerdict: null };
    const { source } = await compileKernel(FULL_SPINE, bare, ENGINE, OPTS);
    expect(source).toContain('HOUSE EMPTY — never witnessed');
    expect(source).toContain('ciphers: None');
    expect(source).toContain('house_chaos: None');
    expect(source).toContain('TRANSIT UNREAD — the clock was never wound');
    expect(source).toContain('AtomicU64::new(0)');
  });

  it('engine offline compiles the offline block, still verdicts via JS fallback', async () => {
    const { source, meta } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, null, OPTS);
    expect(source).toContain('ENGINE OFFLINE — constants unwitnessed');
    expect(meta.verdict).toBe('PLATA'); // bpm fallback still resolves
  });

  it('inherits the panic handler verbatim', async () => {
    const { source } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(source).toContain('#[panic_handler]');
    expect(source).toContain('core::hint::spin_loop()');
  });

  it('every faculty tag appears in the artifact (registry spec §4)', async () => {
    const { source } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    const TAGS = [
      'LITERATURE & PHILOLOGY', 'PHILOSOPHY', 'AESTHETICS', 'HISTORY', 'RELIGIOUS STUDIES',
      'SEMIOTICS', 'PSYCHOLOGY', 'SOCIOLOGY', 'ANTHROPOLOGY', 'LINGUISTICS', 'ECONOMICS',
      'ASTRONOMY ⇄ ASTROLOGY', 'CHEMISTRY ⇄ ALCHEMY', 'COGNITIVE SCIENCE ⇄ MYTHOLOGY', 'LINGUISTICS ⇄ HERMETICS',
    ];
    for (const tag of TAGS) expect(source, tag).toContain(`⟨${tag}⟩`);
  });

  it('engine_witness stays unlensed — computed, not narrated (registry spec §4)', async () => {
    const { source } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    const start = source.indexOf('mod engine_witness');
    const end = source.indexOf('THE PERIPHERAL WITNESS');
    expect(start).toBeGreaterThan(-1);
    expect(source.slice(start, end)).not.toContain('⟨');
  });

  it('multi-slot owners emit one grouped lens line (HISTORY, SOCIOLOGY)', async () => {
    const { source } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(source.match(/⟨HISTORY⟩/g)).toHaveLength(1);
    expect(source.match(/⟨SOCIOLOGY⟩/g)).toHaveLength(1);
  });

  it('deep periphery: house_chaos compiles all three states (spec §5.2 + chaos spec §3)', async () => {
    const a = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(a.source).toContain('house_chaos: Some("chimera fused ×1 · 14 bifurcations · resonance 0.83 · sphere r 3.72 λ +0.021 CHAOS")');
    const visitsOnly = { ...FULL_PERIPHERY, art: { visits: 2 } };
    const b = await compileKernel(FULL_SPINE, visitsOnly, ENGINE, OPTS);
    expect(b.source).toContain('house_chaos: Some("entered 2× · the sphere untouched")');
    const never = { ...FULL_PERIPHERY, art: null };
    const c = await compileKernel(FULL_SPINE, never, ENGINE, OPTS);
    expect(c.source).toContain('house_chaos: None');
  });

  it('twin cascade: Δr line compares sphere r against the trend-driven engine r (chaos spec §3)', async () => {
    // trendToPressure(0.9) = 2.8 + 1.2·0.9 = 3.88 · sphere r 3.72 → trailed by 0.16
    const trailed = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(trailed.source).toContain('the sphere trailed the world by Δr 0.16');

    const ahead = await compileKernel(FULL_SPINE,
      { ...FULL_PERIPHERY, art: { ...FULL_PERIPHERY.art, lastR: 3.95 } }, ENGINE, OPTS);
    expect(ahead.source).toContain('the sphere ran ahead of the world by Δr +0.07');

    // sphere never phase-witnessed → the absence is named
    const silent = await compileKernel(FULL_SPINE,
      { ...FULL_PERIPHERY, art: { resonances: 1, lastSim: 0.83, bifurcations: 14, chimeras: 1,
                                  lastR: null, lyapunov: null, regime: null } }, ENGINE, OPTS);
    expect(silent.source).toContain('the twin cascade never spoke');
  });

  it('deep periphery: ledger and ecocide houses carry their testimony', async () => {
    const { source } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(source).toContain('house_ledger: Some("verdict REJECTED")'); // verdict alone fills the house
    expect(source).toContain('house_ecocide: Some("entered 1× · phase COLLAPSE · metabolic rift 0.72")');
  });
});

describe('THE LINKER (spec 2026-07-17)', () => {
  const CORPUS_PERIPHERY = { ...FULL_PERIPHERY, corpus: {
    linked: ['BOSONIC-KERNEL-3.0.0', 'SURVEILLANCE-TRACKER'],
    consulted: ['SOMA-KERNEL-5.5.0'],
    total: 43,
  } };

  it('renders linked crates with doctrine comments and the corpus header', async () => {
    const { source } = await compileKernel(FULL_SPINE, CORPUS_PERIPHERY, ENGINE, OPTS);
    expect(source).toContain('**THE LINKER**');
    expect(source).toContain('TARGET 0: nt_success · fixed at eighteen · ships without documentation.');
    expect(source).toContain('corpus: 43 documented divergences from TARGET 0 · linked 2 · consulted 1');
    expect(source).toContain('extern crate bosonic_kernel_3_0_0;');
    expect(source).toContain('trust is a condensate');
    expect(source).toContain('extern crate surveillance_tracker;');
    expect(source).toContain('// consulted, never linked: SOMA-KERNEL-5.5.0');
    expect(source).toContain('⟨SOCIOLOGY ⇄ ECONOMICS⟩');
  });

  it('TARGET_LINKED is None in every variant', async () => {
    const withCorpus = await compileKernel(FULL_SPINE, CORPUS_PERIPHERY, ENGINE, OPTS);
    const without    = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    for (const { source } of [withCorpus, without])
      expect(source).toContain("const TARGET_LINKED: Option<&'static str> = None; // nt_success — NEVER LINKED HERE");
  });

  it('no corpus → the archive-unentered render', async () => {
    const { source } = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(source).toContain('THE ARCHIVE UNENTERED');
    expect(source).toContain('and this artifact is already not it');
    expect(source).not.toContain('extern crate');
  });

  it('annotates DEPRECATED and lore builds', async () => {
    const p = { ...FULL_PERIPHERY, corpus: {
      linked: ['SOMA-4.4-GENESIS-DEC2025', 'ROSSIGNOL-ANDALIB-5.5.5.5'],
      consulted: [], total: 43 } };
    const { source } = await compileKernel(FULL_SPINE, p, ENGINE, OPTS);
    expect(source).toContain('DEPRECATED — a divergence later abandoned');
    expect(source).toContain('genome chapter — ancestry, not divergence');
  });

  it('caps extern lines at 7 with an overflow comment', async () => {
    const nine = ['ATMOSPHERIC-SIM-KERNEL-3.0.0', 'BIODIVERSITY-PROMPT-1.0.1',
      'BOSONIC-KERNEL-3.0.0', 'CEEI-SIM-KERNEL-1.0.0', 'CHRONOS-KERNEL-2.1.0',
      'COMPANION-KERNEL-2.0.0', 'DALY-SIM-KERNEL-1.0.0',
      'DISSIPATIVE-SOVEREIGNTY-KERNEL-5.0.0', 'EMPATHY-KERNEL-2.0.0'];
    const p = { ...FULL_PERIPHERY, corpus: { linked: nine, consulted: [], total: 43 } };
    const { source } = await compileKernel(FULL_SPINE, p, ENGINE, OPTS);
    expect((source.match(/extern crate /g) || []).length).toBe(7);
    expect(source).toContain('// +2 more linked');
  });

  it('unmatched ids fall back to the undoctrined gloss', async () => {
    const p = { ...FULL_PERIPHERY, corpus: { linked: ['SCALE94-ENCYCLOPEDIA'], consulted: [], total: 43 } };
    const { source } = await compileKernel(FULL_SPINE, p, ENGINE, OPTS);
    expect(source).toContain('undoctrined · the divergence is its own gloss');
  });

  it('deterministic with corpus present', async () => {
    const a = await compileKernel(FULL_SPINE, CORPUS_PERIPHERY, ENGINE, OPTS);
    const b = await compileKernel(FULL_SPINE, CORPUS_PERIPHERY, ENGINE, OPTS);
    expect(a.source).toBe(b.source);
    expect(a.hash).toBe(b.hash);
  });
});

// /SOL joins the Altar as an optional witness (sol spec §11).
describe('compileKernel — house_sol and sol_telemetry', () => {
  const L = 1763380800000;            // a launch, ms epoch
  const FLYING_UNREAD = {
    inFlight: [{ launchedAt: L, arrivalAt: L + 63360000, energyErg: 5e32, origin: 'hand', mercuryPassed: false, orientation: null }],
    landings: [], lastReleaseErg: 5e32,
  };

  it('null sol: empty house and an unwitnessed telemetry module', async () => {
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol: null }, ENGINE, OPTS);
    expect(source).toContain('    // HOUSE EMPTY — never witnessed\n    house_sol: None,');
    expect(source).toContain('mod sol_telemetry { /* never witnessed */ }');
    expect(source).toContain('    house_sol: Option<&\'static str>,');
  });

  it('entered only: the star untouched', async () => {
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol: { visits: 3 } }, ENGINE, OPTS);
    expect(source).toContain('house_sol: Some("entered 3× · the star untouched"),');
    expect(source).toContain('mod sol_telemetry { /* entered 3×, nothing left the star */ }');
  });

  it('an unread cloud compiles orientation None and leaks no direction anywhere', async () => {
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol: FLYING_UNREAD }, ENGINE, OPTS);
    expect(source).toContain("struct SolCloud { launched: u64, arrives: u64, erg: f64, origin: &'static str, crossed_mercury: bool, orientation: Option<&'static str>, fate: Option<&'static str>, nt: Option<i32>, neutrinos: Option<&'static str>, xray: Option<&'static str>, protons: Option<&'static str>, core_light_year: i64 }");
    expect(source).toContain('const SOL_TELEMETRY: &[SolCloud] = &[');
    expect(source).toContain(`SolCloud { launched: ${L}, arrives: ${L + 63360000}, erg: 5.00e32, origin: "hand", crossed_mercury: false, orientation: None, fate: None, nt: None, neutrinos: None, xray: None, protons: None, core_light_year: ${yearOf(L) + CORE_PHOTON_YEARS} },`);
    expect(source).toContain('house_sol: Some("1 in flight · last release 5.0e32 erg"),');
    expect(source).not.toMatch(/southward|northward/);
  });

  it('landings: coupled with nT, passed without, past Mercury', async () => {
    const sol = {
      inFlight: [{ ...FLYING_UNREAD.inFlight[0], mercuryPassed: true, orientation: 'southward' }],
      landings: [
        { launchedAt: L - 9e7, arrivedAt: L - 2e7, energyErg: 2e31, origin: 'star', orientation: 'southward', fate: 'coupled', nT: -850.2 },
        { launchedAt: L - 8e7, arrivedAt: L - 1e7, energyErg: 1e30, origin: 'hand', orientation: 'northward', fate: 'passed', nT: null },
        { launchedAt: L - 7e7, arrivedAt: L - 5e6, energyErg: 1e31, origin: 'hand', orientation: 'southward', fate: 'unwitnessed', nT: -400 },
      ],
      lastReleaseErg: 5e32,
    };
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol }, ENGINE, OPTS);
    expect(source).toContain('crossed_mercury: true, orientation: Some("southward"), fate: None, nt: None, ');
    expect(source).toContain('fate: Some("coupled"), nt: Some(-850), ');
    expect(source).toContain('fate: Some("passed"), nt: None, ');
    expect(source).toContain('fate: Some("unwitnessed"), nt: Some(-400), ');
    expect(source).toContain('house_sol: Some("1 in flight · 1 coupled · 1 passed · 1 unwitnessed · last release 5.0e32 erg"),');
    // in flight first, then landings
    expect(source.indexOf('fate: None')).toBeLessThan(source.indexOf('fate: Some("coupled")'));
  });

  it('messenger readings compile as Some once present', async () => {
    const sol = { ...FLYING_UNREAD, inFlight: [{ ...FLYING_UNREAD.inFlight[0], neutrinos: 'undetected', xray: 'X45', protons: 'S5' }] };
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol }, ENGINE, OPTS);
    expect(source).toContain('nt: None, neutrinos: Some("undetected"), xray: Some("X45"), protons: Some("S5"), core_light_year: ');
  });

  it('forge: He delivered, C/O dated, AU None, and the house line', async () => {
    const forge = { H: 7.82e10, He: 7.76e10, heOwed: 0, C: 8.55e11, O: 1.16e12, cYear: 7590002026, oYear: 7700002026, any: true };
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol: { ...FLYING_UNREAD, forge } }, ENGINE, OPTS);
    expect(source).toContain("struct Offering { symbol: &'static str, z: u8, kg: f64, delivered: bool, year: Option<i64> }");
    expect(source).toContain('    Offering { symbol: "He", z: 2, kg: 7.76e10, delivered: true, year: None },');
    expect(source).toContain('    Offering { symbol: "C", z: 6, kg: 8.55e11, delivered: false, year: Some(7590002026) },');
    expect(source).toContain('    Offering { symbol: "O", z: 8, kg: 1.16e12, delivered: false, year: Some(7700002026) },');
    expect(source).toContain('const AU: Option<Offering> = None;');
    expect(source).not.toMatch(/AU: Option<Offering> = None;[ \t]*\/\//);   // same line only
    expect(source).toContain('house_sol: Some("1 in flight · last release 5.0e32 erg · He 7.8e10 kg delivered · C, O dated 7.59 Gyr"),');
  });
  it('helium still owed compiles delivered: false and the house says owed', async () => {
    const forge = { H: 0, He: 0, heOwed: 7.76e10, C: 8.55e11, O: 1.16e12, cYear: 7590002026, oYear: 7700002026, any: true };
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol: { ...FLYING_UNREAD, forge } }, ENGINE, OPTS);
    expect(source).toContain('Offering { symbol: "He", z: 2, kg: 7.76e10, delivered: false, year: None },');
    expect(source).toContain('· He owed · C, O dated 7.59 Gyr');
  });
  it('visits-only compiles no forge and no AU', async () => {
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol: { visits: 3 } }, ENGINE, OPTS);
    expect(source).not.toContain('SOL_FORGE');
    expect(source).not.toContain('const AU');
  });
  it('null sol compiles no forge and no AU', async () => {
    const { source } = await compileKernel(FULL_SPINE, { ...FULL_PERIPHERY, sol: null }, ENGINE, OPTS);
    expect(source).not.toContain('SOL_FORGE');
    expect(source).not.toContain('const AU');
  });

  it('sol fills one more house', () => {
    expect(countFilledHouses({ ...FULL_PERIPHERY, sol: { visits: 1 } }))
      .toBe(countFilledHouses({ ...FULL_PERIPHERY, sol: null }) + 1);
    expect(countFilledHouses({ ...FULL_PERIPHERY })).toBe(countFilledHouses({ ...FULL_PERIPHERY, sol: null }));
  });

  it('stays deterministic with sol present', async () => {
    const p = { ...FULL_PERIPHERY, sol: FLYING_UNREAD };
    const a = await compileKernel(FULL_SPINE, p, ENGINE, OPTS);
    const b = await compileKernel(FULL_SPINE, p, ENGINE, OPTS);
    expect(a.source).toBe(b.source);
    expect(a.hash).toBe(b.hash);
  });
});

// ── scent-aether P3: the opened accord enters the compile ───────────────────
import { createHash } from 'node:crypto';
import { REAL_ACCORD, RAMP_SALT, ENVELOPE_META } from '../../scent/__tests__/accordFixture';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const ACCORD = () => ({ baseAccord: REAL_ACCORD, salt: RAMP_SALT(), envelopeMeta: ENVELOPE_META });

describe('compileKernel · the fifth (scent-aether P3)', () => {
  // Review Focus 2: literals captured on a91399dd+def0cc1f, before P3 touched compileKernel.
  it('no accord → source, hash and meta byte-identical to before P3', async () => {
    const on = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(sha(on.source)).toBe('fce17d546486e08f2cd77adc96649cd3b2594fa65506ea1fd3910d6e557d0d29');
    expect(on.hash).toBe('ebf162d8568de1556a6b8bb14276241c46c78ebd40a69a1c6b18ff893cdc00ea');
    expect(JSON.stringify(on.meta)).toBe('{"compiledAt":"2026-07-09T12:00:00.000Z","verdict":"PLATA","bpm":174,"r":3.88,"dryness":85,"element":"FIRE","daemon":"TheDevil","atom":"Boson","engineOnline":true}');
    expect(Object.keys(on)).toEqual(['source', 'hash', 'meta']);
    const off = await compileKernel(FULL_SPINE, FULL_PERIPHERY, null, OPTS);
    expect(sha(off.source)).toBe('4e045a7fde945202b2218076dcc9eef794d47976720be181c2124ac3a9a0ca4c');
    expect(off.hash).toBe('299087fcb21002c6f9c4f4d3ae539795d921ab3eccee19247b8c95a5399b7210');
  });

  // Review Focus 1
  it('the hash and meta are accord-blind', async () => {
    const plain = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    const withAccord = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, { ...OPTS, accord: ACCORD() });
    expect(withAccord.hash).toBe(plain.hash);
    expect(withAccord.meta).toEqual(plain.meta);
  });

  it('the artifact gains a two-batch formula built from the spine element, phase and periphery', async () => {
    const a = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, { ...OPTS, accord: ACCORD() });
    expect(a.formula.state).toBe('ok');
    expect(a.formula.modulators.element).toBe('FIRE');
    expect(a.formula.sources.lunar.phase).toBe('SMOKE DISSOLUTION');
    expect(a.formula.sources.chaos).toEqual({ lyapunov: 0.021 });
    expect(a.formula.batches.small.state).toBe('ok');
    expect(a.formula.batches.large.state).toBe('ok');
    expect(a.formula.notes).toEqual(REAL_ACCORD.notes);
  });

  it('THE FIFTH block lists exactly the small batch rows, grams to 2 dp, before the panic handler', async () => {
    const a = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, { ...OPTS, accord: ACCORD() });
    const s = a.source;
    const at = s.indexOf('/// **THE FIFTH**');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(s.indexOf('#[panic_handler]'));
    const rows = [...s.matchAll(/^ {8}Row \{ name: "(.*?)", cas: "(.*?)", layer: "(top|heart|base)", stock: ([\d.]+), grams: (\d+\.\d\d) \},$/gm)];
    const small = a.formula.batches.small;
    expect(rows.length).toBe(small.rows.length);
    rows.forEach((m, i) => {
      expect(m[1]).toBe(small.rows[i].name);
      expect(m[2]).toBe(small.rows[i].cas);
      expect(m[3]).toBe(small.rows[i].layer);
      expect(Number(m[4])).toBe(small.rows[i].stock);
      expect(m[5]).toBe(small.rows[i].grams.toFixed(2));
    });
    expect(s).toContain(`pub const ETHANOL_TOP_UP_G: f64 = ${small.alcoholGrams.toFixed(2)};`);
    expect(s).toContain(`pub const REST_WEEKS: u8 = ${small.restWeeks};`);
    expect(s).toContain('ML-KEM-768 → BLAKE3-derive_key → AES-256-GCM');
  });

  it('no accord → no fifth block', async () => {
    const a = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, OPTS);
    expect(a.source).not.toContain('THE FIFTH');
    expect(a.formula).toBeUndefined();
  });

  it('an infeasible accord still compiles and names it', async () => {
    // a material the kit no longer holds (the engine scaffolds an empty top
    // since the chess board, so a no-top accord now compiles)
    const retired = { ...REAL_ACCORD, rows: [...REAL_ACCORD.rows, { materialId: 'retired_material', parts: 1 }] };
    const a = await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, { ...OPTS, accord: { ...ACCORD(), baseAccord: retired } });
    expect(a.formula.state).toBe('infeasible');
    expect(a.source).toContain('// FORMULA INFEASIBLE AT 7.00 g — the kit no longer holds this accord — material not in kit: retired_material');
    expect(a.source).toContain('pub const SEALED_ACCORD: &[Row] = &[];');
  });

  it('the serialized artifact carries no trace of the salt', async () => {
    const acc = ACCORD();
    const b64 = Buffer.from(acc.salt).toString('base64');
    const hex = Buffer.from(acc.salt).toString('hex');
    const json = JSON.stringify(await compileKernel(FULL_SPINE, FULL_PERIPHERY, ENGINE, { ...OPTS, accord: acc }));
    expect(json).not.toContain(b64);
    expect(json).not.toContain(hex);
  });
});
