import { describe, it, expect, beforeAll } from 'vitest';
import {
  DOSSIER_SIGN_PREFIX, buildDossierPayload, signedMessage, parseDossierPayload,
} from '../dossierPayload.js';
import { canonicalJson } from '../../lib/canonicalJson.js';
import { compileFixtureArtifact, FIXTURE_SIGNER, REAL_CARD } from './accordFixture.js';

let artifact;
beforeAll(async () => { artifact = await compileFixtureArtifact(); });

const sortedEverywhere = (v) => {
  if (Array.isArray(v)) return v.every(sortedEverywhere);
  if (v && typeof v === 'object') {
    const k = Object.keys(v);
    return k.join('\u0000') === [...k].sort().join('\u0000') && k.every((x) => sortedEverywhere(v[x]));
  }
  return true;
};

describe('dossierPayload — the canonical signed payload (P4 ruling 1)', () => {
  it('is deterministic and canonical', () => {
    const a = buildDossierPayload(artifact, REAL_CARD.name, FIXTURE_SIGNER);
    const b = buildDossierPayload(artifact, REAL_CARD.name, FIXTURE_SIGNER);
    expect(a).toBe(b);
    expect(typeof a).toBe('string');
    expect(canonicalJson(JSON.parse(a))).toBe(a); // no whitespace outside strings, keys sorted
    expect(sortedEverywhere(JSON.parse(a))).toBe(true);
  });

  it('carries the formula, the kernel source, the build and the signer — and no salt', () => {
    const p = JSON.parse(buildDossierPayload(artifact, REAL_CARD.name, FIXTURE_SIGNER));
    expect(p.v).toBe(1);
    expect(p.kind).toBe('scale94.quintessence.dossier');
    expect(p.name).toBe(REAL_CARD.name);
    expect(p.formula.batches.small.rows.length).toBeGreaterThan(0);
    expect(p.formula).toEqual(JSON.parse(JSON.stringify(artifact.formula)));
    expect(p.source).toBe(artifact.source);
    expect(p.build).toEqual({
      hash: artifact.hash, compiledAt: artifact.meta.compiledAt, verdict: artifact.meta.verdict,
      element: artifact.meta.element, daemon: artifact.meta.daemon, atom: artifact.meta.atom,
    });
    expect(p.signer).toEqual({ alg: 'ML-DSA-65', ...FIXTURE_SIGNER });
    expect(JSON.stringify(p)).not.toMatch(/"salt"/);
  });

  it('domain-separates the signed message', () => {
    const s = buildDossierPayload(artifact, REAL_CARD.name, FIXTURE_SIGNER);
    const m = signedMessage(s);
    const prefix = new TextEncoder().encode(DOSSIER_SIGN_PREFIX);
    expect(DOSSIER_SIGN_PREFIX).toBe('scale94 quintessence dossier v1\n');
    expect(Array.from(m.slice(0, prefix.length))).toEqual(Array.from(prefix));
    expect(new TextDecoder().decode(m.slice(prefix.length))).toBe(s);
  });

  it('parses its own output', () => {
    const s = buildDossierPayload(artifact, REAL_CARD.name, FIXTURE_SIGNER);
    const r = parseDossierPayload(s);
    expect(r.ok).toBe(true);
    expect(r.payload.name).toBe(REAL_CARD.name);
  });

  it('a legacy payload names no signer: signer null parses (P4 ruling 6)', () => {
    const s = buildDossierPayload(artifact, REAL_CARD.name, null);
    expect(JSON.parse(s).signer).toBeNull();
    expect(parseDossierPayload(s).ok).toBe(true);
  });

  it('rejects what is not a v1 dossier payload', () => {
    const good = JSON.parse(buildDossierPayload(artifact, REAL_CARD.name, FIXTURE_SIGNER));
    const bad = [
      'not json',
      JSON.stringify({ ...good, v: 2 }),
      JSON.stringify({ ...good, kind: 'something.else' }),
      JSON.stringify({ ...good, signer: undefined }),
      JSON.stringify({ ...good, signer: { ...good.signer, fp: 'not-hex' } }),
      JSON.stringify({ ...good, signer: { ...good.signer, pk: '***' } }),
      JSON.stringify({ ...good, formula: 'x' }),
      JSON.stringify({ ...good, source: 42 }),
      'null',
      '[]',
    ];
    for (const s of bad) expect(parseDossierPayload(s)).toEqual({ ok: false, reason: 'malformed' });
  });
});
