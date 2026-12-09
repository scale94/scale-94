import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  isMercuryKernelUnlocked, unlockMercuryKernel, relockMercuryKernel, subscribeMercuryKernel,
} from '../mercuryKernelUnlock';

beforeEach(() => { localStorage.clear(); relockMercuryKernel(); });

describe('mercuryKernelUnlock', () => {
  it('starts locked', () => {
    expect(isMercuryKernelUnlocked()).toBe(false);
  });

  it('ignores the old persisted flag: hidden by default', () => {
    localStorage.setItem('mercury_kernel_v1', '1');
    expect(isMercuryKernelUnlocked()).toBe(false);
  });

  it('unlock → locked round-trip, never written to storage', () => {
    unlockMercuryKernel();
    expect(isMercuryKernelUnlocked()).toBe(true);
    expect(localStorage.length).toBe(0);
    relockMercuryKernel();
    expect(isMercuryKernelUnlocked()).toBe(false);
  });

  it('subscribe fires on unlock and relock, and unsubscribes', () => {
    const fn = vi.fn();
    const off = subscribeMercuryKernel(fn);
    unlockMercuryKernel();
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    relockMercuryKernel();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
