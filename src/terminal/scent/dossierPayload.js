// dossierPayload.js — the canonical payload the dossier carries and ML-DSA-65
// signs (scent-aether P4 rulings 1–3).
//
// Pure. The payload is canonical JSON (keys sorted at every depth), built once
// at ignite and stored as the exact string that was signed: export embeds that
// string byte for byte, so a later change here can never break an old dossier.
// The visible dossier and the /CRYPTOGRAPHY verifier both render from it.
import { canonicalJson } from '../lib/canonicalJson.js';
import { utf8, fromB64 } from '../lib/bytes.js';

export const DOSSIER_KIND = 'scale94.quintessence.dossier';
export const DOSSIER_V = 1;
/** Why a formula is unsigned, in words (the reveal, the dossier, the verifier). */
export const SIGN_LINES = Object.freeze({
  'wasm-unavailable': 'UNSIGNED — the kernel did not load',
  'no-identity': 'UNSIGNED — no identity is held in this browser',
  'self-verify-failed': 'UNSIGNED — the signature did not verify, so it was not kept',
  error: 'UNSIGNED — the signing failed',
});

/** Domain separation: the WASM sign export takes no FIPS 204 context string. */
export const DOSSIER_SIGN_PREFIX = 'scale94 quintessence dossier v1\n';

/**
 * (artifact, cardName, signer) → canonical JSON string.
 * `artifact` is a compiled kernel with `formula`; `signer` is { pk, ek, fp } (base64, base64, hex).
 */
export function buildDossierPayload(artifact, cardName, signer) {
  const m = artifact.meta ?? {};
  return canonicalJson({
    v: DOSSIER_V,
    kind: DOSSIER_KIND,
    name: cardName ?? null,
    // The collided domains. No key when unknown, so older payloads rebuild unchanged.
    ...(artifact.collision?.pair ? { pair: artifact.collision.pair } : {}),
    build: {
      hash: artifact.hash, compiledAt: m.compiledAt, verdict: m.verdict,
      element: m.element, daemon: m.daemon, atom: m.atom,
    },
    formula: artifact.formula,
    source: artifact.source,
    // A legacy (pre-P4) artifact exports unsigned and names no signer (ruling 6).
    signer: signer ? { alg: 'ML-DSA-65', pk: signer.pk, ek: signer.ek, fp: signer.fp } : null,
  });
}

/** The exact bytes ML-DSA-65 signs and verifies. */
export function signedMessage(payloadString) {
  const pre = utf8(DOSSIER_SIGN_PREFIX);
  const body = utf8(payloadString);
  const out = new Uint8Array(pre.length + body.length);
  out.set(pre, 0);
  out.set(body, pre.length);
  return out;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isB64 = (s) => {
  if (typeof s !== 'string' || s.length === 0) return false;
  try { fromB64(s); return true; } catch (_) { return false; }
};

/** string → { ok:true, payload } | { ok:false, reason:'malformed' }. Never throws. */
export function parseDossierPayload(str) {
  const malformed = { ok: false, reason: 'malformed' };
  let p;
  try { p = JSON.parse(str); } catch (_) { return malformed; }
  if (!isObj(p) || p.v !== DOSSIER_V || p.kind !== DOSSIER_KIND) return malformed;
  const s = p.signer;
  if (s !== null && (!isObj(s) || s.alg !== 'ML-DSA-65' || !isB64(s.pk) || !isB64(s.ek))) return malformed;
  if (s !== null && (typeof s.fp !== 'string' || !/^[0-9a-f]{32}$/.test(s.fp))) return malformed;
  if (!isObj(p.formula) || typeof p.source !== 'string' || !isObj(p.build)) return malformed;
  return { ok: true, payload: p };
}
