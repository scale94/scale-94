import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElementPress, HOLD_MS } from '../elementPress';

// Author ruling 2026-12-11: every click lights and throws; only a press-and-hold on the lit element goes back to neutral.
describe('element press', () => {
  let light, fire, press;
  beforeEach(() => {
    vi.useFakeTimers();
    light = vi.fn(); fire = vi.fn();
    press = createElementPress();
  });
  afterEach(() => vi.useRealTimers());
  const down = (lit, phase = 'thermal') => press.down(phase, lit, 5, 6, { light, fire });

  it('an unlit element lights and throws at once', () => {
    down(false);
    expect(light).toHaveBeenCalledWith('thermal');
    expect(fire).toHaveBeenCalledWith('thermal', 5, 6);
    vi.advanceTimersByTime(HOLD_MS * 3);
    press.up();
    expect(light).toHaveBeenCalledTimes(1);
    expect(fire).toHaveBeenCalledTimes(1);
  });
  it('a click on the lit element throws and stays lit', () => {
    down(true);
    vi.advanceTimersByTime(HOLD_MS - 1);
    press.up();
    vi.advanceTimersByTime(HOLD_MS);
    expect(fire).toHaveBeenCalledTimes(1);
    expect(light).not.toHaveBeenCalled();
  });
  it('holding the lit element releases it, and throws nothing', () => {
    down(true);
    vi.advanceTimersByTime(HOLD_MS);
    press.up();
    expect(light).toHaveBeenCalledWith('thermal');
    expect(light).toHaveBeenCalledTimes(1);
    expect(fire).not.toHaveBeenCalled();
  });
  it('a press that slides away or turns into a scroll does neither', () => {
    down(true);
    press.cancel();
    vi.advanceTimersByTime(HOLD_MS * 2);
    press.up();
    expect(light).not.toHaveBeenCalled();
    expect(fire).not.toHaveBeenCalled();
  });
  it('a second finger takes over without leaving the first hold armed', () => {
    down(true, 'thermal');
    vi.advanceTimersByTime(100);
    down(false, 'air');
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(light.mock.calls).toEqual([['air']]);
  });
});
