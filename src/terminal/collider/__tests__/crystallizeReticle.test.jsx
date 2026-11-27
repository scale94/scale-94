import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup, fireEvent } from '@testing-library/react';
import CrystallizeReticle from '../CrystallizeReticle.jsx';
import { CRYSTALLIZE_READY } from '../crystallizeState.js';

const FP = '63ad5b41' + '0123456789abcdef01234567';
const btn = (c) => c.querySelector('[data-crystallize-reticle] button');

function stubMotion(reduce) {
  window.matchMedia = vi.fn().mockImplementation((q) => ({
    matches: reduce && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {},
  }));
}

beforeEach(() => { vi.useFakeTimers(); stubMotion(false); });
afterEach(() => { cleanup(); vi.useRealTimers(); delete window.matchMedia; });

describe('CrystallizeReticle — crystallize condenses out of the crosshair', () => {
  it.each(['idle', 'selecting', 'accelerating', 'colliding'])('absent in %s', (phase) => {
    const { container } = render(<CrystallizeReticle phase={phase} state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    expect(container.querySelector('[data-crystallize-reticle]')).toBeNull();
  });

  it('present at result, a real button naming its label', () => {
    const { container } = render(<CrystallizeReticle phase="result" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    expect(btn(container).getAttribute('aria-label')).toBe('◈ CRYSTALLIZE');
    expect(btn(container).textContent).toContain('CRYSTALLIZE');
    expect(container.querySelector('[aria-live="polite"]').textContent).toBe('◈ CRYSTALLIZE');
  });

  it('only ready is clickable; every other state is a status', () => {
    const on = vi.fn();
    const { container, rerender } = render(<CrystallizeReticle phase="result" state={CRYSTALLIZE_READY} onCrystallize={on} />);
    fireEvent.click(btn(container));
    expect(on).toHaveBeenCalledTimes(1);
    expect(btn(container).getAttribute('aria-disabled')).toBe('false');
    for (const state of [{ status: 'sealing' }, { status: 'sealed', fp: FP }, { status: 'unsealed', reason: 'error' }]) {
      rerender(<CrystallizeReticle phase="result" state={state} onCrystallize={on} />);
      fireEvent.click(btn(container));
      expect(btn(container).getAttribute('aria-disabled')).toBe('true');
    }
    expect(on).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[aria-live="polite"]').textContent).toBe('UNSEALED — seal failed');
  });

  it('opens after the first frame with motion, at once under reduced motion', () => {
    const { container } = render(<CrystallizeReticle phase="result" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    const root = container.querySelector('[data-crystallize-reticle]');
    expect(root.getAttribute('data-motion')).toBe('animate');
    act(() => { vi.advanceTimersByTime(40); });
    expect(root.hasAttribute('data-open')).toBe(true);
    cleanup();
    stubMotion(true);
    const r2 = render(<CrystallizeReticle phase="result" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    const root2 = r2.container.querySelector('[data-crystallize-reticle]');
    expect(root2.getAttribute('data-motion')).toBe('instant');
    expect(root2.hasAttribute('data-open')).toBe(true);
  });

  it('dissolves for 180 ms when the phase leaves result, then unmounts', () => {
    const { container, rerender } = render(<CrystallizeReticle phase="result" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    act(() => { vi.advanceTimersByTime(40); });
    rerender(<CrystallizeReticle phase="idle" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    const root = container.querySelector('[data-crystallize-reticle]');
    expect(root).not.toBeNull();
    expect(root.hasAttribute('data-leaving')).toBe(true);
    expect(root.hasAttribute('data-open')).toBe(false);
    act(() => { vi.advanceTimersByTime(179); });
    expect(container.querySelector('[data-crystallize-reticle]')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(2); });
    expect(container.querySelector('[data-crystallize-reticle]')).toBeNull();
  });

  it('under reduced motion, leaving result unmounts at once', () => {
    stubMotion(true);
    const { container, rerender } = render(<CrystallizeReticle phase="result" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    rerender(<CrystallizeReticle phase="accelerating" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    expect(container.querySelector('[data-crystallize-reticle]')).toBeNull();
  });

  it('widens to hold its label (min 184 px), so no state overflows its brackets', () => {
    const { container, rerender } = render(<CrystallizeReticle phase="result" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    act(() => { vi.advanceTimersByTime(40); });
    const root = () => container.querySelector('[data-crystallize-reticle]');
    expect(root().style.width).toBe('184px');
    rerender(<CrystallizeReticle phase="result" state={{ status: 'unsealed', reason: 'wasm-unavailable' }} onCrystallize={() => {}} />);
    // 'UNSEALED — kernel did not load' = 30 chars × 7.6 px (Geist Mono 10px + 0.12em, measured) + 2 × 16 px
    expect(parseFloat(root().style.width)).toBeGreaterThanOrEqual(260);
  });

  it('keeps the fingerprint in the card badge\'s case (no CSS uppercase)', () => {
    const { container } = render(<CrystallizeReticle phase="result" state={{ status: 'sealed', fp: FP }} onCrystallize={() => {}} />);
    for (const el of container.querySelectorAll('[data-crystallize-reticle] *')) {
      expect(el.className?.toString?.() ?? '').not.toMatch(/\buppercase\b/);
    }
  });

  it('never wears white or the compile gold', () => {
    const { container } = render(<CrystallizeReticle phase="result" state={CRYSTALLIZE_READY} onCrystallize={() => {}} />);
    const html = container.innerHTML.toLowerCase();
    expect(html).not.toMatch(/#fff\b|#ffffff|\bwhite\b|fcd34d|255,\s*255,\s*255/);
    expect(html).toContain('217, 70, 239');
    expect(html).toContain('#f5d0fe');
  });
});
