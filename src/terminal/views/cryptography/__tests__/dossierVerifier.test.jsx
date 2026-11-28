// /CRYPTOGRAPHY → verify a dossier: the component (P4 ruling 12). The crypto is
// pinned with real WASM in lib/__tests__/verifyDossier.test.js; here a stub.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import DossierVerifier from '../DossierVerifier.jsx';
import { VERIFY_LINES, MAX_DOSSIER_BYTES } from '../../../lib/verifyDossier.js';

afterEach(cleanup);

const FP = '63ad5b41' + '0123456789abcdef01234567';
const EVIL = '</script><img src=x onerror=alert(1)>';
const PAYLOAD = {
  name: EVIL,
  build: { hash: 'ff2fedef' + '0'.repeat(56), compiledAt: '2026-11-28T12:00:00.000Z', verdict: 'PLOMO', element: 'EARTH' },
  formula: { batches: { small: {
    state: 'ok', batch: { grams: 7, vialMl: 10 }, alcoholGrams: 5.21,
    rows: [{ materialId: 'iso-e-super', name: 'Iso E Super', grams: 0.42, layer: 'base', cas: '54464-57-2', stock: 1 }],
    log: ['/LUNAR SMOKE DISSOLUTION → 7 weeks in the dark'],
  } } },
};
const file = (text, name = 'quintessence-ff2fedef-7g.html') => new File([text], name, { type: 'text/html' });
async function pick(c, f) {
  const input = c.querySelector('input[type="file"]');
  await act(async () => { fireEvent.change(input, { target: { files: [f] } }); });
  await act(async () => { await Promise.resolve(); });
}

describe('DossierVerifier', () => {
  it('verified + yours: the integrity line, the signer fp, and the payload — rendered as text', async () => {
    const verify = vi.fn(async () => ({ state: 'verified', payload: PAYLOAD, fp: FP, yours: true }));
    const { container } = render(<DossierVerifier verify={verify} />);
    await pick(container, file('<html>dossier</html>'));
    expect(verify).toHaveBeenCalledWith('<html>dossier</html>');
    const t = container.textContent;
    expect(t).toContain(VERIFY_LINES.verified);
    expect(t).toContain('FP 63ad 5b41 0123 4567 89ab cdef 0123 4567');
    expect(t).toContain('this is your identity');
    expect(t).toContain(EVIL);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(t).toContain('Iso E Super');
    expect(t).toContain('0.42 g');
    expect(t).toContain('/LUNAR SMOKE DISSOLUTION → 7 weeks in the dark');
  });

  it('verified elsewhere: not the identity held in this browser', async () => {
    const { container } = render(<DossierVerifier verify={async () => ({ state: 'verified', payload: PAYLOAD, fp: FP, yours: false })} />);
    await pick(container, file('x'));
    expect(container.textContent).toContain('not the identity held in this browser');
  });

  it('forged: names it, and labels whatever it shows as NOT VERIFIED', async () => {
    const { container } = render(<DossierVerifier verify={async () => ({ state: 'forged', payload: PAYLOAD })} />);
    await pick(container, file('x'));
    expect(container.textContent).toContain(VERIFY_LINES.forged);
    expect(container.textContent).toContain('NOT VERIFIED');
    expect(container.textContent).not.toContain('this is your identity');
  });

  it('a file over 4 MiB is refused unread', async () => {
    const verify = vi.fn();
    const { container } = render(<DossierVerifier verify={verify} />);
    const big = file('x');
    Object.defineProperty(big, 'size', { value: MAX_DOSSIER_BYTES + 1 });
    await pick(container, big);
    expect(verify).not.toHaveBeenCalled();
    expect(container.textContent).toContain(VERIFY_LINES['too-large']);
  });

  it('a dropped file is verified like a picked one', async () => {
    const verify = vi.fn(async () => ({ state: 'no-payload' }));
    const { container } = render(<DossierVerifier verify={verify} />);
    const zone = container.querySelector('[data-testid="dossier-drop"]');
    await act(async () => { fireEvent.drop(zone, { dataTransfer: { files: [file('dropped')] } }); });
    await act(async () => { await Promise.resolve(); });
    expect(verify).toHaveBeenCalledWith('dropped');
    expect(container.textContent).toContain(VERIFY_LINES['no-payload']);
  });

  it('never injects HTML', () => {
    const src = readFileSync('src/terminal/views/cryptography/DossierVerifier.jsx', 'utf8');
    expect(src).not.toMatch(/dangerouslySetInnerHTML|innerHTML|<iframe|createObjectURL|srcDoc/);
  });

  // final review I1: a crafted payload must never take the tab down
  it.each([
    ['a batch with no numbers', { ...PAYLOAD, formula: { batches: { small: { state: 'ok', batch: {} } } } }],
    ['rows that are not an array', { ...PAYLOAD, formula: { batches: { small: { ...PAYLOAD.formula.batches.small, rows: 'x' } } } }],
    ['a row with no grams', { ...PAYLOAD, formula: { batches: { small: { ...PAYLOAD.formula.batches.small, rows: [{ name: 'x' }] } } } }],
    ['an object as the name', { ...PAYLOAD, name: { evil: true }, build: { verdict: {}, hash: 7 } }],
    ['batches that are not an object', { ...PAYLOAD, formula: { batches: 3 } }],
  ])('%s renders, never throws', async (_, payload) => {
    const { container } = render(<DossierVerifier verify={async () => ({ state: 'unsigned', payload })} />);
    await pick(container, file('x'));
    expect(container.querySelector('[data-testid="dossier-verifier"]')).not.toBeNull();
    expect(container.textContent).toContain(VERIFY_LINES.unsigned);
  });

  it('a malformed bench is named, not guessed', async () => {
    const payload = { ...PAYLOAD, formula: { batches: { small: { state: 'ok', batch: {} } } } };
    const { container } = render(<DossierVerifier verify={async () => ({ state: 'unsigned', payload })} />);
    await pick(container, file('x'));
    expect(container.textContent).toContain('this batch could not be read');
  });

  // final review I2 + M11: VERIFIED attests the payload, not the page; the view is the bench
  it('VERIFIED says the page around the payload is not checked, and shows every batch with CAS, stock and IFRA', async () => {
    const both = { ...PAYLOAD, formula: { batches: {
      small: { ...PAYLOAD.formula.batches.small, ifra: [{ materialId: 'iso-e-super', ok: true, neatPct: 0.06, limitPct: 21.4 }] },
      large: { ...PAYLOAD.formula.batches.small, batch: { grams: 10, vialMl: 15 }, rows: [{ ...PAYLOAD.formula.batches.small.rows[0], grams: 0.6 }], ifra: [] },
    } } };
    const { container } = render(<DossierVerifier verify={async () => ({ state: 'verified', payload: both, fp: FP, yours: true })} />);
    await pick(container, file('x'));
    const t = container.textContent;
    expect(VERIFY_LINES.verified).toContain('the page around it is not checked');
    expect(t).toContain('weigh from the values below');
    expect(t).toContain('7.00 g · 10 ml');
    expect(t).toContain('10.00 g · 15 ml');
    expect(t).toContain('0.60 g');
    expect(t).toContain('CAS 54464-57-2 · neat');
    expect(t).toContain('✓ Iso E Super · 0.0600% of 21.4%');
  });

  it('identical log lines both render', async () => {
    const payload = { ...PAYLOAD, formula: { batches: { small: { ...PAYLOAD.formula.batches.small, log: ['same', 'same'] } } } };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(<DossierVerifier verify={async () => ({ state: 'verified', payload, fp: FP, yours: true })} />);
    await pick(container, file('x'));
    expect(container.textContent.match(/same/g)).toHaveLength(2);
    expect(err.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false);
    err.mockRestore();
  });
});
