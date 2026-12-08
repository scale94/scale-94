import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { VOLATILE_LABEL } from '../../../lib/identityVault';
import VerdictCard from '../VerdictCard';

afterEach(cleanup);

const verdict = (coordinates) => ({
  hash: 'a'.repeat(64), status: 'REJECTED', dependency: 'sovereign', timestamp: '2026-04-02T21:00:00Z', coordinates,
  input: { temp: 20, do: 6, bod: 10, dt: 2, epi: 3, nitrate: 5, flow: 42, siteName: 'Test site' },
});

describe('VerdictCard coordinates', () => {
  it('marks a 0°, 0° legacy verdict UNLOCATED and keeps it in the archive', () => {
    const { container } = render(<VerdictCard verdict={verdict({ lat: 0, lon: 0 })} onExport={() => {}} />);
    const mark = container.querySelector('[data-coords="unlocated"]');
    expect(mark).toBeTruthy();
    expect(mark.textContent).toBe('UNLOCATED');
    expect(container.textContent).not.toContain('0.0000, 0.0000');
    expect(container.textContent).toContain('REJECTED');                 // the record is still listed
    expect(container.textContent).toContain('Test site');
  });

  it('shows normal coordinates otherwise, including a true 0.5°, 0°', () => {
    const berlin = render(<VerdictCard verdict={verdict({ lat: 52.52, lon: 13.405 })} onExport={() => {}} />);
    expect(berlin.container.textContent).toContain('52.5200, 13.4050');
    expect(berlin.container.querySelector('[data-coords="unlocated"]')).toBeNull();
    berlin.unmount();
    const near = render(<VerdictCard verdict={verdict({ lat: 0.5, lon: 0 })} onExport={() => {}} />);
    expect(near.container.textContent).toContain('0.5000, 0.0000');
    expect(near.container.textContent).not.toContain('UNLOCATED');
  });
});

const FP = '0123456789abcdef0123456789abcdef';
const witnessed = (signature) => ({
  ...verdict({ lat: 45.2, lon: 29.7 }), hashV: 2, payload: '{}', signature,
});
const SIGNED = { state: 'signed', alg: 'ML-DSA-65', sig: 'c2ln', fp: FP, volatile: false };

describe('VerdictCard witness', () => {
  it('names the witness by fingerprint under the exact label', () => {
    const { container } = render(<VerdictCard verdict={witnessed(SIGNED)} onExport={() => {}} verify={vi.fn()} />);
    expect(container.textContent).toContain('Ledger fletch · TESSERACT ML-DSA-65');
    expect(container.textContent).toContain('WITNESSED BY 0123 4567 89ab cdef…');
    expect(container.textContent).not.toContain(VOLATILE_LABEL);
  });

  it('says when the witness key is volatile', () => {
    const { container } = render(<VerdictCard verdict={witnessed({ ...SIGNED, volatile: true })} onExport={() => {}} verify={vi.fn()} />);
    expect(container.textContent).toContain(VOLATILE_LABEL);
  });

  it('shows why a hashV 2 verdict is unsigned', () => {
    const { container } = render(<VerdictCard verdict={witnessed({ state: 'unsigned', reason: 'wasm-unavailable' })} onExport={() => {}} verify={vi.fn()} />);
    expect(container.textContent).toContain('UNSIGNED — the kernel did not load');
  });

  it('a legacy verdict shows the legacy line and no VERIFY button', () => {
    const { container } = render(<VerdictCard verdict={verdict({ lat: 45.2, lon: 29.7 })} onExport={() => {}} verify={vi.fn()} />);
    expect(container.textContent).toContain('LEGACY — recorded before witness signing');
    expect(screen.queryByRole('button', { name: /verify/i })).toBeNull();
  });

  it('VERIFY runs once and shows the verified line, marked yours', async () => {
    const verify = vi.fn(async () => ({ state: 'verified', fp: FP, yours: true }));
    const rec = witnessed(SIGNED);
    const { container } = render(<VerdictCard verdict={rec} onExport={() => {}} verify={verify} />);
    fireEvent.click(screen.getByRole('button', { name: /verify/i }));
    await waitFor(() => expect(container.textContent).toContain('VERIFIED — unchanged since this witness key signed it'));
    expect(container.textContent).toContain(' · YOURS');
    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify).toHaveBeenCalledWith(rec);
  });

  it('VERIFY shows a forged result', async () => {
    const verify = vi.fn(async () => ({ state: 'forged' }));
    const { container } = render(<VerdictCard verdict={witnessed(SIGNED)} onExport={() => {}} verify={verify} />);
    fireEvent.click(screen.getByRole('button', { name: /verify/i }));
    await waitFor(() => expect(container.textContent).toContain('FORGED — the record does not match what its witness signed'));
  });

  it('a signed record with hashV deleted still shows its witness and VERIFY, not LEGACY', () => {
    const { hashV: _drop, ...stripped } = witnessed(SIGNED);
    const { container } = render(<VerdictCard verdict={stripped} onExport={() => {}} verify={vi.fn()} />);
    expect(container.textContent).not.toContain('LEGACY');
    expect(screen.getByRole('button', { name: /verify/i })).toBeTruthy();
  });
});
