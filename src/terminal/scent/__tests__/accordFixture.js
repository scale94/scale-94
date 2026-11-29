// Test-only: a real base accord (P0 fixture card → P1 kit) and envelope meta,
// shared by the P3 compile, altar and reveal tests.
import { buildBaseAccord } from '../baseAccord';
import { MATERIALS } from '../materials';
import { NOTE_MATERIALS } from '../noteInterpretation';
import { buildPerfumeCard } from '../../collider/perfumeCard';
import { FIXTURES } from '../../collider/__tests__/fixtures';

export const REAL_CARD = buildPerfumeCard(FIXTURES[0].domA, FIXTURES[0].domB, FIXTURES[0].result);
export const REAL_ACCORD = buildBaseAccord(REAL_CARD, NOTE_MATERIALS, MATERIALS);
export const RAMP_SALT = () => Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + 11) % 256);
export const ENVELOPE_META = Object.freeze({
  kem: 'ML-KEM-768', kdf: 'BLAKE3-derive_key', aead: 'AES-256-GCM',
  ctBytes: 1088, aeadBytes: 911, fp: '0123456789abcdef0123456789abcdef',
});

// A compiled artifact carrying a real formula (P4 dossier tests).
export const FIXTURE_SPINE = Object.freeze({
  trend: { label: 'degrowth', velocity: 0.9, volume: 1200 },
  council: { pair: ['ELINOR OSTROM', 'NORBERT WIENER'], directive: 'fixture', trajectory: 'FOUNDATION', paradoxCount: 3 },
  phase: 'SMOKE DISSOLUTION',
  element: 'EARTH',
});
export const FIXTURE_PERIPHERY = Object.freeze({
  ciphers: { sealed: 1, verifies: 2, unlocks: 1 },
  transmissions: { count: 4, ledgerDepth: 2, lastKernel: 'FSF-12.1.0' },
  essences: { collisions: 2, crystallized: 1, polarity: 'RADIANT' },
  lunarRead: { phase: 'Waxing Gibbous', illum: 0.82 },
  houses: { ecocide: 1, ledger: null, privacy: 3, surveillance: null },
  art: { resonances: 1, lastSim: 0.83, bifurcations: 14, chimeras: 1, lastR: 3.72, lyapunov: 0.021, regime: 'CHAOS' },
  ecocideSim: { phase: 'COLLAPSE', rift: 0.72 },
  ledgerVerdict: 'REJECTED',
});
export const FIXTURE_ENGINE = Object.freeze({
  regime: 'ARMOR_DENSE_CHAOS', integrity: 87.5, lyapunov: 0.42, axiomsActive: 7,
  inSanctuary: false, armorDensity: 1.61, layers: 12, burnStatus: 'POST-WINDOW',
});
export async function compileFixtureArtifact(overrides = {}) {
  const { compileKernel } = await import('../../quintessence/compileKernel');
  return compileKernel(FIXTURE_SPINE, FIXTURE_PERIPHERY, FIXTURE_ENGINE, {
    compiledAt: '2026-11-28T12:00:00.000Z',
    accord: { baseAccord: REAL_ACCORD, salt: RAMP_SALT(), envelopeMeta: ENVELOPE_META },
    ...overrides,
  });
}
export const FIXTURE_SIGNER = Object.freeze({
  pk: Buffer.from(Uint8Array.from({ length: 1952 }, (_, i) => i % 251)).toString('base64'),
  ek: Buffer.from(Uint8Array.from({ length: 1184 }, (_, i) => i % 241)).toString('base64'),
  fp: ENVELOPE_META.fp,
});

// Trace materials (Task 6): the artifact's formula carries one Violet Leaf note,
// its parts normalised the way baseAccord normalises them.
export function violetLeafArtifact(artifact) {
  const mats = NOTE_MATERIALS['Violet Leaf'];
  const total = mats.reduce((sum, m) => sum + m.parts, 0);
  const materials = mats.map(({ materialId, parts }) => ({ materialId, parts: parts / total }));
  return { ...artifact, formula: { ...artifact.formula, notes: [{ note: 'Violet Leaf', cardLayer: 'heart', materials }] } };
}
