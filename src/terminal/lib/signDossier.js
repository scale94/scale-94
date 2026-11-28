// signDossier.js — the formula is signed at ignite (scent-aether P4 rulings 2–4).
//
// artifact → { dossierPayload (the exact canonical string), signature }.
// ML-DSA-65 over DOSSIER_SIGN_PREFIX ‖ payload, with the visitor's identity.
// The bridge verifies its own signature before handing it back, and zeroes the
// unwrapped secrets. Never throws: a signature that cannot be made is a named
// state, and the compile seals regardless (an unsigned formula is still real).
import { buildDossierPayload, signedMessage, SIGN_LINES } from '../scent/dossierPayload.js';
import { toB64 } from './bytes.js';
import { aetherDeps } from './aetherRuntime.js';

export { SIGN_LINES };

// An unsigned formula still exports with its name, and its payload names no
// signer: a key that did not sign is never written into it (final review M4/M5).
function unsigned(reason, artifact, cardName) {
  let dossierPayload = null;
  try { dossierPayload = buildDossierPayload(artifact, cardName, null); } catch (_) { /* a payload that cannot be built exports from the artifact later */ }
  return { dossierPayload, signature: { state: 'unsigned', reason } };
}

export async function signDossier(artifact, cardName, {
  loadWasm = aetherDeps().loadWasm,
  getVault = aetherDeps().getVault,
} = {}) {
  let wasm;
  try { wasm = await loadWasm(); }
  catch (_) { return unsigned('wasm-unavailable', artifact, cardName); }

  let secrets = null;
  try {
    const vault = await getVault();
    const identity = await vault.getIdentityIfExists();
    if (!identity) return unsigned('no-identity', artifact, cardName);
    const dossierPayload = buildDossierPayload(artifact, cardName, {
      pk: toB64(identity.pk), ek: toB64(identity.ek), fp: identity.fp,
    });
    secrets = await vault.unwrapSecrets(identity);
    const msg = signedMessage(dossierPayload);
    const sig = wasm.mldsa65_sign(secrets.sk, msg);
    if (!wasm.mldsa65_verify(identity.pk, msg, sig)) return unsigned('self-verify-failed', artifact, cardName);
    return {
      dossierPayload,
      signature: { state: 'signed', alg: 'ML-DSA-65', sig: toB64(sig), sigBytes: sig.length, pkBytes: identity.pk.length, fp: identity.fp },
    };
  } catch (e) {
    console.warn('[AETHER] the dossier could not be signed:', e?.message ?? e);
    return unsigned('error', artifact, cardName);
  } finally {
    if (secrets) { secrets.sk?.fill?.(0); secrets.dk?.fill?.(0); }
  }
}
