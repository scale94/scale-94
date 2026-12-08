// signVerdict.js — the visitor's key signs the verdict as Witness (spec §4).
//
// (body, hash) → { payload, signature }. ML-DSA-65 over VERDICT_SIGN_PREFIX ‖
// payload with the shared identityVault key; a first verdict creates the key
// (getOrCreateIdentity, as sealAccordForSpine does). Self-verifies before
// keeping the signature and zeroes the unwrapped secrets. Never throws: a
// verdict that cannot be signed is stored UNSIGNED with a reason.
import { buildVerdictPayload, verdictSignedMessage } from './verdictPayload.js';
import { toB64 } from '../lib/bytes.js';
import { aetherDeps } from '../lib/aetherRuntime.js';

function unsigned(reason, body, hash) {
  let payload = null;
  try { payload = buildVerdictPayload(body, hash, null); } catch (_) { /* unbuildable body: stored without payload */ }
  return { payload, signature: { state: 'unsigned', reason } };
}

export async function signVerdict(body, hash, {
  loadWasm = aetherDeps().loadWasm,
  getVault = aetherDeps().getVault,
} = {}) {
  let wasm;
  try { wasm = await loadWasm(); }
  catch (_) { return unsigned('wasm-unavailable', body, hash); }

  let secrets = null;
  try {
    const vault = await getVault();
    const identity = await vault.getOrCreateIdentity();
    if (!identity) return unsigned('no-identity', body, hash);
    const payload = buildVerdictPayload(body, hash, {
      pk: toB64(identity.pk), ek: toB64(identity.ek), fp: identity.fp,
    });
    secrets = await vault.unwrapSecrets(identity);
    const msg = verdictSignedMessage(payload);
    const sig = wasm.mldsa65_sign(secrets.sk, msg);
    if (!wasm.mldsa65_verify(identity.pk, msg, sig)) return unsigned('self-verify-failed', body, hash);
    return {
      payload,
      signature: { state: 'signed', alg: 'ML-DSA-65', sig: toB64(sig), fp: identity.fp, volatile: !!identity.volatile },
    };
  } catch (e) {
    console.warn('[LEDGER] the verdict could not be witnessed:', e?.message ?? e);
    return unsigned('error', body, hash);
  } finally {
    if (secrets) { secrets.sk?.fill?.(0); secrets.dk?.fill?.(0); }
  }
}
