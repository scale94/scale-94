// verifyDossier.js — /CRYPTOGRAPHY → verify a dossier (scent-aether P4 rulings 11–12).
//
// A dossier carries its own signer key, so a signature proves that the payload
// is unchanged since the holder of that key signed it — not who the holder is.
// The check, in order:
//   1. size ≤ 4 MiB, else refused unread
//   2. extract the payload + signature blocks (.html or .md)
//   3. recover the exact signed string: canonicalJson(JSON.parse(block)) — the
//      block is escaped for <script>, the payload is canonical by construction
//   4. the stated fingerprint must be SHA-256(ek ‖ pk)[0..16] of the keys in
//      the payload (a swapped pk cannot keep someone else's fp)
//   5. ML-DSA-65 over DOSSIER_SIGN_PREFIX ‖ payload under that pk
//   6. compare the fp with the identity held in this browser ("yours")
// Never throws; never renders the file's HTML (the caller renders `payload`).
import { extractDossierBlocks } from '../scent/dossierExtract.js';
import { parseDossierPayload, signedMessage } from '../scent/dossierPayload.js';
import { canonicalJson } from './canonicalJson.js';
import { fromB64 } from './bytes.js';
import { fingerprint } from './identityVault.js';
import { aetherDeps } from './aetherRuntime.js';

export const MAX_DOSSIER_BYTES = 4 * 1024 * 1024;

export const VERIFY_LINES = Object.freeze({
  verified: 'VERIFIED — the signed payload is unchanged since this key signed it · a signature names a key, not a person · the page around it is not checked: weigh from the values below',
  forged: 'FORGED — the payload does not match its signature, or the key does not match its fingerprint',
  unsigned: 'UNSIGNED — this dossier carries no signature',
  'no-payload': 'NOT A DOSSIER — no signed payload in this file',
  malformed: 'MALFORMED — the payload could not be read',
  'too-large': 'TOO LARGE — a dossier is about 200 KB; this file was not read',
  'wasm-unavailable': 'CANNOT VERIFY HERE — the kernel did not load',
  'no-webcrypto': 'CANNOT VERIFY HERE — this origin has no WebCrypto',
});

export async function verifyDossier(text, {
  loadWasm = aetherDeps().loadWasm,
  getVault = aetherDeps().getVault,
  subtle = globalThis.crypto?.subtle,
} = {}) {
  if (typeof text !== 'string') return { state: 'malformed' };
  if (text.length > MAX_DOSSIER_BYTES) return { state: 'too-large' };

  const blocks = extractDossierBlocks(text);
  if (!blocks) return { state: 'no-payload' };

  let payloadString, sig;
  try {
    payloadString = canonicalJson(JSON.parse(blocks.payloadText));
    sig = JSON.parse(blocks.signatureText);
  } catch (_) { return { state: 'malformed' }; }
  const parsed = parseDossierPayload(payloadString);
  if (!parsed.ok) return { state: 'malformed' };
  const payload = parsed.payload;

  if (!payload.signer || sig?.state !== 'signed' || typeof sig.sig !== 'string') return { state: 'unsigned', payload };
  if (!subtle) return { state: 'no-webcrypto', payload };

  let wasm;
  try { wasm = await loadWasm(); }
  catch (_) { return { state: 'wasm-unavailable', payload }; }

  const fp = payload.signer.fp;
  try {
    const pk = fromB64(payload.signer.pk);
    const ek = fromB64(payload.signer.ek);
    if ((await fingerprint(ek, pk, subtle)) !== fp) return { state: 'forged', payload };
    if (!wasm.mldsa65_verify(pk, signedMessage(payloadString), fromB64(sig.sig))) return { state: 'forged', payload };
  } catch (_) {
    return { state: 'forged', payload };
  }

  let yours = false;
  try { yours = (await (await getVault()).getIdentityIfExists())?.fp === fp; }
  catch (_) { yours = false; }
  return { state: 'verified', payload, fp, yours };
}
