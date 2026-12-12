import { describe, it, expect, vi } from 'vitest';
import { notifyPlanetShown, onPlanetShown } from '../planetShown';

describe('planetShown', () => {
  it('runs a waiting callback once when the planet shows', () => {
    const gl = {};
    const cb = vi.fn();
    onPlanetShown(gl, cb);
    expect(cb).not.toHaveBeenCalled();
    notifyPlanetShown(gl);
    notifyPlanetShown(gl);
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it('runs a late callback at once', () => {
    const gl = {};
    notifyPlanetShown(gl);
    const cb = vi.fn();
    onPlanetShown(gl, cb);
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it('is per renderer: a new context starts unshown, and an unsubscribed callback never runs', () => {
    const a = {}, b = {};
    notifyPlanetShown(a);
    const cb = vi.fn();
    const off = onPlanetShown(b, cb);
    off();
    notifyPlanetShown(b);
    expect(cb).not.toHaveBeenCalled();
  });
});
