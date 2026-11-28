// A seal in flight when the visitor resets must not resurrect the old card, and
// a second click while sealing must not start a second seal (P4 ruling 0f).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup, fireEvent } from '@testing-library/react';

const wasmMock = vi.fn();
vi.mock('../../../wasm/wasmSingleton', () => ({ loadWasm: (...a) => wasmMock(...a) }));
const sealMock = vi.fn();
vi.mock('../../lib/sealAccordForSpine.js', () => ({ sealAccordForSpine: (...a) => sealMock(...a) }));

import { ALL_DOMAINS } from '../domains.js';
import LatentCollider from '../../views/LatentCollider';
import { loadWasmNode } from '../../../../tests/helpers/loadWasmNode.js';

const FP = '63ad5b41' + '0123456789abcdef01234567';
const gridButton = (root, short) => [...root.querySelectorAll('button[title]')]
  .find((b) => (b.querySelector('.font-bold')?.textContent ?? '').toUpperCase() === short);
const reticle = (c) => c.querySelector('[data-crystallize-reticle] button');
const bottom = (c) => c.querySelector('[data-crystallize-bottom]');
const resetButton = (c) => [...c.querySelectorAll('button')].find((b) => b.textContent.trim() === 'RESET');

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

async function collide(root) {
  act(() => { gridButton(root, 'OSTROM').click(); });
  act(() => { gridButton(root, 'CU').click(); });
  // stepped: the colliding → result timer is armed mid-run, after the WASM promise
  for (let i = 0; i < 6; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
}

beforeEach(() => {
  vi.useFakeTimers();
  wasmMock.mockReset();
  wasmMock.mockResolvedValue(loadWasmNode());
  sealMock.mockReset();
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('LatentCollider — crystallize from the crosshair', () => {
  it('both triggers share one state; a second click while sealing starts no second seal', async () => {
    const d = deferred();
    sealMock.mockReturnValue(d.promise);
    const { container } = render(<LatentCollider />);
    await collide(container);
    expect(reticle(container)).not.toBeNull();
    expect(bottom(container).textContent).toContain('◈ CRYSTALLIZE');
    fireEvent.click(reticle(container));
    expect(reticle(container).textContent).toContain('SEALING…');
    expect(bottom(container).textContent).toContain('SEALING…');
    fireEvent.click(reticle(container));
    fireEvent.click(bottom(container));
    await act(async () => {}); // seals start on the chain's next microtask
    expect(sealMock).toHaveBeenCalledTimes(1);
    const nameOf = (short) => ALL_DOMAINS.find((x) => x.short.toUpperCase() === short).name;
    expect(sealMock.mock.calls[0][0].pair).toBe(`${nameOf('OSTROM')} × ${nameOf('CU')}`);
    await act(async () => { d.resolve({ state: 'sealed', fp: FP }); await vi.advanceTimersByTimeAsync(50); });
    expect(reticle(container).textContent).toContain('✓ SEALED · FP 63ad 5b41');
    expect(bottom(container).textContent).toContain('RE-CRYSTALLIZE');
  });

  it('a reset while sealing leaves no ghost card, and the next collision starts ready', async () => {
    const d = deferred();
    sealMock.mockReturnValue(d.promise);
    const { container } = render(<LatentCollider />);
    await collide(container);
    fireEvent.click(reticle(container));
    act(() => { resetButton(container).click(); });
    expect(container.querySelector('[data-crystallize-reticle]')).not.toBeNull(); // dissolving
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(container.querySelector('[data-crystallize-reticle]')).toBeNull();
    expect(container.textContent).not.toContain('SEALING…');
    // The old seal lands only once the next collision has settled: it must not
    // claim the new result, and its card must not appear.
    await collide(container);
    await act(async () => { d.resolve({ state: 'sealed', fp: FP }); await vi.advanceTimersByTimeAsync(500); });
    expect(reticle(container).textContent).toContain('◈ CRYSTALLIZE');
    expect(container.textContent).not.toContain('SEALED · ML-KEM-768');
    expect(sealMock).toHaveBeenCalledTimes(1);
  });

  it('a seal started after RESET never starts before the older one settles (newest accord wins the spine)', async () => {
    const d = deferred();
    sealMock.mockReturnValueOnce(d.promise).mockResolvedValue({ state: 'sealed', fp: FP });
    const { container } = render(<LatentCollider />);
    await collide(container);
    fireEvent.click(reticle(container));
    act(() => { resetButton(container).click(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    await collide(container);
    fireEvent.click(reticle(container));
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(sealMock).toHaveBeenCalledTimes(1);
    expect(reticle(container).textContent).toContain('SEALING…');
    await act(async () => { d.resolve({ state: 'sealed', fp: 'ffff0000' + FP.slice(8) }); await vi.advanceTimersByTimeAsync(50); });
    expect(sealMock).toHaveBeenCalledTimes(2);
    expect(reticle(container).textContent).toContain('✓ SEALED · FP 63ad 5b41');
  });
});
