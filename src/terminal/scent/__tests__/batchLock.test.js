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
import { BATCHES } from '../formulaEngine';
import { reachableCards } from './reachableCards';
import { brokenInvariants } from './formulaInvariants';
import { REAL_ACCORD, ENVELOPE_META } from './accordFixture';

const ELEMENTS = ['AIR', 'WATER', 'EARTH', 'FIRE'];
const SALT = new Uint8Array(32).fill(128);
const COS = {
  AVANT_GARDE: (0.337 + REGIME_COS.avantBelow) / 2,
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

// Every broken lock, as a list (empty = holds): both batches ok, the same
// material set, the large log = the small log up to its weighing lines + the
// large batch's own weighing lines, and every invariant in both.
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
  const head = beforeWeighLines(small.log);
  if (JSON.stringify(large.log.slice(0, head.length)) !== JSON.stringify(head)) bad.push('large log does not start with the small log');
  if (!large.log.slice(head.length).every(isWeighLine)) bad.push('large log tail holds a line that is not its own weighing');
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
    const { geometry: _g, ...old } = REAL_ACCORD;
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

  it("large batch log starts with the small batch's lines up to its SNAP / IFRA lines", () => {
    // a sweep over every card: the lock holds the prefix wherever the small
    // batch weighed lines of its own, and at least one does (the test is not vacuous)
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
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
    expect(withWeighLines).toBeGreaterThan(0);
  }, 300_000);

  it('the small batch exports its canonical rows: settled neat % of batch per row in the bottle, and its canonical log', () => {
    const { small, large } = build(REAL_ACCORD, 'EARTH').batches;
    expect(small.canonical.map((c) => c.materialId)).toEqual(small.rows.map((r) => r.materialId));
    for (const c of small.canonical) {
      const r = small.rows.find((x) => x.materialId === c.materialId);
      expect(c.layer).toBe(r.layer);
      // the weighed bottle sits within a few grains of its settled design
      expect(Math.abs(c.neatPct - r.neatPct)).toBeLessThan(0.5);
    }
    expect(small.canonical.reduce((s, c) => s + c.neatPct, 0)).toBeCloseTo(18, 9);
    expect(small.canonicalLog).toEqual(beforeWeighLines(small.log));
    // the large batch is weighed from the same canonical rows
    expect(large.canonical).toEqual(small.canonical);
  });
});
