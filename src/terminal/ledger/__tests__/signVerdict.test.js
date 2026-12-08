// Witness signing (river veins piece 1, spec §4). Real WASM, real WebCrypto, in-memory store.
import { describe, it, expect, beforeAll } from 'vitest';
import { webcrypto } from 'node:crypto';
import { loadWasmNode } from '../../../../tests/helpers/loadWasmNode.js';
import { createIdentityVault } from '../../lib/identityVault.js';
import { canonicalJson } from '../../lib/canonicalJson.js';
import { fromB64 } from '../../lib/bytes.js';
import { hashVerdict, verdictBody } from '../verdictModel.js';
import { signVerdict } from '../signVerdict.js';
import { verdictSignedMessage, parseVerdictPayload, WITNESS_LABEL } from '../verdictPayload.js';

const subtle = webcrypto.subtle;
const getRandomValues = (a) => webcrypto.getRandomValues(a);
const memStore = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };

const VERDICT = {
  status: 'EMERGENCY_VETO', coordinates: { lat: 39.9186, lon: 127.535 }, dependency: 'sovereign',
  kernelId: 'CHRONO-ACTUARY-KERNEL-2.0', timestamp: '2026-12-08T12:00:00.000Z',
  input: { temp: 33, do: 3, bod: 55, dt: 8, epi: 6.5, nitrate: 42, flow: 12 },
  audit: { modules: [], fiscal: {}, permit: 'EMERGENCY_VETO', ruling: '' }, ruling: 'VETO',
};

let wasm, body, hash;
beforeAll(async () => { wasm = loadWasmNode(); body = verdictBody(VERDICT); hash = await hashVerdict(VERDICT); });

const vaultWith = (store = memStore()) => createIdentityVault({ wasm, subtle, getRandomValues, store });
const depsFor = (vault) => ({ loadWasm: async () => wasm, getVault: async () => vault });

describe('signVerdict — the visitor signs as the Witness', () => {
  it('signs as the witness', async () => {
    const vault = vaultWith();
    const identity = await vault.getOrCreateIdentity();
    const { payload, signature } = await signVerdict(body, hash, depsFor(vault));
    expect(signature.state).toBe('signed');
    expect(signature.alg).toBe('ML-DSA-65');
    expect(signature.fp).toBe(identity.fp);
    expect(wasm.mldsa65_verify(identity.pk, verdictSignedMessage(payload), fromB64(signature.sig))).toBe(true);
    const p = parseVerdictPayload(payload);
    expect(p.ok).toBe(true);
    expect(p.payload.label).toBe('Ledger fletch · TESSERACT ML-DSA-65');
    expect(WITNESS_LABEL).toBe('Ledger fletch · TESSERACT ML-DSA-65');
    expect(p.payload.hash).toBe(hash);
    expect(p.payload.verdict).toEqual(body);
    expect(p.payload.witness.fp).toBe(identity.fp);
  });

  it('creates the witness key on first use', async () => {
    const vault = vaultWith();
    expect(await vault.getIdentityIfExists()).toBeNull();
    const { signature } = await signVerdict(body, hash, depsFor(vault));
    expect(signature.state).toBe('signed');
    expect(await vault.getIdentityIfExists()).not.toBeNull();
  });

  it('never throws: wasm unavailable', async () => {
    const r = await signVerdict(body, hash, { loadWasm: async () => { throw new Error('no wasm'); }, getVault: async () => vaultWith() });
    expect(r.signature).toEqual({ state: 'unsigned', reason: 'wasm-unavailable' });
    const p = parseVerdictPayload(r.payload);
    expect(p.ok).toBe(true);
    expect(p.payload.witness).toBeNull();
  });

  it('never throws: vault rejects', async () => {
    const r = await signVerdict(body, hash, { loadWasm: async () => wasm, getVault: async () => { throw new Error('idb blocked'); } });
    expect(r.signature).toEqual({ state: 'unsigned', reason: 'error' });
  });

  it('signs with a volatile identity and says so', async () => {
    const vault = vaultWith(null);
    const { signature } = await signVerdict(body, hash, depsFor(vault));
    expect(signature.state).toBe('signed');
    expect(signature.volatile).toBe(true);
  });

  it('payload is canonical', async () => {
    const { payload } = await signVerdict(body, hash, depsFor(vaultWith()));
    expect(canonicalJson(JSON.parse(payload))).toBe(payload);
  });
});
