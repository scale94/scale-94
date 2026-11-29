import { describe, it, expect, beforeAll } from 'vitest';
import { dossierMarkdown, dossierFilename } from '../dossierMarkdown.js';
import { buildDossierPayload } from '../dossierPayload.js';
import { SAFETY_FACTS, SAFETY_PROSE, formatShare } from '../dossier.js';
import { compileFixtureArtifact, FIXTURE_SIGNER, REAL_CARD, violetLeafArtifact } from './accordFixture.js';

const SIG = { state: 'signed', alg: 'ML-DSA-65', sig: 'c2ln', sigBytes: 3309, pkBytes: 1952, fp: FIXTURE_SIGNER.fp };
let artifact, payloadString, md;
beforeAll(async () => {
  artifact = await compileFixtureArtifact();
  payloadString = buildDossierPayload(artifact, REAL_CARD.name, FIXTURE_SIGNER);
  md = dossierMarkdown(payloadString, SIG, 'small');
});

describe('dossierMarkdown — the raw secondary export (P4 ruling 10)', () => {
  it('carries the exact payload and the signature in fenced blocks', () => {
    const p = md.match(/```json dossier-payload\n(.*)\n```/);
    expect(p[1]).toBe(payloadString);
    const s = md.match(/```json dossier-signature\n(.*)\n```/);
    expect(JSON.parse(s[1])).toEqual(SIG);
  });

  it('has the same sections as the HTML, in order, and the safety block in full', () => {
    const heads = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(heads).toEqual(['The accord, as the card dreamed it', 'The formula', 'What shaped it', 'Safety & handling', 'Provenance', 'Kernel source']);
    expect(md.startsWith(`# ${REAL_CARD.name}`)).toBe(true);
    for (const f of SAFETY_FACTS) expect(md).toContain(f);
    expect(md).toContain(SAFETY_PROSE);
    for (const r of artifact.formula.batches.small.rows) expect(md).toContain(`${r.grams.toFixed(2)} g`);
  });

  it('a legacy export says it is unsigned and names no signer', () => {
    const legacy = dossierMarkdown(buildDossierPayload(artifact, null, null), null, 'small');
    expect(legacy).toContain('UNSIGNED — compiled before the dossier was signed');
    expect(legacy).not.toContain('signed payload'); // final review M3
    expect(JSON.parse(legacy.match(/```json dossier-signature\n(.*)\n```/)[1])).toEqual({ state: 'unsigned', reason: 'legacy' });
  });

  it('filenames name the build and the batch', () => {
    expect(dossierFilename(artifact, 'small', 'html')).toBe(`quintessence-${artifact.hash.slice(0, 8)}-7g.html`);
    expect(dossierFilename(artifact, 'large', 'md')).toBe(`quintessence-${artifact.hash.slice(0, 8)}-10g.md`);
  });
});

describe('dossierMarkdown — the collided pair at the top', () => {
  const PAIR = 'Mercury Messenger Precession × Mycelial Network Topology';

  it('sits directly below the title', () => {
    const out = dossierMarkdown(buildDossierPayload({ ...artifact, collision: { pair: PAIR } }, '☿×MYCEL', null), null, 'small');
    expect(out.split('\n').slice(0, 3)).toEqual(['# ☿×MYCEL', '', PAIR + '  ']);
  });

  it('is absent without one', () => {
    expect(md.split('\n')[2].startsWith('◈ BUILD')).toBe(true);
  });

  it('the filename names both nodes, and stays a legal filename', () => {
    const h = artifact.hash.slice(0, 8);
    expect(dossierFilename(artifact, 'small', 'html', '☿×MYCEL')).toBe(`quintessence-☿×MYCEL-${h}-7g.html`);
    expect(dossierFilename(artifact, 'large', 'md', ' SMOKED: A/B CHIMERA ')).toBe(`quintessence-SMOKED-A-B-CHIMERA-${h}-10g.md`);
    expect(dossierFilename(artifact, 'small', 'md', null)).toBe(`quintessence-${h}-7g.md`);
  });
});

describe('dossierMarkdown — trace materials print their share, never 0%', () => {
  it('a Violet Leaf export prints its trace share, never " 0%"', () => {
    const va = violetLeafArtifact(artifact);
    const trace = va.formula.notes[0].materials.find((x) => x.materialId === 'methyl_octine_carbonate');
    const out = dossierMarkdown(buildDossierPayload(va, REAL_CARD.name, FIXTURE_SIGNER), SIG, 'small');
    const section = out.slice(out.indexOf('## The accord'), out.indexOf('## The formula'));
    expect(section).toContain(formatShare(trace.parts));
    expect(section).not.toMatch(/ 0%/);
  });
});
