import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { loadWasmNode } from '../../../../tests/helpers/loadWasmNode.js';
import { resolveArchitecture } from '../chessboard';
import { buildBaseAccord } from '../baseAccord';
import { MATERIALS } from '../materials';
import { NOTE_MATERIALS } from '../noteInterpretation';
import { ALL_DOMAINS } from '../../collider/domains.js';
import { sphereCosine } from '../../collider/geometry.js';
import { buildPerfumeCard } from '../../collider/perfumeCard';
import { FIXTURES } from '../../collider/__tests__/fixtures';
import { createIdentityVault } from '../../lib/identityVault.js';
import { unsealAccord } from '../../lib/accordSeal.js';
import { sealAccordForSpine } from '../../lib/sealAccordForSpine.js';
import { getSpine, _resetSpineForTests } from '../../quintessence/spineStore';

describe('resolveArchitecture: regime shares', () => {
  it('over all 3,240 unordered domain pairs: AVANT_GARDE 15-20 %, GRANDMASTER 15-25 %, MIDDLEGAME the rest', () => {
    const n = ALL_DOMAINS.length;
    expect(n * (n - 1) / 2).toBe(3240);
    const tally = { AVANT_GARDE: 0, GRANDMASTER: 0, MIDDLEGAME: 0 };
    for (let a = 0; a < n; a += 1) {
      for (let b = a + 1; b < n; b += 1) {
        const r = resolveArchitecture({ cosTheta: sphereCosine(a, b) });
        expect(r.reason).toBe('geometry');
        tally[r.regime] += 1;
      }
    }
    const pct = (k) => (100 * tally[k]) / 3240;
    expect(pct('AVANT_GARDE')).toBeGreaterThanOrEqual(15);
    expect(pct('AVANT_GARDE')).toBeLessThanOrEqual(20);
    expect(pct('GRANDMASTER')).toBeGreaterThanOrEqual(15);
    expect(pct('GRANDMASTER')).toBeLessThanOrEqual(25);
    expect(tally.MIDDLEGAME).toBe(3240 - tally.AVANT_GARDE - tally.GRANDMASTER);
  });
});

describe('resolveArchitecture: inputs', () => {
  it('missing geometry -> MIDDLEGAME / unsealed', () => {
    for (const g of [undefined, null]) {
      expect(resolveArchitecture(g)).toEqual({ regime: 'MIDDLEGAME', cosTheta: null, reason: 'unsealed' });
    }
  });

  it('cosTheta NaN, "0.5", 1.5, -2 -> MIDDLEGAME / malformed, no throw', () => {
    for (const cosTheta of [NaN, '0.5', 1.5, -2, Infinity, null, undefined]) {
      expect(() => resolveArchitecture({ cosTheta })).not.toThrow();
      expect(resolveArchitecture({ cosTheta })).toEqual({ regime: 'MIDDLEGAME', cosTheta: null, reason: 'malformed' });
    }
    expect(resolveArchitecture('nope').reason).toBe('malformed');
  });

  it('exactly +-1 is valid', () => {
    expect(resolveArchitecture({ cosTheta: -1 })).toMatchObject({ regime: 'AVANT_GARDE', reason: 'geometry' });
    expect(resolveArchitecture({ cosTheta: 1 })).toMatchObject({ regime: 'MIDDLEGAME', reason: 'geometry' });
  });
});

describe('geometry in the base accord', () => {
  const F = FIXTURES[0];
  const card = buildPerfumeCard(F.domA, F.domB, F.result);
  const geometry = { cosTheta: 0.5, novelty: 0.5, coherence: 0.5, viability: 2, vClass: 'COMPLEMENTARY', path: 'js' };

  it('buildBaseAccord carries card.geometry; a card without it yields no geometry key', () => {
    expect(buildBaseAccord({ ...card, geometry }, NOTE_MATERIALS, MATERIALS).geometry).toEqual(geometry);
    expect('geometry' in buildBaseAccord(card, NOTE_MATERIALS, MATERIALS)).toBe(false);
    expect('geometry' in buildBaseAccord({ ...card, geometry: null }, NOTE_MATERIALS, MATERIALS)).toBe(false);
    expect('geometry' in buildBaseAccord({ ...card, geometry: [1] }, NOTE_MATERIALS, MATERIALS)).toBe(false);
  });

  describe('seal -> open', () => {
    let wasm;
    const subtle = webcrypto.subtle;
    const getRandomValues = (a) => webcrypto.getRandomValues(a);
    const memStore = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };
    beforeAll(() => { wasm = loadWasmNode(); });
    beforeEach(() => _resetSpineForTests());

    it('round-trips geometry', async () => {
      const vault = createIdentityVault({ wasm, subtle, getRandomValues, store: memStore() });
      const r = await sealAccordForSpine({ ...card, geometry }, { vault, subtle, getRandomValues, loadWasm: async () => wasm, getVault: async () => vault, now: () => 1 });
      expect(r.state).toBe('sealed');
      const id = await vault.getOrCreateIdentity();
      const u = await unsealAccord(getSpine().scent.envelope, id, { wasm, subtle, unwrapSecrets: vault.unwrapSecrets });
      expect(u.state).toBe('ok');
      expect(u.baseAccord.geometry).toEqual(geometry);
    });
  });
});
