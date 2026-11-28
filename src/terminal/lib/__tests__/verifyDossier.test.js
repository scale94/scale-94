// /CRYPTOGRAPHY → verify a dossier (P4 rulings 11–12). Real WASM, real WebCrypto.
import { describe, it, expect, beforeAll } from 'vitest';
import { webcrypto } from 'node:crypto';
import { loadWasmNode } from '../../../../tests/helpers/loadWasmNode.js';
import { createIdentityVault } from '../identityVault.js';
import { signDossier } from '../signDossier.js';
import { buildDossierExport } from '../dossierExport.js';
import { verifyDossier, VERIFY_LINES, MAX_DOSSIER_BYTES } from '../verifyDossier.js';
import { extractDossierBlocks } from '../../scent/dossierExtract.js';
import { buildDossierPayload, signedMessage } from '../../scent/dossierPayload.js';
import { renderDossier } from '../../scent/dossier.js';
import { toB64 } from '../bytes.js';
import { compileFixtureArtifact, REAL_CARD } from '../../scent/__tests__/accordFixture.js';

const subtle = webcrypto.subtle;
const getRandomValues = (a) => webcrypto.getRandomValues(a);
const memStore = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };
const NO_FONTS = async () => ({ sans: null, mono: null });

let wasm, artifact, signerVault, otherVault, signed, html, md;
const deps = (vault) => ({ loadWasm: async () => wasm, getVault: async () => vault, subtle });

beforeAll(async () => {
  wasm = loadWasmNode();
  signerVault = createIdentityVault({ wasm, subtle, getRandomValues, store: memStore() });
  otherVault = createIdentityVault({ wasm, subtle, getRandomValues, store: memStore() });
  await signerVault.getOrCreateIdentity();
  await otherVault.getOrCreateIdentity();
  const a = await compileFixtureArtifact();
  const s = await signDossier(a, REAL_CARD.name, { loadWasm: async () => wasm, getVault: async () => signerVault });
  expect(s.signature.state).toBe('signed');
  signed = { ...a, ...s };
  artifact = a;
  html = (await buildDossierExport(signed, 'small', 'html', { loadFonts: NO_FONTS })).text;
  md = (await buildDossierExport(signed, 'small', 'md', { loadFonts: NO_FONTS })).text;
});

describe('extractDossierBlocks', () => {
  it('finds both blocks in .html and .md; nothing in a random page', () => {
    expect(extractDossierBlocks(html)?.payloadText).toBeTruthy();
    expect(extractDossierBlocks(md)?.signatureText).toBeTruthy();
    expect(extractDossierBlocks('<!doctype html><p>hello</p>')).toBeNull();
  });
});

describe('verifyDossier', () => {
  it('an untouched .html verifies, and knows it is yours', async () => {
    const r = await verifyDossier(html, deps(signerVault));
    expect(r.state).toBe('verified');
    expect(r.yours).toBe(true);
    expect(r.fp).toBe(signed.signature.fp);
    expect(r.payload.name).toBe(REAL_CARD.name);
  });

  it('an untouched .md verifies too', async () => {
    expect((await verifyDossier(md, deps(signerVault))).state).toBe('verified');
  });

  it('verified elsewhere: not the identity held in this browser', async () => {
    const r = await verifyDossier(html, deps(otherVault));
    expect(r).toMatchObject({ state: 'verified', yours: false });
  });

  it('Review Focus 2: a gram edited in the payload → forged', async () => {
    const g = artifact.formula.batches.small.rows[0].grams;
    const before = `"grams":${g}`;
    expect(html).toContain(before);
    const edited = html.replace(before, `"grams":${g + 1}`);
    expect((await verifyDossier(edited, deps(signerVault))).state).toBe('forged');
  });

  it('Review Focus 2: a gram edited in the visible HTML only → verified, and the payload value is what renders', async () => {
    const row = artifact.formula.batches.small.rows[0];
    const shown = `<span class="grams">${row.grams.toFixed(2)} g</span>`;
    expect(html).toContain(shown);
    const edited = html.replace(shown, '<span class="grams">99.99 g</span>');
    const r = await verifyDossier(edited, deps(signerVault));
    expect(r.state).toBe('verified');
    expect(r.payload.formula.batches.small.rows[0].grams).toBe(row.grams);
  });

  it('Review Focus 3: a swapped pk re-signed by the swapper, keeping the victim fp → forged', async () => {
    const victim = await signerVault.getIdentityIfExists();
    const mallory = wasm.mldsa65_keygen();
    const payloadString = buildDossierPayload(artifact, REAL_CARD.name, { pk: toB64(mallory.pk), ek: toB64(victim.ek), fp: victim.fp });
    const sig = wasm.mldsa65_sign(mallory.sk, signedMessage(payloadString));
    expect(wasm.mldsa65_verify(mallory.pk, signedMessage(payloadString), sig)).toBe(true); // the signature itself is good
    const forgedHtml = renderDossier({ payloadString, signature: { state: 'signed', alg: 'ML-DSA-65', sig: toB64(sig), sigBytes: sig.length, pkBytes: mallory.pk.length, fp: victim.fp }, batchKey: 'small', fonts: {} });
    expect((await verifyDossier(forgedHtml, deps(signerVault))).state).toBe('forged');
  });

  it('a signature block that does not match → forged', async () => {
    const other = await signDossier(artifact, 'another name', { loadWasm: async () => wasm, getVault: async () => signerVault });
    const swapped = html.replace(/(<script type="application\/json" id="dossier-signature">)[\s\S]*?(<\/script>)/, `$1${JSON.stringify(other.signature)}$2`);
    expect((await verifyDossier(swapped, deps(signerVault))).state).toBe('forged');
  });

  it('an unsigned legacy dossier → unsigned, with its payload', async () => {
    const legacy = (await buildDossierExport(artifact, 'small', 'html', { loadFonts: NO_FONTS })).text;
    const r = await verifyDossier(legacy, deps(signerVault));
    expect(r.state).toBe('unsigned');
    expect(r.payload.formula.batches.small.rows.length).toBeGreaterThan(0);
  });

  it('a random page → no-payload; truncated JSON → malformed; too large → too-large, unparsed', async () => {
    expect((await verifyDossier('<!doctype html><p>hi</p>', deps(signerVault))).state).toBe('no-payload');
    const cut = html.replace(/(id="dossier-payload">)([\s\S]*?)(<\/script>)/, (_, a, b, c) => `${a}${b.slice(0, 200)}${c}`);
    expect((await verifyDossier(cut, deps(signerVault))).state).toBe('malformed');
    const big = 'x'.repeat(MAX_DOSSIER_BYTES + 1);
    expect(MAX_DOSSIER_BYTES).toBe(4 * 1024 * 1024);
    expect(await verifyDossier(big, deps(signerVault))).toEqual({ state: 'too-large' });
  });

  it('the kernel did not load → wasm-unavailable; never throws', async () => {
    const r = await verifyDossier(html, { ...deps(signerVault), loadWasm: async () => { throw new Error('LinkError'); } });
    expect(r.state).toBe('wasm-unavailable');
  });

  it('a vault that will not open only costs "yours": the signature still verifies', async () => {
    const r = await verifyDossier(html, { ...deps(signerVault), getVault: async () => { throw new Error('no idb'); } });
    expect(r).toMatchObject({ state: 'verified', yours: false });
  });

  it('every state has a line', () => {
    for (const k of ['verified', 'forged', 'unsigned', 'no-payload', 'malformed', 'too-large', 'wasm-unavailable', 'no-webcrypto']) {
      expect(typeof VERIFY_LINES[k]).toBe('string');
    }
    expect(VERIFY_LINES.verified).toContain('a signature names a key, not a person');
  });
});
