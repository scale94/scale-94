// verdictRecord.js — the record storeVerdict persists (spec §4):
// { ...body, hash, hashV: 2, payload, signature }. The body is the hashed and
// signed part (non-finite readings already null), so the stored record re-hashes
// to its own hash. Signing never loses a verdict: a rejection stores it UNSIGNED.
import { hashVerdict, verdictBody, HASH_V } from './verdictModel.js';
import { signVerdict } from './signVerdict.js';

export async function buildVerdictRecord(verdict, { sign = signVerdict } = {}) {
  const body = verdictBody(verdict);
  const hash = await hashVerdict(body);
  let witnessed;
  try { witnessed = await sign(body, hash); }
  catch (_) { witnessed = { payload: null, signature: { state: 'unsigned', reason: 'error' } }; }
  return { ...body, hash, hashV: HASH_V, payload: witnessed.payload, signature: witnessed.signature };
}
