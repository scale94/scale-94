import { describe, it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';
import { render, cleanup } from '@testing-library/react';
import { useSealRefresh } from '../useSealRefresh';
import { emit, _resetForTests } from '../../../observatory/observatoryBus';

function Probe({ onSeal }) { useSealRefresh(onSeal); return null; }

afterEach(() => { cleanup(); _resetForTests(); });

describe('useSealRefresh', () => {
  it('fires when the altar seals a kernel, and for nothing else', async () => {
    const onSeal = vi.fn();
    render(<Probe onSeal={onSeal} />);
    await act(async () => { emit('edge', 'kernel_ignited', { element: 'FIRE' }); });
    expect(onSeal).not.toHaveBeenCalled();
    await act(async () => { emit('edge', 'kernel_sealed', { hash: 'ab' }); });
    expect(onSeal).toHaveBeenCalledTimes(1);
  });

  it('stops listening on unmount', async () => {
    const onSeal = vi.fn();
    const { unmount } = render(<Probe onSeal={onSeal} />);
    unmount();
    await act(async () => { emit('edge', 'kernel_sealed', { hash: 'ab' }); });
    expect(onSeal).not.toHaveBeenCalled();
  });
});
