// verifyVerdict (river veins piece 1). Real WASM, real WebCrypto, in-memory store.
import { describe, it, expect, beforeAll } from 'vitest';
import { webcrypto } from 'node:crypto';
import { loadWasmNode } from '../../../../tests/helpers/loadWasmNode.js';
import { createIdentityVault } from '../../lib/identityVault.js';
import { canonicalJson } from '../../lib/canonicalJson.js';
import { fromB64, toB64 } from '../../lib/bytes.js';
import { hashVerdict, verdictBody, HASH_V } from '../verdictModel.js';
import { signVerdict } from '../signVerdict.js';
import { verifyVerdict, isLegacyRecord } from '../verifyVerdict.js';

const subtle = webcrypto.subtle;
const getRandomValues = (a) => webcrypto.getRandomValues(a);
const memStore = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };

const VERDICT = {
  status: 'REJECTED', coordinates: { lat: 45.2, lon: 29.7 }, dependency: 'sovereign',
  kernelId: 'CHRONO-ACTUARY-KERNEL-2.0', timestamp: '2026-12-08T12:00:00.000Z',
  input: { temp: 22, do: 4.1, bod: 30, dt: 3, epi: 4, nitrate: 30, flow: 40 },
  audit: { modules: [], fiscal: {}, permit: 'REJECTED', ruling: '' }, ruling: 'REJECTED',
};

let wasm;
beforeAll(() => { wasm = loadWasmNode(); });

const vaultWith = () => createIdentityVault({ wasm, subtle, getRandomValues, store: memStore() });
const depsFor = (vault) => ({ loadWasm: async () => wasm, getVault: async () => vault, subtle });

async function signedRecord(vault) {
  const body = verdictBody(VERDICT);
  const hash = await hashVerdict(VERDICT);
  const { payload, signature } = await signVerdict(body, hash, depsFor(vault));
  return { ...body, hash, hashV: HASH_V, payload, signature };
}

describe('verifyVerdict', () => {
  it('verified, and yours for the signing vault', async () => {
    const vault = vaultWith();
    const rec = await signedRecord(vault);
    const r = await verifyVerdict(rec, depsFor(vault));
    expect(r.state).toBe('verified');
    expect(r.yours).toBe(true);
    expect(r.fp).toBe(rec.signature.fp);
  });

  it('other identity: still verified, not yours', async () => {
    const rec = await signedRecord(vaultWith());
    const r = await verifyVerdict(rec, depsFor(vaultWith()));
    expect(r.state).toBe('verified');
    expect(r.yours).toBe(false);
  });

  it('a reading edited in the record is forged', async () => {
    const vault = vaultWith();
    const rec = await signedRecord(vault);
    expect((await verifyVerdict({ ...rec, input: { ...rec.input, do: 9.5 } }, depsFor(vault))).state).toBe('forged');
  });

  it('a status edited in the record is forged', async () => {
    const vault = vaultWith();
    const rec = await signedRecord(vault);
    expect((await verifyVerdict({ ...rec, status: 'APPROVED' }, depsFor(vault))).state).toBe('forged');
  });

  it('an edited payload is forged', async () => {
    const vault = vaultWith();
    const rec = await signedRecord(vault);
    const payload = rec.payload.replace('"REJECTED"', '"APPROVED"');
    expect(payload).not.toBe(rec.payload);
    expect((await verifyVerdict({ ...rec, payload }, depsFor(vault))).state).toBe('forged');
  });

  it('a swapped witness key is forged', async () => {
    const vault = vaultWith();
    const rec = await signedRecord(vault);
    const other = await vaultWith().getOrCreateIdentity();
    const p = JSON.parse(rec.payload);
    p.witness.pk = toB64(other.pk);
    expect((await verifyVerdict({ ...rec, payload: canonicalJson(p) }, depsFor(vault))).state).toBe('forged');
  });

  it('a flipped signature byte is forged', async () => {
    const vault = vaultWith();
    const rec = await signedRecord(vault);
    const sig = fromB64(rec.signature.sig);
    sig[10] ^= 0xff;
    expect((await verifyVerdict({ ...rec, signature: { ...rec.signature, sig: toB64(sig) } }, depsFor(vault))).state).toBe('forged');
  });

  it('legacy: a record without hashV 2', async () => {
    const r = await verifyVerdict({ hash: 'a'.repeat(64), status: 'REJECTED' }, depsFor(vaultWith()));
    expect(r.state).toBe('legacy');
  });

  it('unsigned: a hashV 2 record that carries no signature', async () => {
    const rec = { ...verdictBody(VERDICT), hash: await hashVerdict(VERDICT), hashV: 2, payload: null, signature: { state: 'unsigned', reason: 'error' } };
    expect((await verifyVerdict(rec, depsFor(vaultWith()))).state).toBe('unsigned');
  });

  it('wasm-unavailable when the kernel will not load', async () => {
    const rec = await signedRecord(vaultWith());
    const r = await verifyVerdict(rec, { loadWasm: async () => { throw new Error('x'); }, getVault: async () => vaultWith(), subtle });
    expect(r.state).toBe('wasm-unavailable');
  });

  it('a signed record with hashV deleted is forged, not legacy', async () => {
    const vault = vaultWith();
    const rec = await signedRecord(vault);
    const { hashV: _drop, ...stripped } = { ...rec, input: { ...rec.input, do: 9.5 } };
    expect((await verifyVerdict(stripped, depsFor(vault))).state).toBe('forged');
  });

  it('a signed record relabelled unsigned is forged, not unsigned', async () => {
    const vault = vaultWith();
    const rec = await signedRecord(vault);
    const r = await verifyVerdict({ ...rec, signature: { state: 'unsigned', reason: 'error' } }, depsFor(vault));
    expect(r.state).toBe('forged');
  });

  it('isLegacyRecord: only a record with no hashV, payload or signature', async () => {
    const rec = await signedRecord(vaultWith());
    const { hashV: _drop, ...stripped } = rec;
    expect(isLegacyRecord({ hash: 'a'.repeat(64), status: 'REJECTED' })).toBe(true);
    expect(isLegacyRecord(stripped)).toBe(false);
    expect(isLegacyRecord(rec)).toBe(false);
  });
});
