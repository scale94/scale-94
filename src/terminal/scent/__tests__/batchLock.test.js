// Chess board Task 5 (spec §3 G4, §5.4 batch lock): the 10 g bottle is the
// 7 g bottle, scaled. buildAccordFormula compiles the small batch, then the
// large one from the small batch's settled neat % (canonical mode), so both
// hold the same materials. Each regime is forced with a geometry whose cos θ
// sits inside its band. Salt fill 128.
import { describe, it, expect } from 'vitest';
import { buildAccordFormula } from '../accordFormula';
import { buildBaseAccord } from '../baseAccord';
import { MATERIALS } from '../materials';
import { NOTE_MATERIALS } from '../noteInterpretation';
import { REGIME_COS } from '../compoundingProfile';
import { BATCHES, computeFormula } from '../formulaEngine';
import { reachableCards } from './reachableCards';
import { brokenInvariants } from './formulaInvariants';
import { REAL_ACCORD, ENVELOPE_META } from './accordFixture';

const ELEMENTS = ['AIR', 'WATER', 'EARTH', 'FIRE'];
const SALT = new Uint8Array(32).fill(128);
const COS = {
  // 0.361: the measured minimum cos θ over all pairs (compoundingProfile.js, REGIME_COS)
  AVANT_GARDE: (0.361 + REGIME_COS.avantBelow) / 2,
  GRANDMASTER: (REGIME_COS.avantBelow + REGIME_COS.grandmasterBelow) / 2,
  MIDDLEGAME: (REGIME_COS.grandmasterBelow + 1) / 2,
};
const ctx = (element) => ({
  element, phase: 'SMOKE DISSOLUTION',
  periphery: { sol: { inFlight: [], landings: [], lastReleaseErg: 3.2e31, forge: null }, art: { lyapunov: 0.3, lastR: 3.8 } },
});
const build = (baseAccord, element) => buildAccordFormula({ baseAccord, salt: SALT }, ctx(element), ENVELOPE_META);
const materialSet = (b) => b.rows.map((r) => r.materialId).sort();
// the lines a batch's own weighing writes (snap, IFRA step-down); "ROUTE IFRA" is settle's
const isWeighLine = (l) => l.startsWith('SNAP ') || l.startsWith('IFRA ');
const beforeWeighLines = (log) => {
  const k = log.findIndex(isWeighLine);
  return k < 0 ? log.slice() : log.slice(0, k);
};
// what the large batch inherits: the small log up to its IFRA step-down lines
// (its composition and its SNAP lines)
const inheritedLines = (log) => {
  const k = log.findIndex((l) => l.startsWith('IFRA '));
  return k < 0 ? log.slice() : log.slice(0, k);
};
const batchLine = (large, small) => `BATCH ${large.batch.grams.toFixed(2)} g · the ${small.batch.grams.toFixed(2)} g bottle, scaled — the lines above describe the ${small.batch.grams.toFixed(2)} g weighing`;

// Every broken lock, as a list (empty = holds): both batches ok, the same
// material set, the large log = the small log up to its IFRA step-down lines
// + the BATCH line + the large batch's own weighing lines, the small batch's
// snaps carried, no canonical handoff stored, and every invariant in both.
function brokenLock(f, element) {
  const { small, large } = f.batches;
  if (small.state !== 'ok' || large.state !== 'ok') {
    return [`small ${small.state}${small.reason ? ` (${small.reason})` : ''} / large ${large.state}${large.reason ? ` (${large.reason})` : ''}`];
  }
  const bad = [];
  const a = materialSet(small);
  const b = materialSet(large);
  if (a.join() !== b.join()) {
    bad.push(`7 g only: ${a.filter((x) => !b.includes(x)).join(',') || '—'}; 10 g only: ${b.filter((x) => !a.includes(x)).join(',') || '—'}`);
  }
  const head = inheritedLines(small.log);
  if (JSON.stringify(large.log.slice(0, head.length)) !== JSON.stringify(head)) bad.push('large log does not start with the small log');
  if (large.log[head.length] !== batchLine(large, small)) bad.push('no BATCH line after the inherited lines');
  if (!large.log.slice(head.length + 1).every(isWeighLine)) bad.push('large log tail holds a line that is not its own weighing');
  if (JSON.stringify(large.snapped.slice(0, small.snapped.length)) !== JSON.stringify(small.snapped)) bad.push('small snaps not carried');
  for (const k of ['canonical', 'canonicalLog']) if (k in small || k in large) bad.push(`${k} stored`);
  for (const x of brokenInvariants(small, element, BATCHES.small)) bad.push(`small: ${x}`);
  for (const x of brokenInvariants(large, element, BATCHES.large)) bad.push(`large: ${x}`);
  return bad;
}

describe('batch lock (G4): one bottle, two sizes', () => {
  it('for every reachableCards() card × element (× 3 regimes), the small and large batches hold the same material set (both ok)', () => {
    const failures = [];
    let n = 0;
    for (const [label, card] of reachableCards()) {
      const accord = buildBaseAccord(card, NOTE_MATERIALS, MATERIALS);
      for (const [regime, cosTheta] of Object.entries(COS)) for (const element of ELEMENTS) {
        n++;
        const bad = brokenLock(build({ ...accord, geometry: { cosTheta } }, element), element);
        if (bad.length) failures.push(`${regime} ${label} ${element}: ${bad.join('; ')}`);
      }
    }
    expect(n).toBeGreaterThan(1000 * 3 * 4);
    expect({ failing: failures.length, first10: failures.slice(0, 10) }).toEqual({ failing: 0, first10: [] });
  }, 600_000);

  // Review Focus 1
  it('an accord without geometry (sealed before this branch) → both batches ok, MIDDLEGAME, same materials', () => {
    const old = { ...REAL_ACCORD };
    delete old.geometry;
    expect(old.geometry).toBeUndefined();
    for (const element of ELEMENTS) {
      const f = build(old, element);
      expect(f.batches.small.state).toBe('ok');
      expect(f.batches.large.state).toBe('ok');
      expect(f.batches.small.architecture.regime).toBe('MIDDLEGAME');
      expect(f.batches.large.architecture).toEqual(f.batches.small.architecture);
      expect(materialSet(f.batches.large)).toEqual(materialSet(f.batches.small));
      expect(brokenLock(f, element)).toEqual([]);
    }
  });

  it("large batch log starts with the small batch's lines up to its SNAP / IFRA lines, then the BATCH line", () => {
    // a sweep over every card: the lock holds the prefix wherever the small
    // batch weighed lines of its own, and at least one does (the test is not
    // vacuous). Review fix I1: the inherited lines describe the 7 g weighing,
    // and the BATCH line right after them says so.
    let withWeighLines = 0;
    const failures = [];
    for (const [label, card] of reachableCards()) {
      const accord = buildBaseAccord(card, NOTE_MATERIALS, MATERIALS);
      for (const element of ELEMENTS) {
        const { small, large } = build(accord, element).batches;
        if (small.state !== 'ok' || large.state !== 'ok') { failures.push(`${label} ${element}: not ok`); continue; }
        const head = beforeWeighLines(small.log);
        if (head.length < small.log.length) withWeighLines++;
        expect(head.slice(0, 4).map((l) => l.split(' ')[0])).toEqual(['ELEMENT', '/SOL', '/LUNAR', '/CHAOS']);
        if (JSON.stringify(large.log.slice(0, head.length)) !== JSON.stringify(head)) failures.push(`${label} ${element}`);
        const inherited = inheritedLines(small.log);
        if (large.log[inherited.length] !== batchLine(large, small)) failures.push(`${label} ${element}: BATCH line`);
        if (large.log.slice(0, 4).join() !== small.log.slice(0, 4).join()) failures.push(`${label} ${element}: lines 0–3`);
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(withWeighLines).toBeGreaterThan(0);
  }, 300_000);

  it('the BATCH line formats both batch sizes', () => {
    const { large } = build(REAL_ACCORD, 'EARTH').batches;
    expect(large.log).toContain('BATCH 10.00 g · the 7.00 g bottle, scaled — the lines above describe the 7.00 g weighing');
    expect(large.log.filter((l) => l.startsWith('BATCH '))).toHaveLength(1);
  });

  // Review fix I2 (G5): a 7 g snap stays visible in the 10 g bottle
  it('a FIRE accord that snaps at 7 g: the 10 g batch carries its SNAP lines (before the BATCH line) and its snapped entries', () => {
    let found = null;
    for (const [label, card] of reachableCards()) {
      const f = build(buildBaseAccord(card, NOTE_MATERIALS, MATERIALS), 'FIRE');
      if (f.batches.small.state === 'ok' && f.batches.small.snapped.length > 0) { found = [label, f]; break; }
    }
    expect(found).not.toBeNull();
    const [, f] = found;
    const { small, large } = f.batches;
    expect(large.state).toBe('ok');
    const snaps = small.log.filter((l) => l.startsWith('SNAP '));
    expect(snaps.length).toBe(small.snapped.length);
    const at = large.log.findIndex((l) => l.startsWith('BATCH '));
    expect(at).toBeGreaterThan(0);
    for (const l of snaps) {
      expect(l).toContain('overfilled the 7.00 g batch');
      const k = large.log.indexOf(l);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThan(at);
    }
    expect(large.snapped.slice(0, small.snapped.length)).toEqual(small.snapped);
    expect(brokenLock(f, 'FIRE')).toEqual([]);
  }, 120_000);

  // Review fix M3: the canonical handoff never reaches the stored (signed) formula
  it("neither canonical nor canonicalLog appears on either batch of buildAccordFormula's result", () => {
    for (const element of ELEMENTS) {
      const f = build(REAL_ACCORD, element);
      for (const name of ['small', 'large']) {
        expect(f.batches[name].state).toBe('ok');
        expect(f.batches[name]).not.toHaveProperty('canonical');
        expect(f.batches[name]).not.toHaveProperty('canonicalLog');
      }
      expect(JSON.stringify(f)).not.toMatch(/"canonical(Log)?"/);
    }
  });

  it('computeFormula exports its canonical rows: settled neat % of batch per row in the bottle, and its canonical log', () => {
    const f = computeFormula({
      baseAccord: REAL_ACCORD, salt: SALT, kit: MATERIALS, batch: BATCHES.small,
      modulators: { element: 'EARTH', restWeeks: 4, solTilt: null, chaosReach: null },
    });
    expect(f.canonical.map((c) => c.materialId)).toEqual(f.rows.map((r) => r.materialId));
    for (const c of f.canonical) {
      const r = f.rows.find((x) => x.materialId === c.materialId);
      expect(c.layer).toBe(r.layer);
      // the weighed bottle sits within a few grains of its settled design
      expect(Math.abs(c.neatPct - r.neatPct)).toBeLessThan(0.5);
    }
    expect(f.canonical.reduce((sum, c) => sum + c.neatPct, 0)).toBeCloseTo(18, 9);
    expect(f.canonicalLog).toEqual(beforeWeighLines(f.log));
  });
});
