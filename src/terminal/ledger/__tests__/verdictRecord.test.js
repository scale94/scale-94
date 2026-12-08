// buildVerdictRecord (river veins piece 1): the record storeVerdict persists.
import { describe, it, expect, vi } from 'vitest';
import { hashVerdict, verdictBody } from '../verdictModel.js';
import { buildVerdictRecord } from '../verdictRecord.js';

const VERDICT = {
  status: 'REJECTED', coordinates: { lat: 45.2, lon: 29.7 }, timestamp: '2026-12-08T12:00:00.000Z',
  input: { do: 4.1, flow: 40 },
};
const SIGNED = { payload: '{"p":1}', signature: { state: 'signed', alg: 'ML-DSA-65', sig: 'c2ln', fp: 'ab', volatile: false } };

describe('buildVerdictRecord', () => {
  it('carries hashV 2, the canonical hash and the witness signature', async () => {
    const sign = vi.fn(async () => SIGNED);
    const rec = await buildVerdictRecord(VERDICT, { sign });
    const hash = await hashVerdict(VERDICT);
    expect(rec.hashV).toBe(2);
    expect(rec.hash).toBe(hash);
    expect(sign).toHaveBeenCalledWith(verdictBody(VERDICT), hash);
    expect(rec.payload).toBe(SIGNED.payload);
    expect(rec.signature).toEqual(SIGNED.signature);
    expect(rec.status).toBe('REJECTED');
    expect(rec.input).toEqual({ do: 4.1, flow: 40 });
  });

  it('still builds the record when signing rejects', async () => {
    const rec = await buildVerdictRecord(VERDICT, { sign: async () => { throw new Error('boom'); } });
    expect(rec.hash).toBe(await hashVerdict(VERDICT));
    expect(rec.payload).toBeNull();
    expect(rec.signature).toEqual({ state: 'unsigned', reason: 'error' });
  });

  it('stores a non-finite reading as null, matching what was hashed', async () => {
    const v = { ...VERDICT, input: { do: NaN } };
    const rec = await buildVerdictRecord(v, { sign: async () => SIGNED });
    expect(rec.input.do).toBeNull();
    expect(rec.hash).toBe(await hashVerdict(rec));
  });
});
