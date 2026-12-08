// verdictPayload.js — the canonical payload a ledger verdict's Witness signs
// (river veins spec §4). The River Sovereign issues the ruling; the visitor's
// ML-DSA-65 key signs as Witness / Notary. Pure: modelled on
// scent/dossierPayload.js. The payload is stored as the exact string that was
// signed, so a later change here never breaks an old record.
import { canonicalJson } from '../lib/canonicalJson.js';
import { utf8, fromB64 } from '../lib/bytes.js';

export const VERDICT_KIND = 'scale94.ledger.verdict';
export const VERDICT_PAYLOAD_V = 1;
/** Domain separation: the WASM sign export takes no FIPS 204 context string. */
export const VERDICT_SIGN_PREFIX = 'scale94 ledger verdict v1\n';
/** "fletch": the author's wordplay on fletschen — pollution baring its teeth. Keep the spelling. */
export const WITNESS_LABEL = 'Ledger fletch · TESSERACT ML-DSA-65';

/** Why a verdict carries no witness signature, in words (card, exports). */
export const WITNESS_SIGN_LINES = Object.freeze({
  'wasm-unavailable': 'UNSIGNED — the kernel did not load',
  'no-identity': 'UNSIGNED — no witness key could be made in this browser',
  'self-verify-failed': 'UNSIGNED — the signature did not verify, so it was not kept',
  error: 'UNSIGNED — the signing failed',
});

/** (body, hash, witness|null) → canonical JSON string. witness = { pk, ek (base64), fp (hex) }. */
export function buildVerdictPayload(body, hash, witness) {
  return canonicalJson({
    v: VERDICT_PAYLOAD_V,
    kind: VERDICT_KIND,
    label: WITNESS_LABEL,
    hash,
    verdict: body,
    witness: witness ? { alg: 'ML-DSA-65', pk: witness.pk, ek: witness.ek, fp: witness.fp } : null,
  });
}

/** The exact bytes ML-DSA-65 signs and verifies: prefix ‖ payload. */
export function verdictSignedMessage(payloadString) {
  const pre = utf8(VERDICT_SIGN_PREFIX);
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
export function parseVerdictPayload(str) {
  const malformed = { ok: false, reason: 'malformed' };
  if (typeof str !== 'string') return malformed;
  let p;
  try { p = JSON.parse(str); } catch (_) { return malformed; }
  if (!isObj(p) || p.v !== VERDICT_PAYLOAD_V || p.kind !== VERDICT_KIND) return malformed;
  if (typeof p.hash !== 'string' || !/^[0-9a-f]{64}$/.test(p.hash)) return malformed;
  if (!isObj(p.verdict)) return malformed;
  const w = p.witness;
  if (w !== null && (!isObj(w) || w.alg !== 'ML-DSA-65' || !isB64(w.pk) || !isB64(w.ek) || typeof w.fp !== 'string')) return malformed;
  return { ok: true, payload: p };
}
