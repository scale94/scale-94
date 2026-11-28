// Signing at ignite (P4 rulings 2–4). Real WASM, real WebCrypto; in-memory store.
import { describe, it, expect, beforeAll } from 'vitest';
import { webcrypto } from 'node:crypto';
import { loadWasmNode } from '../../../../tests/helpers/loadWasmNode.js';
import { createIdentityVault } from '../identityVault.js';
import { signDossier, SIGN_LINES } from '../signDossier.js';
import { signedMessage, parseDossierPayload } from '../../scent/dossierPayload.js';
import { fromB64, toB64 } from '../bytes.js';
import { compileFixtureArtifact, REAL_CARD } from '../../scent/__tests__/accordFixture.js';

const subtle = webcrypto.subtle;
const getRandomValues = (a) => webcrypto.getRandomValues(a);
const memStore = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };

let wasm, artifact;
beforeAll(async () => { wasm = loadWasmNode(); artifact = await compileFixtureArtifact(); });

async function withIdentity() {
  const vault = createIdentityVault({ wasm, subtle, getRandomValues, store: memStore() });
  const identity = await vault.getOrCreateIdentity();
  return { vault, identity, deps: { loadWasm: async () => wasm, getVault: async () => vault } };
}

describe('signDossier — ML-DSA-65 over the canonical payload', () => {
  it('signs, and the signature verifies over prefix ‖ payload under the identity\'s pk', async () => {
    const { identity, deps } = await withIdentity();
    const { dossierPayload, signature } = await signDossier(artifact, REAL_CARD.name, deps);
    expect(signature.state).toBe('signed');
    expect(signature.alg).toBe('ML-DSA-65');
    const sig = fromB64(signature.sig);
    expect(signature.sigBytes).toBe(sig.length);
    expect(signature.pkBytes).toBe(identity.pk.length);
    expect(signature.fp).toBe(identity.fp);
    expect(wasm.mldsa65_verify(identity.pk, signedMessage(dossierPayload), sig)).toBe(true);
    const p = parseDossierPayload(dossierPayload);
    expect(p.ok).toBe(true);
    expect(p.payload.signer).toEqual({ alg: 'ML-DSA-65', pk: toB64(identity.pk), ek: toB64(identity.ek), fp: identity.fp });
    expect(p.payload.name).toBe(REAL_CARD.name);
  });

  it('zeroes the unwrapped secret key once it has signed', async () => {
    const { vault, deps } = await withIdentity();
    const seen = [];
    const real = vault.unwrapSecrets;
    const spied = { ...vault, unwrapSecrets: async (id) => { const s = await real(id); seen.push(s); return s; } };
    const r = await signDossier(artifact, REAL_CARD.name, { ...deps, getVault: async () => spied });
    expect(r.signature.state).toBe('signed');
    expect(seen).toHaveLength(1);
    expect(seen[0].sk.every((b) => b === 0)).toBe(true);
    expect(seen[0].dk.every((b) => b === 0)).toBe(true);
  });

  it('names an empty vault: no identity, no payload', async () => {
    const vault = createIdentityVault({ wasm, subtle, getRandomValues, store: memStore() });
    const r = await signDossier(artifact, REAL_CARD.name, { loadWasm: async () => wasm, getVault: async () => vault });
    expect(r.signature).toEqual({ state: 'unsigned', reason: 'no-identity' });
    // final review M4/M5: an unsigned formula still exports with its name, naming no signer
    const p = parseDossierPayload(r.dossierPayload);
    expect(p.ok).toBe(true);
    expect(p.payload.signer).toBeNull();
    expect(p.payload.name).toBe(REAL_CARD.name);
  });

  it('names a kernel that did not load', async () => {
    const { deps } = await withIdentity();
    const r = await signDossier(artifact, REAL_CARD.name, { ...deps, loadWasm: async () => { throw new Error('LinkError'); } });
    expect(r.signature).toEqual({ state: 'unsigned', reason: 'wasm-unavailable' });
    expect(parseDossierPayload(r.dossierPayload).payload).toMatchObject({ signer: null, name: REAL_CARD.name });
  });

  it('refuses a signature that does not verify (and still hands back the payload)', async () => {
    const { deps } = await withIdentity();
    const broken = { ...wasm, mldsa65_sign: () => new Uint8Array(3309) };
    const r = await signDossier(artifact, REAL_CARD.name, { ...deps, loadWasm: async () => broken });
    expect(r.signature).toEqual({ state: 'unsigned', reason: 'self-verify-failed' });
    const p = parseDossierPayload(r.dossierPayload);
    expect(p.ok).toBe(true);
    expect(p.payload.signer).toBeNull(); // final review M4: never name a key that did not sign
  });

  it('never throws — a vault that will not open is a named fault', async () => {
    const r = await signDossier(artifact, REAL_CARD.name, { loadWasm: async () => wasm, getVault: async () => { throw new Error('no WebCrypto'); } });
    expect(r.signature).toEqual({ state: 'unsigned', reason: 'error' });
  });

  it('has a line for every reason', () => {
    for (const k of ['wasm-unavailable', 'no-identity', 'self-verify-failed', 'error']) {
      expect(SIGN_LINES[k]).toMatch(/^UNSIGNED — /);
    }
  });
});
