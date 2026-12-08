// verifyVerdict.js — re-derive a stored verdict's witness signature (spec §4).
//
// A record carries its own witness key, so VERIFIED proves the record is
// unchanged since the holder of that key signed it — not who the holder is.
// The check, in order:
//   1. a true v1 record → legacy; one that lost hashV but kept payload/signature → forged
//   2. no signature → unsigned, unless the payload names a witness (relabelled → forged)
//   3. no WebCrypto / no kernel → cannot verify here
//   4. the record body re-hashes to record.hash = payload.hash, and the body
//      equals the verdict inside the signed payload (catches edits to either)
//   5. SHA-256(ek ‖ pk)[0..16] = witness fp = signature fp
//   6. ML-DSA-65 over VERDICT_SIGN_PREFIX ‖ payload under that pk
// Never throws.
import { canonicalJson } from '../lib/canonicalJson.js';
import { fromB64 } from '../lib/bytes.js';
import { fingerprint } from '../lib/identityVault.js';
import { aetherDeps } from '../lib/aetherRuntime.js';
import { hashVerdict, verdictBody, HASH_V } from './verdictModel.js';
import { parseVerdictPayload, verdictSignedMessage } from './verdictPayload.js';

export const VERDICT_VERIFY_LINES = Object.freeze({
  verified: 'VERIFIED — unchanged since this witness key signed it · a signature names a key, not a person',
  forged: 'FORGED — the record does not match what its witness signed',
  unsigned: 'UNSIGNED — this verdict carries no witness signature',
  legacy: 'LEGACY — recorded before witness signing; its hash predates hashV 2',
  'wasm-unavailable': 'CANNOT VERIFY HERE — the kernel did not load',
  'no-webcrypto': 'CANNOT VERIFY HERE — this origin has no WebCrypto',
});

/**
 * A true v1 record: no hashV and nothing of witness signing. A record that has
 * lost its hashV but still carries a payload or signature was downgraded, and
 * is checked (and fails) as a signed record instead of passing as LEGACY.
 */
export function isLegacyRecord(record) {
  return !!record && !(record.hashV >= HASH_V) && record.payload == null && record.signature == null;
}

// A payload that names a witness: the record was signed, whatever its signature field now says.
const namesWitness = (payloadString) => {
  const p = parseVerdictPayload(payloadString);
  return p.ok && p.payload.witness !== null;
};

export async function verifyVerdict(record, {
  loadWasm = aetherDeps().loadWasm,
  getVault = aetherDeps().getVault,
  subtle = globalThis.crypto?.subtle,
} = {}) {
  if (!record) return { state: 'legacy' };
  if (isLegacyRecord(record)) return { state: 'legacy' };
  if (!(record.hashV >= HASH_V)) return { state: 'forged' };   // downgraded: hashV removed
  const signature = record.signature;
  if (signature?.state !== 'signed' || typeof signature.sig !== 'string') {
    return namesWitness(record.payload) ? { state: 'forged' } : { state: 'unsigned' };
  }
  if (!subtle) return { state: 'no-webcrypto' };

  let wasm;
  try { wasm = await loadWasm(); }
  catch (_) { return { state: 'wasm-unavailable' }; }

  const forged = { state: 'forged' };
  try {
    const parsed = parseVerdictPayload(record.payload);
    if (!parsed.ok || !parsed.payload.witness) return forged;
    const { payload } = parsed;
    const hash = await hashVerdict(record);
    if (hash !== record.hash || hash !== payload.hash) return forged;
    if (canonicalJson(verdictBody(record)) !== canonicalJson(payload.verdict)) return forged;

    const { pk: pkB64, ek: ekB64, fp } = payload.witness;
    const pk = fromB64(pkB64);
    if ((await fingerprint(fromB64(ekB64), pk, subtle)) !== fp || signature.fp !== fp) return forged;
    if (!wasm.mldsa65_verify(pk, verdictSignedMessage(record.payload), fromB64(signature.sig))) return forged;

    let yours = false;
    try { yours = (await (await getVault()).getIdentityIfExists())?.fp === fp; }
    catch (_) { yours = false; }
    return { state: 'verified', fp, yours };
  } catch (_) {
    return forged;
  }
}
