import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { installRecordingGL } from '../../../../gl/__tests__/recordingGL';
import { OCEAN_GRID, DT_DAYS } from '../../../../ledger/ocean/grid';
import { diffusionSchedule, EDDY_DIFFUSIVITY_KM2_DAY } from '../../../../ledger/ocean/referenceStep';
import { createStepClock } from '../../../../ledger/ocean/clock';
import { REDUCED_MOTION_DAYS, WARMUP_STEPS_PER_FRAME } from '../oceanDriver';
import { FLARE_PX, MODE_LABEL, PARTICLE_PX, PROBE_HINT, PROBE_TAP_HOLD_MS, formatClock, describeSites } from '../hudFormat';
import { verdictSources, verdictSourceSpec, buildSource, ghostSourceSpec, SPLAT_SIGMA_CELLS } from '../../../../ledger/ocean/sources';
import { SEAL_FLARE_MS } from '../clockEase';
import { packSourceRows } from '../../../../ledger/ocean/gpu/gpuData';
import { getOceanWorld } from '../../../../ledger/ocean/oceanWorld';
import {
  prepareRiver, fillParticles, PARTICLES_PER_RIVER, FLOATS_PER_PARTICLE, MIN_CYCLE_S,
} from '../../../../ledger/ocean/riverStage';
import { flowPhases } from '../../../../ledger/ocean/flowPhase';
import { OCEAN_FLOW, OCEAN_ISOLATE } from '../../../../ledger/ocean/gpu/palette';
import { FRAME_MS as CAMERA_MS } from '../camera';
import { PULSE, PULSE_VETO } from '../../../../ledger/ocean/veinPulse';
import { buildVeins } from '../../../../ledger/ocean/veinGeometry';
import LedgerOcean from '../LedgerOcean';

const FRAME_MS = 16;
const FLOAT = ['EXT_color_buffer_float'];
const WARM_FRAMES = Math.ceil(REDUCED_MOTION_DAYS / DT_DAYS / WARMUP_STEPS_PER_FRAME);

let rec = null;
afterEach(() => {
  cleanup();
  rec?.restore();
  rec = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const count = (name) => rec.log.filter((e) => e[0] === name).length;
// One composite paint = one uRes upload (no sim program has uRes).
const paints = () => rec.log.filter(([n, loc]) => n === 'uniform2f' && /:uRes$/.test(String(loc))).length;
// Sim passes and the composite are full-screen strips; vein ribbons are strips too, one per uCoreFrac upload.
const veinDraws = () => rec.log.filter(([n, loc]) => n === 'uniform1f' && /:uCoreFrac$/.test(String(loc))).length;
const quads = () => rec.log.filter((e) => e[0] === 'drawArrays' && e[1] === rec.gl.TRIANGLE_STRIP).length - veinDraws();
const pointDraws = () => rec.log.filter((e) => e[0] === 'drawArrays' && e[1] === rec.gl.POINTS);
// Parcel uploads are DYNAMIC_DRAW; the vein ribbons upload STATIC_DRAW.
const particleUploads = () => rec.log.filter((e) => e[0] === 'bufferData' && Array.isArray(e[2]) && e[2].length >= FLOATS_PER_PARTICLE && e[3] === rec.gl.DYNAMIC_DRAW);
const reduceMotion = () => vi.stubGlobal('matchMedia', (q) => ({
  matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {},
}));

// Fake rAF/performance/timers on one clock, the recording GL stub, and a
// frame pump. Every frame is FRAME_MS of wall time.
function mountLive(ui, { extensions = FLOAT } = {}) {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'],
  });
  rec = installRecordingGL({ version: 2, extensions });
  const out = render(ui);
  const frames = (n) => {
    for (let f = 0; f < n; f++) act(() => { vi.advanceTimersByTime(FRAME_MS); });
  };
  return { ...out, frames };
}

describe('LedgerOcean', () => {
  it('runs the GPU ocean when float targets exist', () => {
    rec = installRecordingGL({ version: 2, extensions: FLOAT });
    render(<LedgerOcean width={512} height={256} />);
    expect(screen.getByLabelText(/Ledger ocean/)).toBeTruthy();
    expect(screen.queryByText(MODE_LABEL.static)).toBeNull();
    expect(rec.log.some((e) => e[0] === 'framebufferTexture2D')).toBe(true);
    expect(rec.log.some((e) => e[0] === 'drawArrays')).toBe(true);
  });

  it('falls back to a static coastline without float targets', () => {
    rec = installRecordingGL({ version: 2 });
    render(<LedgerOcean width={512} height={256} />);
    expect(screen.getByText(MODE_LABEL.static)).toBeTruthy();
    expect(rec.log.some((e) => e[0] === 'framebufferTexture2D')).toBe(false);
    expect(rec.log.some((e) => e[0] === 'drawArrays')).toBe(true);
  });

  it('says so when there is no WebGL2 at all', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    render(<LedgerOcean width={512} height={256} />);
    expect(screen.getByText(MODE_LABEL.unsupported)).toBeTruthy();
  });

  it('falls back to the static coastline, with nothing leaked, when a sim program fails to build', () => {
    rec = installRecordingGL({ version: 2, extensions: FLOAT });
    let links = 0;
    // link 1 = the host's display program; 2..6 = the five sim programs. Fail the 3rd sim program.
    rec.gl.getProgramParameter = () => { links += 1; return links !== 4; };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<LedgerOcean width={512} height={256} />);
    expect(screen.getByText(MODE_LABEL['static-shader'])).toBeTruthy();
    expect(screen.queryByText(MODE_LABEL.unsupported)).toBeNull();
    expect(count('createProgram')).toBe(count('deleteProgram') + 1);
    expect(count('createFramebuffer')).toBe(count('deleteFramebuffer'));
    expect(count('createTexture')).toBe(count('deleteTexture') + 2);
    expect(count('drawArrays')).toBe(1);
  });
});

describe('LedgerOcean lifecycle', () => {
  it('steps the sim on the frame loop by wall time, not frame count', () => {
    const days = [];
    const m = mountLive(<LedgerOcean width={512} height={256} onFrame={(d) => days.push(d)} />);
    const drawsAtMount = quads();
    const FRAMES = 60;
    m.frames(FRAMES);
    const clock = createStepClock();
    let expected = 0;
    for (let f = 0; f < FRAMES; f++) expected += clock.advance(Math.min(FRAME_MS / 1000, 0.05) * 1000, 9);
    expect(expected).toBeGreaterThanOrEqual(30);
    expect(days).toHaveLength(FRAMES + 1);            // mount draw + one per frame
    expect(days.at(-1)).toBeCloseTo(expected * DT_DAYS, 9);
    const { sub } = diffusionSchedule(OCEAN_GRID, DT_DAYS, EDDY_DIFFUSIVITY_KM2_DAY);
    // Each step: advect, correct, final, `sub` diffusion passes, react. Plus one composite per frame.
    expect(quads() - drawsAtMount).toBe(expected * (4 + sub) + FRAMES);
    expect(paints()).toBe(FRAMES + 1);
  });

  it('resizes in place: no teardown, no lost context, no second program build', () => {
    const m = mountLive(<LedgerOcean width={512} height={256} />);
    const programsAtMount = count('createProgram');
    m.rerender(<LedgerOcean width={300} height={150} />);
    m.frames(2);
    const canvas = screen.getByLabelText(/Ledger ocean/);
    expect(count('loseContext')).toBe(0);
    expect(count('createProgram')).toBe(programsAtMount);
    expect(canvas.width).toBe(300);   // jsdom devicePixelRatio = 1
    expect(canvas.height).toBe(150);
    expect(rec.log).toContainEqual(['viewport', 0, 0, 300, 150]);
    expect(screen.queryByText(MODE_LABEL.unsupported)).toBeNull();
  });

  it('suspends on a lost context and rebuilds on a fresh canvas when it is restored', () => {
    const m = mountLive(<LedgerOcean width={512} height={256} />);
    const first = screen.getByLabelText(/Ledger ocean/);
    const programs = count('createProgram');
    const lost = new Event('webglcontextlost', { cancelable: true });
    act(() => { first.dispatchEvent(lost); });
    expect(lost.defaultPrevented).toBe(true);          // required for the browser to ever restore
    expect(screen.getByText(MODE_LABEL.lost)).toBeTruthy();
    const drawsWhileLost = count('drawArrays');
    m.frames(5);
    expect(count('drawArrays')).toBe(drawsWhileLost);   // nothing is drawn into a dead context
    act(() => { first.dispatchEvent(new Event('webglcontextrestored')); });
    const second = screen.getByLabelText(/Ledger ocean/);
    expect(second).not.toBe(first);
    expect(count('createProgram')).toBe(2 * programs);
    expect(screen.queryByText(MODE_LABEL.lost)).toBeNull();
    m.frames(2);
    expect(count('drawArrays')).toBeGreaterThan(drawsWhileLost);
  });

  it('spreads the reduced-motion warm-up over frames and paints once it is settled', () => {
    reduceMotion();
    const days = [];
    const m = mountLive(<LedgerOcean width={512} height={256} onFrame={(d) => days.push(d)} />);
    expect(days[0]).toBeCloseTo(WARMUP_STEPS_PER_FRAME * DT_DAYS, 9); // the mount draw ran one chunk
    expect(paints()).toBe(0);
    m.frames(WARM_FRAMES + 5);
    expect(days.at(-1)).toBeCloseTo(REDUCED_MOTION_DAYS, 9);
    expect(paints()).toBe(1);
    m.frames(10);
    expect(paints()).toBe(1);                                         // held: no repaint without a reason
    expect(days.at(-1)).toBeCloseTo(REDUCED_MOTION_DAYS, 9);
  });

  // The harness re-reads prefers-reduced-motion on every rebuild; the ocean
  // must follow the value its current draw context was built with.
  const flippableMotion = (on) => {
    const state = { on };
    vi.stubGlobal('matchMedia', (q) => ({
      get matches() { return q.includes('reduce') && state.on; },
      media: q, addEventListener() {}, removeEventListener() {},
    }));
    return state;
  };
  const loseAndRestore = () => {
    const first = screen.getByLabelText(/Ledger ocean/);
    act(() => { first.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); });
    act(() => { first.dispatchEvent(new Event('webglcontextrestored')); });
  };

  it('finishes the warm-up when reduced motion turns on between mount and a restore', () => {
    const motion = flippableMotion(false);
    const days = [];
    const m = mountLive(<LedgerOcean width={512} height={256} onFrame={(d) => days.push(d)} />);
    m.frames(3);
    expect(screen.queryByText(/REDUCED MOTION/)).toBeNull();
    motion.on = true;
    loseAndRestore();
    const painted = paints();
    m.frames(WARM_FRAMES + 5);
    expect(days.at(-1)).toBeCloseTo(REDUCED_MOTION_DAYS, 9);   // not frozen after one chunk
    expect(paints()).toBe(painted + 1);
    expect(screen.getByText(/REDUCED MOTION/)).toBeTruthy();
  });

  it('draws once per loop frame when reduced motion turns off between mount and a restore', () => {
    const motion = flippableMotion(true);
    const days = [];
    const onFrame = (d) => days.push(d);
    const m = mountLive(<LedgerOcean width={1024} height={512} onFrame={onFrame} />);
    m.frames(WARM_FRAMES + 2);
    // A probe asks for a held frame; that request is still pending across the rebuild.
    act(() => { fireEvent.pointerMove(oceanCanvas(), { pointerType: 'mouse', clientX: 256, clientY: 128 }); });
    motion.on = false;
    loseAndRestore();
    m.frames(3);
    const before = days.length;
    const dayBefore = days.at(-1);
    // A ghost edit (and a resize) would each ask for a reduced-motion frame.
    m.rerender(<LedgerOcean width={1024} height={512} onFrame={onFrame} ghost={G} />);
    m.rerender(<LedgerOcean width={900} height={450} onFrame={onFrame} ghost={G} />);
    m.frames(3);
    expect(days.length - before).toBe(3);                      // the loop's frames only
    expect(days.at(-1) - dayBefore).toBeLessThan(WARMUP_STEPS_PER_FRAME * DT_DAYS); // no warm-up chunk in a live ocean
    expect(screen.queryByText(/REDUCED MOTION/)).toBeNull();
  });

  it('repaints a held reduced-motion frame once after a resize', () => {
    reduceMotion();
    const m = mountLive(<LedgerOcean width={512} height={256} />);
    m.frames(WARM_FRAMES + 2);
    expect(paints()).toBe(1);
    m.rerender(<LedgerOcean width={300} height={150} />);
    m.frames(3);
    expect(paints()).toBe(2);
  });
});

const V = {
  hash: 'h1', status: 'REJECTED', coordinates: { lat: 31.3, lon: 120.6 },
  input: { temp: 20, do: 6, bod: 10, dt: 2, epi: 3, nitrate: 5, flow: 42, siteName: 'Test site' },
};
const RECT = { left: 0, top: 0, width: 512, height: 256, right: 512, bottom: 256, x: 0, y: 0 };
const oceanCanvas = () => {
  const c = screen.getByLabelText(/Ledger ocean/);
  c.getBoundingClientRect = () => RECT;
  return c;
};

describe('LedgerOcean HUD integration', () => {
  it('writes the sim clock and the frame monitor', () => {
    const days = [];
    // Desktop width: the frame monitor is not shown below COMPACT_BELOW_PX.
    const m = mountLive(<LedgerOcean width={1024} height={512} onFrame={(d) => days.push(d)} />);
    m.frames(30);
    expect(m.container.querySelector('[data-hud="clock"]').textContent).toBe(formatClock(days.at(-1)));
    expect(days.at(-1)).toBeGreaterThan(0);
    expect(m.container.querySelector('[data-hud="frame"]').textContent).toBe('Δt 16.0 ms · 63 Hz');
  });

  it('probes the hovered cell with a 1-px float readback', () => {
    // Desktop width (the hint is not shown below COMPACT_BELOW_PX); the probe
    // maps through the mocked 512×256 bounding rect.
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    rec.gl.readPixels = (...a) => { rec.log.push(['readPixels', ...a.slice(0, 6)]); a[6].set([0.02, 0.14, 0.8, 0.3]); };
    const canvas = oceanCanvas();
    act(() => { fireEvent.pointerMove(canvas, { pointerType: 'mouse', clientX: 256, clientY: 128 }); });
    m.frames(1);
    expect(rec.log).toContainEqual(['readPixels', 256, 128, 1, 1, rec.gl.RGBA, rec.gl.FLOAT]);
    expect(screen.getByText('0.0°N 0.0°E · ΔT 0.02 °C · BOD 0.14 · NO₃ 0.80 · DO↓ 0.30 mg/L')).toBeTruthy();
    act(() => { fireEvent.pointerLeave(canvas, { pointerType: 'mouse' }); });
    expect(screen.getByText(PROBE_HINT)).toBeTruthy();
  });

  it('reads the probe at most every 100 ms of frame time', () => {
    const m = mountLive(<LedgerOcean width={512} height={256} />);
    act(() => { fireEvent.pointerMove(oceanCanvas(), { pointerType: 'mouse', clientX: 256, clientY: 128 }); });
    const before = count('readPixels');
    m.frames(60); // 960 ms
    const reads = count('readPixels') - before;
    expect(reads).toBeGreaterThanOrEqual(8);
    expect(reads).toBeLessThanOrEqual(10);
  });

  it('probes on tap and clears the readout after the hold time', () => {
    const m = mountLive(<LedgerOcean width={360} height={180} />);
    const canvas = screen.getByLabelText(/Ledger ocean/);
    canvas.getBoundingClientRect = () => ({ ...RECT, width: 360, height: 180, right: 360, bottom: 180 });
    // Open Pacific (140°W): 0°, 0° is within the Niger mouth's tap halo.
    act(() => { fireEvent.pointerDown(canvas, { pointerType: 'touch', clientX: 40, clientY: 90 }); });
    act(() => { fireEvent.pointerUp(canvas, { pointerType: 'touch', clientX: 40, clientY: 90 }); });
    m.frames(1);
    expect(screen.getByText(/^0\.0°N 140\.0°W · ΔT/)).toBeTruthy();
    act(() => { vi.advanceTimersByTime(PROBE_TAP_HOLD_MS); });
    expect(screen.queryByText(/^0\.0°N 140\.0°W/)).toBeNull();
  });

  it('does not probe a touch that moves (a scroll starting on the hero)', () => {
    const m = mountLive(<LedgerOcean width={360} height={180} />);
    const canvas = screen.getByLabelText(/Ledger ocean/);
    canvas.getBoundingClientRect = () => ({ ...RECT, width: 360, height: 180, right: 360, bottom: 180 });
    const before = count('readPixels');
    act(() => { fireEvent.pointerDown(canvas, { pointerType: 'touch', clientX: 180, clientY: 90 }); });
    m.frames(1);
    act(() => { fireEvent.pointerUp(canvas, { pointerType: 'touch', clientX: 180, clientY: 130 }); });
    m.frames(3);
    expect(count('readPixels')).toBe(before);
    expect(screen.queryByText(/^0\.0°N 0\.0°E/)).toBeNull();
  });

  it('cycles time compression 9 → 30 d/s and the sim follows', () => {
    const days = [];
    const m = mountLive(<LedgerOcean width={512} height={256} onFrame={(d) => days.push(d)} />);
    m.frames(5);
    const button = screen.getByRole('button', { name: /Time compression/ });
    expect(button.textContent).toBe('1 s = 9 d');
    act(() => { fireEvent.click(button); });
    expect(button.textContent).toBe('1 s = 30 d');
    const d0 = days.at(-1);
    m.frames(20); // 0.32 s × 30 d/s = 9.6 d (9 d/s would give 2.9 d)
    expect(days.at(-1) - d0).toBeGreaterThanOrEqual(9.25);
    expect(days.at(-1) - d0).toBeLessThanOrEqual(10);
  });

  it('adds an archived verdict as a source once, and rings its site', () => {
    const m = mountLive(<LedgerOcean width={512} height={256} />);
    m.frames(1); // the display coast (R8) uploads off the first frame: not a source upload
    const uploads = count('texImage2D');
    m.frames(2);
    expect(count('texImage2D')).toBe(uploads);
    m.rerender(<LedgerOcean width={512} height={256} verdicts={[V]} latestHash="h1" />);
    m.frames(1);
    expect(count('texImage2D')).toBe(uploads + 1);
    m.frames(3);
    expect(count('texImage2D')).toBe(uploads + 1);
    expect(m.container.querySelector('[data-site="h1"]')).toBeTruthy();
    expect(m.container.querySelectorAll('[data-site^="preset:"]')).toHaveLength(9);
  });

  it('never rings or sources an unlocated 0°, 0° verdict', () => {
    const V0 = { ...V, hash: 'h0', coordinates: { lat: 0, lon: 0 } };
    const m = mountLive(<LedgerOcean width={512} height={256} />);
    m.frames(1); // the display coast (R8) uploads off the first frame: not a source upload
    const uploads = count('texImage2D');
    m.frames(2);
    m.rerender(<LedgerOcean width={512} height={256} verdicts={[V0]} latestHash="h0" />);
    m.frames(3);
    expect(count('texImage2D')).toBe(uploads);                // no source added
    expect(m.container.querySelector('[data-site="h0"]')).toBeNull();
    expect(m.container.querySelector('line[data-line="h0"]')).toBeNull();
    m.rerender(<LedgerOcean width={512} height={256} verdicts={[V0, V]} latestHash="h0" />);
    m.frames(3);
    expect(m.container.querySelector('[data-site="h1"]')).toBeTruthy();
    expect(m.container.querySelector('[data-site="h0"]')).toBeNull();
  });

  it('re-settles a reduced-motion ocean when a verdict adds a source', () => {
    reduceMotion();
    const days = [];
    const onFrame = (d) => days.push(d);
    const m = mountLive(<LedgerOcean width={512} height={256} onFrame={onFrame} />);
    m.frames(WARM_FRAMES + 2);
    expect(paints()).toBe(1);
    m.rerender(<LedgerOcean width={512} height={256} onFrame={onFrame} verdicts={[V]} />);
    m.frames(WARM_FRAMES + 2);
    expect(days.at(-1)).toBeCloseTo(2 * REDUCED_MOTION_DAYS, 9);
    expect(paints()).toBe(2);
  });

  // Compact (360 px): rings take no pointer events; a tap within 6 px of a
  // ring centre opens its tooltip, anything further probes and dismisses.
  const tap = (canvas, x, y, pointerType = 'touch') => {
    act(() => { fireEvent.pointerDown(canvas, { pointerType, clientX: x, clientY: y }); });
    act(() => { fireEvent.pointerUp(canvas, { pointerType, clientX: x, clientY: y }); });
  };
  const ringPx = (container, id, w, h) => {
    const b = container.querySelector(`[data-site="${id}"]`);
    return [(parseFloat(b.style.left) / 100) * w, (parseFloat(b.style.top) / 100) * h];
  };
  it('on a phone, a tap at a ring centre opens its tooltip and does not probe', () => {
    const m = mountLive(<LedgerOcean width={360} height={180} />);
    const canvas = screen.getByLabelText(/Ledger ocean/);
    canvas.getBoundingClientRect = () => ({ ...RECT, width: 360, height: 180, right: 360, bottom: 180 });
    const [x, y] = ringPx(m.container, 'preset:usa', 360, 180);
    const before = count('readPixels');
    tap(canvas, x, y);
    m.frames(3);
    expect(m.container.querySelector('[data-hud="tooltip"]').textContent).toContain('AMBIENT PRESET');
    expect(m.container.querySelector('[data-hud="tooltip"]').textContent).toContain('Mississippi');
    expect(count('readPixels')).toBe(before);
    expect(m.container.querySelector('[data-hud="probe"]')).toBeNull();
  });

  it('on a phone, a tap on open water probes with a readback and dismisses an open tooltip', () => {
    const m = mountLive(<LedgerOcean width={360} height={180} />);
    const canvas = screen.getByLabelText(/Ledger ocean/);
    canvas.getBoundingClientRect = () => ({ ...RECT, width: 360, height: 180, right: 360, bottom: 180 });
    const [x, y] = ringPx(m.container, 'preset:usa', 360, 180);
    tap(canvas, x, y);
    expect(m.container.querySelector('[data-hud="tooltip"]')).toBeTruthy();
    const before = count('readPixels');
    tap(canvas, 50, 90);                                       // 130°W on the equator: no river near
    m.frames(1);
    expect(m.container.querySelector('[data-hud="tooltip"]')).toBeNull();
    expect(count('readPixels')).toBe(before + 1);
    expect(m.container.querySelector('[data-hud="probe"]').textContent).toMatch(/°N .*°W · /);
  });

  it('on a phone, a mouse click at a ring centre also opens its tooltip', () => {
    const m = mountLive(<LedgerOcean width={360} height={180} />);
    const canvas = screen.getByLabelText(/Ledger ocean/);
    canvas.getBoundingClientRect = () => ({ ...RECT, width: 360, height: 180, right: 360, bottom: 180 });
    const [x, y] = ringPx(m.container, 'preset:usa', 360, 180);
    tap(canvas, x, y, 'mouse');
    expect(m.container.querySelector('[data-hud="tooltip"]').textContent).toContain('AMBIENT PRESET');
  });

  it('on desktop, the rings take pointer events and a canvas tap well clear of any river only probes', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    const canvas = screen.getByLabelText(/Ledger ocean/);
    canvas.getBoundingClientRect = () => ({ ...RECT, width: 1024, height: 512, right: 1024, bottom: 512 });
    expect(m.container.querySelector('[data-site="preset:usa"]').style.pointerEvents).toBe('auto');
    const [x, y] = ringPx(m.container, 'preset:usa', 1024, 512);
    tap(canvas, x, y - 40);
    m.frames(1);
    expect(m.container.querySelector('[data-hud="tooltip"]')).toBeNull();
    // 14° inland of New Orleans: the probe reads LAND, but it probed.
    expect(m.container.querySelector('[data-hud="probe"]').textContent).toMatch(/°N .*°W · LAND$/);
  });

  it('stops asking for frames once the reduced-motion ocean is settled', () => {
    reduceMotion();
    const days = [];
    const m = mountLive(<LedgerOcean width={512} height={256} onFrame={(d) => days.push(d)} />);
    m.frames(WARM_FRAMES + 5);
    expect(days.at(-1)).toBeCloseTo(REDUCED_MOTION_DAYS, 9);
    expect(days).toHaveLength(WARM_FRAMES);          // mount chunk + one frame per remaining chunk, no idling
    m.frames(30);
    expect(days).toHaveLength(WARM_FRAMES);
  });

  it('probes a held reduced-motion ocean on demand', () => {
    reduceMotion();
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(WARM_FRAMES + 2);
    rec.gl.readPixels = (...a) => { rec.log.push(['readPixels', ...a.slice(0, 6)]); a[6].set([0.02, 0.14, 0.8, 0.3]); };
    act(() => { fireEvent.pointerMove(oceanCanvas(), { pointerType: 'mouse', clientX: 256, clientY: 128 }); });
    m.frames(1);
    expect(count('readPixels')).toBe(1);
    expect(screen.getByText(/ΔT 0\.02 °C/)).toBeTruthy();
  });

  it('holds the reduced-motion warm-up until the archive has loaded, then warms once', () => {
    reduceMotion();
    const days = [];
    const onFrame = (d) => days.push(d);
    const m = mountLive(<LedgerOcean width={512} height={256} onFrame={onFrame} sourcesReady={false} />);
    m.frames(10);
    expect(days.every((d) => d === 0)).toBe(true);
    expect(paints()).toBe(0);
    m.rerender(<LedgerOcean width={512} height={256} onFrame={onFrame} sourcesReady verdicts={[V]} />);
    m.frames(WARM_FRAMES + 2);
    expect(days.at(-1)).toBeCloseTo(REDUCED_MOTION_DAYS, 9);   // T+ 200 d with the archive, not 400
    expect(paints()).toBe(1);
  });
});

const G = { lat: 30.59, lon: 114.3, siteName: 'Ghost site', temp: 20, do: 6, bod: 10, dt: 2, epi: 3, nitrate: 5, flow: 42 };
// Row writes into the ocean's source texture only (not the lit river's tracer
// sources). createOceanGpu creates static, rows (ny × 2), sources, tracer
// sources in that order: the sources texture is the one created after the
// last rows texture (a context restore builds a new set).
const sourcesTexture = () => {
  const made = [];
  let pending = false;
  for (const e of rec.log) {
    if (e[0] === 'createTexture') pending = true;
    else if (e[0] === 'bindTexture' && pending) { made.push({ tag: e[2], dims: null }); pending = false; }
    else if (e[0] === 'texImage2D' && made.length && made.at(-1).dims === null) made.at(-1).dims = [e[4], e[5]];
  }
  const rows = made.findLastIndex((t) => t.dims && t.dims[0] === 256 && t.dims[1] === 2);
  return rows >= 0 ? made[rows + 1]?.tag : undefined;
};
const subUploads = () => {
  const src = sourcesTexture();
  let bound = null;
  const out = [];
  for (const e of rec.log) {
    if (e[0] === 'bindTexture') bound = e[2];
    else if (e[0] === 'texSubImage2D' && bound === src) out.push(e);
  }
  return out;
};
const fullUploads = () => rec.log.filter((e) => e[0] === 'texImage2D' && e[4] === 512 && e[5] === 256).length;
const SPLAT_ROWS = 2 * Math.ceil(3 * SPLAT_SIGMA_CELLS) + 1;

describe('LedgerOcean ghost', () => {
  it('writes the ghost into the source texture by row bands, never by a full upload', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(2);
    const full = fullUploads();
    const { grid, mask, ambientSourceData } = getOceanWorld();
    m.rerender(<LedgerOcean width={1024} height={512} ghost={G} />);
    m.frames(1);
    const first = subUploads();
    expect(first.length).toBeGreaterThan(0);
    const ghostSrc = buildSource(ghostSourceSpec(G), grid, mask);
    let rows = 0;
    for (const e of first) {
      const [, , level, x, y, w, h] = e;
      expect([level, x, w]).toEqual([0, 0, 512]);
      rows += h;
      expect(e[9]).toEqual(Array.from(packSourceRows(grid, mask.land, ambientSourceData, [ghostSrc], y, h)));
    }
    expect(rows).toBeLessThanOrEqual(SPLAT_ROWS);
    expect(fullUploads()).toBe(full);
    expect(m.container.querySelector('[data-site="ghost"]')).toBeTruthy();

    // Moving the ghost rewrites its old and new rows; clearing it restores the permanent rows.
    const moved = { ...G, lat: 22.3, lon: 113.9 };
    m.rerender(<LedgerOcean width={1024} height={512} ghost={moved} />);
    m.frames(1);
    const afterMove = subUploads().length;
    expect(afterMove).toBeGreaterThan(first.length);
    m.rerender(<LedgerOcean width={1024} height={512} ghost={null} />);
    m.frames(1);
    const cleared = subUploads().slice(afterMove);
    expect(cleared.length).toBeGreaterThan(0);
    for (const e of cleared) {
      const y = e[4];
      const h = e[6];
      expect(e[9]).toEqual(Array.from(ambientSourceData.slice(y * 512 * 4, (y + h) * 512 * 4)));
    }
    expect(fullUploads()).toBe(full);
    expect(m.container.querySelector('[data-site="ghost"]')).toBeNull();
  });

  it('never restarts a held reduced-motion warm-up', () => {
    reduceMotion();
    const days = [];
    const onFrame = (d) => days.push(d);
    const m = mountLive(<LedgerOcean width={1024} height={512} onFrame={onFrame} />);
    m.frames(WARM_FRAMES + 2);
    expect(paints()).toBe(1);
    const full = fullUploads();
    m.rerender(<LedgerOcean width={1024} height={512} onFrame={onFrame} ghost={G} />);
    m.frames(3);
    m.rerender(<LedgerOcean width={1024} height={512} onFrame={onFrame} ghost={{ ...G, bod: 30 }} />);
    m.frames(3);
    expect(days.at(-1)).toBeCloseTo(REDUCED_MOTION_DAYS, 9);
    expect(fullUploads()).toBe(full);
    expect(subUploads().length).toBeGreaterThan(0);
    expect(paints()).toBe(3);   // the held frame repaints once per ghost change (its parcels), no more
  });

  it('never bakes a ghost into the reduced-motion warm-up, and uploads its bands once warm', () => {
    reduceMotion();
    const days = [];
    const onFrame = (d) => days.push(d);
    // A ghost present from mount (a restore while typing) ...
    const m = mountLive(<LedgerOcean width={1024} height={512} onFrame={onFrame} ghost={G} />);
    m.frames(3);
    // ... and one edited mid warm-up (Submit reopened during a re-warm).
    m.rerender(<LedgerOcean width={1024} height={512} onFrame={onFrame} ghost={{ ...G, lat: 22.3, lon: 113.9 }} />);
    m.frames(WARM_FRAMES + 2);
    expect(days.at(-1)).toBeCloseTo(REDUCED_MOTION_DAYS, 9);
    expect(subUploads()).toHaveLength(0);
    // Warm: a ghost edit uploads its bands and repaints the held frame, clock untouched.
    const painted = paints();
    m.rerender(<LedgerOcean width={1024} height={512} onFrame={onFrame} ghost={G} />);
    m.frames(2);
    expect(subUploads().length).toBeGreaterThan(0);
    expect(paints()).toBe(painted + 1);
    expect(days.at(-1)).toBeCloseTo(REDUCED_MOTION_DAYS, 9);
  });

  it('re-adds the ghost after a full upload of the permanent sources', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} ghost={G} />);
    m.frames(1);
    m.rerender(<LedgerOcean width={1024} height={512} ghost={G} verdicts={[V]} />);
    m.frames(1);
    const lastFull = rec.log.findLastIndex((e) => e[0] === 'texImage2D' && e[4] === 512 && e[5] === 256);
    const lastSub = rec.log.findLastIndex((e) => e[0] === 'texSubImage2D');
    expect(lastSub).toBeGreaterThan(lastFull);
  });
});


describe('LedgerOcean flow texture', () => {
  const phases = () => rec.log.filter(([n, loc]) => n === 'uniform2f' && /:uFlowPhase$/.test(String(loc))).map((e) => [e[2], e[3]]);

  it('sets the two flow phases from display days on every paint', () => {
    const disp = [];
    const m = mountLive(<LedgerOcean width={1024} height={512} onFrame={(_d, dd) => disp.push(dd)} />);
    m.frames(6);
    const ph = phases();
    expect(ph).toHaveLength(paints());
    const [a, b] = flowPhases(disp.at(-1), OCEAN_FLOW.spanDays);
    expect(ph.at(-1)[0]).toBeCloseTo(a, 6);
    expect(ph.at(-1)[1]).toBeCloseTo(b, 6);
    expect(ph.at(-1)[0]).not.toBe(ph[0][0]);   // it moves
  });

  it('holds the flow still under reduced motion', () => {
    reduceMotion();
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(WARM_FRAMES + 2);
    expect(phases().length).toBeGreaterThan(0);
    phases().forEach((p) => expect(p).toEqual([0, 0.5]));
  });
});

describe('LedgerOcean plume isolation', () => {
  const isolate = () => rec.log.filter(([n, loc]) => n === 'uniform1f' && /:uIsolate$/.test(String(loc))).map((e) => e[2]);

  it('stays off with nothing lit', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(30);
    expect(isolate().length).toBeGreaterThan(0);
    isolate().forEach((v) => expect(v).toBe(0));
  });

  it('ramps the isolation in on wall time while a river is lit, and back out when it goes dark', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(2);
    const early = isolate().at(-1);
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(0.2);
    m.frames(Math.ceil(OCEAN_ISOLATE.rampMs / FRAME_MS) + 2);
    expect(isolate().at(-1)).toBe(1);
    m.rerender(<LedgerOcean width={1024} height={512} />);
    m.frames(Math.ceil(OCEAN_ISOLATE.rampMs / FRAME_MS) + 2);
    expect(isolate().at(-1)).toBe(0);
  });

  it('dims every ring but the lit one', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(1);
    const ring = (id) => m.container.querySelector(`[data-site="${id}"] span`);
    expect(Number(ring('preset:danube').style.opacity)).toBeCloseTo(0.6, 9);
    expect(Number(ring('preset:brazil').style.opacity)).toBeCloseTo(0.6 * OCEAN_ISOLATE.dim, 9);
  });
});

describe('LedgerOcean camera', () => {
  // The composite's uView only: the program that also takes uRes.
  const views = () => {
    const res = rec.log.find(([n, loc]) => n === 'uniform2f' && /:uRes$/.test(String(loc)));
    const prog = res ? String(res[1]).replace(/:uRes$/, ':uView') : null;
    return rec.log.filter(([n, loc]) => n === 'uniform4f' && String(loc) === prog).map((e) => e.slice(2, 6));
  };

  it('frames the lit basin over FRAME_MS, then WORLD eases back to the whole map', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:brazil" />);
    m.frames(1);
    expect(views().at(-1)[2]).toBeGreaterThan(300);                 // starts at the world
    m.frames(Math.ceil(CAMERA_MS / FRAME_MS) + 2);
    const framed = views().at(-1);
    expect(framed[2]).toBeLessThan(40);                              // a basin, not the world
    expect(framed[0]).toBeGreaterThan(-46); expect(framed[0]).toBeLessThan(-36);
    const world = m.container.querySelector('[data-hud="world"]');
    expect(world).not.toBeNull();
    act(() => { world.click(); });
    m.frames(Math.ceil(CAMERA_MS / FRAME_MS) + 2);
    expect(views().at(-1)).toEqual([0, 0, 360, 180]);
    expect(m.container.querySelector('[data-hud="world"]')).toBeNull();
  });

  it('stays on the world with nothing lit, and has no WORLD button', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(5);
    expect(views().length).toBeGreaterThan(0);
    views().forEach((v) => expect(v).toEqual([0, 0, 360, 180]));
    expect(m.container.querySelector('[data-hud="world"]')).toBeNull();
  });

  it('moves the rings with the camera', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:brazil" />);
    m.frames(Math.ceil(CAMERA_MS / FRAME_MS) + 3);
    const left = parseFloat(m.container.querySelector('[data-site="preset:brazil"]').style.left);
    expect(left).toBeGreaterThan(5); expect(left).toBeLessThan(95);
    const far = parseFloat(m.container.querySelector('[data-site="preset:yangtze"]').style.left);
    expect(far).toBeGreaterThan(100);                                // off the framed view
  });
});

describe('LedgerOcean plume pulse', () => {
  const danubeSrc = () => getOceanWorld().sources.find((x) => x.id === 'preset:danube');
  const writesPerFrame = (m, n) => {
    const out = [];
    for (let f = 0; f < n; f++) { const b = subUploads().length; m.frames(1); out.push(subUploads().slice(b)); }
    return out;
  };

  it('rewrites the rows of the lit river at most every 100 ms, scaling its plume by the mouth gain', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(1);
    const frames = writesPerFrame(m, 26);                      // 416 ms
    const writing = frames.filter((w) => w.length > 0);
    expect(writing.length).toBeGreaterThanOrEqual(3);
    expect(writing.length).toBeLessThanOrEqual(5);
    const { grid, mask, ambientSourceData } = getOceanWorld();
    const src = danubeSrc();
    const top = src.cells.reduce((a, b) => (b.f > a.f ? b : a));
    const c = src.conc.findIndex((v) => v > 0);
    const ratios = [];
    for (const w of writing) {
      for (const e of w) {
        const [, , , , y, , h] = e;
        const j = Math.floor(top.k / grid.nx);
        if (j < y || j >= y + h) continue;
        const o = (top.k - y * grid.nx) * 4 + c;
        const base = ambientSourceData[top.k * 4 + c];
        const add = src.conc[c] * top.f;
        ratios.push(1 + (e[9][o] - base) / add);
      }
    }
    expect(ratios.length).toBe(writing.length);
    ratios.forEach((g) => { expect(g).toBeGreaterThan(0.85); expect(g).toBeLessThan(1.47); });
    expect(new Set(ratios.map((g) => g.toFixed(4))).size).toBeGreaterThan(1);   // it breathes
    void mask;
  });

  it('restores the permanent rows once when the vein goes dark, then stops writing', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(10);
    m.rerender(<LedgerOcean width={1024} height={512} />);
    const frames = writesPerFrame(m, 12);
    const writing = frames.filter((w) => w.length > 0);
    expect(writing).toHaveLength(1);
    const { grid, mask, ambientSourceData } = getOceanWorld();
    for (const e of writing[0]) {
      const [, , , , y, , h] = e;
      expect(e[9]).toEqual(Array.from(packSourceRows(grid, mask.land, ambientSourceData, [], y, h)));
    }
  });

  it('does not breathe under reduced motion', () => {
    reduceMotion();
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(WARM_FRAMES + 12);
    expect(subUploads()).toHaveLength(0);
  });
});

// Lit parcels: position and colour exactly as fillParticles wrote them; alpha
// either 0 (thinned out) or scaled by the carrier, between its trough floor and
// the kinetics alpha; parcel 0 is always kept.
const CARRIER_FLOOR = PULSE.base / (PULSE.base + PULSE.amp) - 1e-3;
function expectParcels(got, expected) {
  expected.forEach((v, i) => {
    if (i % FLOATS_PER_PARTICLE !== 5) { expect(got[i]).toBeCloseTo(v, 5); return; }
    expect(got[i]).toBeLessThanOrEqual(v + 1e-6);
    if (i === 5 || got[i] > 0) expect(got[i]).toBeGreaterThanOrEqual(v * CARRIER_FLOOR);
  });
}

describe('LedgerOcean river stage', () => {
  it('draws no parcels at rest: every river is a vein hairline (author ruling 2026-12-09)', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(5);
    expect(pointDraws()).toHaveLength(0);
    expect(veinDraws()).toBeGreaterThan(0);
  });

  it('draws 256 parcels on the lit vein after each composite, filled from the exact kinetics at the display time', () => {
    const disp = [];
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:germany" onFrame={(_d, dd) => disp.push(dd)} />);
    m.frames(5);
    const rivers = getOceanWorld().sources.map((s) => prepareRiver(s)).filter((r) => r && r.id === 'preset:germany');
    expect(rivers).toHaveLength(1);
    const n = rivers.length * PARTICLES_PER_RIVER;
    const parcelDraws = pointDraws().filter((e) => e[3] === n);
    expect(parcelDraws).toHaveLength(paints());                  // one parcel draw per composite (plus the mouth bloom)
    expect(parcelDraws.at(-1)).toEqual(['drawArrays', rec.gl.POINTS, 0, n]);
    // Constant 9 d/s: each river's accumulated phase is D / max(T, MIN_CYCLE_S × 9).
    const D = disp.at(-1);
    expect(D).toBeGreaterThan(0);
    const expected = new Float32Array(n * FLOATS_PER_PARTICLE);
    fillParticles(rivers, rivers.map((r) => {
      const u = D / Math.max(r.travelDays, MIN_CYCLE_S * 9);
      return u - Math.floor(u);
    }), expected);
    const got = particleUploads().at(-1)[2];
    expect(got).toHaveLength(expected.length + FLOATS_PER_PARTICLE);   // + the mouth bloom vertex
    expectParcels(got, expected);
    // Sprite = visible diameter (css px × canvas/css = 1 in jsdom) + 1 device px AA margin each side.
    expect(rec.log).toContainEqual(['uniform1f', expect.stringMatching(/:uSize$/), PARTICLE_PX * 1 + 2]);
  });

  it('lights only the active vein with the carrier; the veto tone tints it', () => {
    const on = () => rec.log.filter(([n, loc]) => n === 'uniform1f' && /:uCarrierOn$/.test(String(loc))).map((e) => e[2]);
    const tint = () => rec.log.filter(([n, loc]) => n === 'uniform1f' && /:uTintMix$/.test(String(loc))).map((e) => e[2]);
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(2);
    expect(on().filter((v) => v === 1).length).toBeGreaterThan(0);
    expect(on().filter((v) => v === 0).length).toBeGreaterThan(0);   // every other vein at rest
    expect(tint().some((v) => Math.abs(v - 0.6) < 1e-6)).toBe(false);
    m.rerender(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" activeTone="veto" />);
    m.frames(2);
    expect(tint().some((v) => Math.abs(v - 0.6) < 1e-6)).toBe(true);
  });

  it('rebuilds the vein ribbons when the canvas is resized', () => {
    const veinUploads = () => rec.log.filter((e) => e[0] === 'bufferData' && e[3] === rec.gl.STATIC_DRAW && Array.isArray(e[2]) && e[2].length > 8).length;
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(2);
    const before = veinUploads();
    expect(before).toBeGreaterThan(0);
    m.rerender(<LedgerOcean width={1400} height={700} />);
    m.frames(2);
    expect(veinUploads()).toBeGreaterThan(before);
  });

  it('draws no carrier under reduced motion, even on the active vein', () => {
    reduceMotion();
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(WARM_FRAMES + 2);
    const on = rec.log.filter(([n, loc]) => n === 'uniform1f' && /:uCarrierOn$/.test(String(loc))).map((e) => e[2]);
    expect(on.length).toBeGreaterThan(0);
    expect(on.every((v) => v === 0)).toBe(true);
  });

  it('blooms at the mouth of the lit vein once per frame, sized 6–22 px, and not at rest', () => {
    const blooms = () => pointDraws().filter((e) => e[3] === 1);
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(3);
    expect(blooms()).toHaveLength(0);
    m.rerender(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    const before = paints();
    m.frames(4);
    expect(blooms().length).toBeGreaterThanOrEqual(paints() - before);
    const sizes = rec.log.filter(([n, loc]) => n === 'uniform1f' && /:uSize$/.test(String(loc))).map((e) => e[2] - 2);
    const bloomSizes = sizes.filter((v) => v !== PARTICLE_PX);
    expect(bloomSizes.length).toBeGreaterThan(0);
    bloomSizes.forEach((v) => { expect(v).toBeGreaterThanOrEqual(6); expect(v).toBeLessThanOrEqual(22); });
    // The bloom sits on the Danube's last course point.
    const danube = getOceanWorld().sources.map((x) => prepareRiver(x)).find((r) => r && r.id === 'preset:danube');
    const mouth = danube.course.at(-1);
    const v = particleUploads().at(-1)[2];
    const at = (blooms().at(-1)[2]) * FLOATS_PER_PARTICLE;
    expect(v[at]).toBeCloseTo(mouth[0] / 180, 5);
    expect(v[at + 1]).toBeCloseTo(mouth[1] / 90, 5);
  });

  it('draws no mouth bloom under reduced motion', () => {
    reduceMotion();
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(WARM_FRAMES + 2);
    expect(pointDraws().filter((e) => e[3] === 1)).toHaveLength(0);
  });

  it('runs the carrier through the lit parcels: crests keep their alpha, troughs fade, every frame', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(3);
    const alphas = (up) => Array.from({ length: PARTICLES_PER_RIVER }, (_, q) => up[2][q * FLOATS_PER_PARTICLE + 5]);
    const a = alphas(particleUploads().at(-1));
    expect(Math.max(...a) / Math.min(...a)).toBeGreaterThan(2);
    m.frames(4);
    const b = alphas(particleUploads().at(-1));
    expect(b).not.toEqual(a);                                    // the pattern moves on the wall clock
  });

  it('thins the lit parcels to about one per 3 device px of on-screen course: beads, not a tube', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(3);
    const up = particleUploads().at(-1)[2];
    const lit = Array.from({ length: PARTICLES_PER_RIVER }, (_, q) => up[q * FLOATS_PER_PARTICLE + 5]).filter((a) => a > 0).length;
    const danube = getOceanWorld().sources.map((x) => prepareRiver(x)).find((r) => r && r.id === 'preset:danube');
    const coursePx = buildVeins([danube], { width: 1024, height: 512 }).ranges[0].coursePx;
    expect(lit).toBeGreaterThanOrEqual(Math.floor(coursePx / 6));
    expect(lit).toBeLessThanOrEqual(Math.ceil(coursePx / 1.5));
  });

  it('keeps the lit parcels thinned to beads under reduced motion, unpulsed', () => {
    reduceMotion();
    // Narrow hero: the framed Danube is ~200 px on screen, so ~67 beads at 3 px spacing.
    const m = mountLive(<LedgerOcean width={200} height={100} activeSourceId="preset:danube" />);
    m.frames(WARM_FRAMES + 2);
    const up = particleUploads().at(-1)[2];
    const a = Array.from({ length: PARTICLES_PER_RIVER }, (_, q) => up[q * FLOATS_PER_PARTICLE + 5]);
    const lit = a.filter((v) => v > 0);
    expect(lit.length).toBeLessThan(PARTICLES_PER_RIVER / 2);
    // No carrier: the lit beads keep their kinetics alpha (the carrier swings it > 2×).
    expect(Math.max(...lit) / Math.min(...lit)).toBeLessThan(1.5);
  });

  it('sends the crest glow to the lit vein: normal, then harder on veto', () => {
    const glow = () => rec.log.filter(([n, loc]) => n === 'uniform1f' && /:uCrestWhite$/.test(String(loc))).map((e) => e[2]);
    const m = mountLive(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" />);
    m.frames(2);
    expect(glow()).toContain(PULSE.crestWhite);
    m.rerender(<LedgerOcean width={1024} height={512} activeSourceId="preset:danube" activeTone="veto" />);
    m.frames(2);
    expect(glow()).toContain(PULSE_VETO.crestWhite);
  });

  it('scales the mouth bloom down on a narrow hero', () => {
    const m = mountLive(<LedgerOcean width={390} height={195} activeSourceId="preset:danube" />);
    m.frames(90);                                              // > two 1.6 Hz cycles: a crest arrives at its peak
    const sizes = rec.log.filter(([n, loc]) => n === 'uniform1f' && /:uSize$/.test(String(loc))).map((e) => e[2] - 2)
      .filter((v) => v !== PARTICLE_PX);
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.max(...sizes)).toBeGreaterThan(20 * 390 / 1024);   // a full bloom was seen
    sizes.forEach((v) => expect(v).toBeLessThanOrEqual(22 * 390 / 1024 + 1e-6));
  });

  it('glides between sim steps: parcels move every frame on wall time with no step taken', () => {
    const sim = [];
    const disp = [];
    const m = mountLive(
      <LedgerOcean width={1024} height={512} daysPerSecond={1} activeSourceId="preset:danube" onFrame={(d, dd) => { sim.push(d); disp.push(dd); }} />,
    );
    const before = particleUploads().length;
    m.frames(10);   // 160 ms at 1 d/s = 0.16 d: no 0.25 d step yet
    expect(sim.at(-1)).toBe(0);
    expect(disp.at(-1)).toBeCloseTo(0.16, 9);
    const ups = particleUploads().slice(before);
    expect(ups).toHaveLength(10);                                // one re-fill per frame
    expect(ups[9][2][0]).not.toBe(ups[0][2][0]);                // parcel 0 has moved
    // At 1 d/s the Danube (T ≈ 23 d ≥ 6 s × 1 d/s) runs literal.
    const rivers = getOceanWorld().sources.map((s) => prepareRiver(s)).filter((r) => r && r.id === 'preset:danube');
    const expected = new Float32Array(rivers.length * PARTICLES_PER_RIVER * FLOATS_PER_PARTICLE);
    fillParticles(rivers, rivers.map((r) => disp.at(-1) / Math.max(r.travelDays, MIN_CYCLE_S * 1)), expected);
    expectParcels(ups[9][2], expected);
  });

  it('runs the ocean without parcels when the particle program fails to build', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
    rec = installRecordingGL({ version: 2, extensions: FLOAT });
    let links = 0;
    // link 1 = display program, 2..6 = the five sim programs, 7 = particles.
    rec.gl.getProgramParameter = () => { links += 1; return links !== 7; };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<LedgerOcean width={1024} height={512} />);
    act(() => { vi.advanceTimersByTime(48); });
    expect(err).toHaveBeenCalled();
    expect(pointDraws()).toHaveLength(0);
    expect(quads()).toBeGreaterThan(1);                         // the sim still steps and paints
    expect(screen.queryByText(MODE_LABEL['static-shader'])).toBeNull();
    expect(count('createProgram') - count('deleteProgram')).toBe(7);   // display + 5 sim + veins
  });

  it('releases the parcel program, VAO and buffer on unmount', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.unmount();
    expect(count('deleteProgram')).toBe(count('createProgram'));
    expect(count('deleteVertexArray')).toBe(count('createVertexArray'));
    expect(count('deleteBuffer')).toBe(count('createBuffer'));
  });

  it('ticks the DO minimum on every drawn course', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} verdicts={[V]} />);
    const { grid, mask, sources } = getOceanWorld();
    const expected = describeSites([...sources, ...verdictSources([V], grid, mask)], [V]).filter((s) => s.tick);
    expect(expected.length).toBeGreaterThanOrEqual(10);
    expect(m.container.querySelectorAll('[data-hud="domin-tick"]')).toHaveLength(expected.length);
  });

  it('measures the courses at the hero size: short courses get a thin ring, the Danube keeps its stroke', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    const border = (id) => m.container.querySelector(`[data-site="${id}"] span`).style.borderWidth;
    expect(border('preset:yangtze')).toBe('1px');   // 1.3 px of course inside an 8 px ring
    expect(border('preset:ganges')).toBe('1px');    // 3.5 px
    expect(border('preset:danube')).toBe('1.5px');  // 55 px
  });

  it('keeps the PROVISIONAL label inside the phone hero and off the Yangtze ring on desktop', () => {
    const desk = mountLive(<LedgerOcean width={1024} height={512} ghost={G} />);
    const label = desk.container.querySelector('[data-hud="ghost-label"]');
    expect(label.getAttribute('data-side')).toBe('right');
    expect(label.style.top).toMatch(/\+ 16px\)$/);       // up still covers the Yangtze ring: down
    desk.unmount();
    const phone = mountLive(<LedgerOcean width={390} height={195} ghost={G} />);
    expect(phone.container.querySelector('[data-hud="ghost-label"]').getAttribute('data-side')).toBe('left');
  });
});

const flareDraws = () => pointDraws().filter((e) => e[3] === 1);
const lastFlareVertex = () => particleUploads().at(-1)[2].slice(-FLOATS_PER_PARTICLE);

describe('LedgerOcean seal', () => {
  it('eases the clock to a near-stop while held and back when released, on wall time', () => {
    const days = [];
    const onFrame = (d) => days.push(d);
    const m = mountLive(<LedgerOcean width={1024} height={512} onFrame={onFrame} />);
    m.frames(10);
    m.rerender(<LedgerOcean width={1024} height={512} onFrame={onFrame} holdClock />);
    m.frames(40);                                        // 640 ms: the 600 ms ease is done
    const held = days.at(-1);
    m.frames(30);                                        // 480 ms at 2% of 9 d/s ≈ 0.09 d
    expect(days.at(-1) - held).toBeLessThanOrEqual(DT_DAYS);
    m.rerender(<LedgerOcean width={1024} height={512} onFrame={onFrame} />);
    m.frames(40);
    const released = days.at(-1);
    m.frames(30);                                        // 480 ms at 9 d/s = 4.32 d
    expect(days.at(-1) - released).toBeGreaterThanOrEqual(4);
    expect(days.at(-1) - released).toBeLessThanOrEqual(4.5);
  });

  it('flares the sealed verdict from its site towards its mouth over SEAL_FLARE_MS, then reports done once', () => {
    const done = vi.fn();
    const m = mountLive(<LedgerOcean width={1024} height={512} holdClock />);
    m.frames(2);
    m.rerender(<LedgerOcean width={1024} height={512} holdClock verdicts={[V]} sealHash="h1" onSealDone={done} />);
    m.frames(1);
    expect(flareDraws()).toHaveLength(1);
    expect(rec.log).toContainEqual(['uniform1f', expect.stringMatching(/:uSize$/), FLARE_PX * 1 + 2]);
    const src = buildSource(verdictSourceSpec(V), getOceanWorld().grid, getOceanWorld().mask);
    const x0 = lastFlareVertex()[0];
    expect(x0).toBeCloseTo(src.course[0][0] / 180, 4);  // starts at the audit site
    m.frames(Math.ceil(SEAL_FLARE_MS / FRAME_MS / 2));
    expect(lastFlareVertex()[0]).toBeGreaterThan(x0);   // V drains east to the East China Sea
    expect(done).not.toHaveBeenCalled();
    m.frames(Math.ceil(SEAL_FLARE_MS / FRAME_MS));
    expect(done).toHaveBeenCalledTimes(1);
    const after = flareDraws().length;
    m.frames(3);
    expect(flareDraws()).toHaveLength(after);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('closes the sealed line on the flare: same start end, the hero-size line length, SEAL_FLARE_MS', () => {
    const m = mountLive(<LedgerOcean width={1024} height={512} holdClock verdicts={[V]} sealHash="h1" onSealDone={() => {}} />);
    m.frames(1);
    const close = m.container.querySelector('line[data-line="h1"][data-seal="close"]');
    const src = buildSource(verdictSourceSpec(V), getOceanWorld().grid, getOceanWorld().mask);
    const [site, snap] = src.course;
    expect(Number(close.getAttribute('x1'))).toBeCloseTo(site[0] + 180, 9);   // the flare's start (course[0])
    const L = Math.hypot(((snap[0] - site[0]) / 360) * 1024, ((snap[1] - site[1]) / 180) * 512);
    expect(Number(close.getAttribute('stroke-dasharray').split(' ')[0])).toBeCloseTo(L, 3);
    expect(close.style.animationDuration).toBe(`${SEAL_FLARE_MS}ms`);
    expect(m.container.querySelector('line[data-line="h1"][data-seal="dash"]').getAttribute('stroke-dasharray')).toBe('4 3');
  });

  it('seals at once, with no flare, under reduced motion', () => {
    reduceMotion();
    const done = vi.fn();
    const m = mountLive(<LedgerOcean width={1024} height={512} />);
    m.frames(WARM_FRAMES + 2);
    m.rerender(<LedgerOcean width={1024} height={512} verdicts={[V]} sealHash="h1" onSealDone={done} />);
    expect(done).toHaveBeenCalledTimes(1);
    m.frames(WARM_FRAMES + 2);
    expect(flareDraws()).toHaveLength(0);
  });

  it('completes a pending seal when the restored context cannot build the particle layer', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
    rec = installRecordingGL({ version: 2, extensions: FLOAT });
    let links = 0;
    // Per build: link 1 = display, 2..6 = the five sim programs, 7 = particles.
    // The rebuild after restore is links 8..14: fail only its particle program.
    rec.gl.getProgramParameter = () => { links += 1; return links !== 14; };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const frames = (n) => {
      for (let f = 0; f < n; f++) act(() => { vi.advanceTimersByTime(FRAME_MS); });
    };
    const done = vi.fn();
    const m = render(<LedgerOcean width={1024} height={512} holdClock />);
    frames(2);
    m.rerender(<LedgerOcean width={1024} height={512} holdClock verdicts={[V]} sealHash="h1" onSealDone={done} />);
    frames(1);
    expect(flareDraws()).toHaveLength(1);                // the flare is running
    const first = screen.getByLabelText(/Ledger ocean/);
    act(() => { first.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); });
    frames(2);
    act(() => { first.dispatchEvent(new Event('webglcontextrestored')); });
    expect(err).toHaveBeenCalled();                      // the particle layer did not rebuild
    expect(links).toBeGreaterThanOrEqual(14);
    frames(Math.ceil(SEAL_FLARE_MS / FRAME_MS) + 2);
    expect(done).toHaveBeenCalledTimes(1);
    expect(flareDraws()).toHaveLength(1);                // nothing more was drawn: no layer
  });

  it('seals at once without float targets (no river stage to flare on)', () => {
    const done = vi.fn();
    const m = mountLive(<LedgerOcean width={1024} height={512} />, { extensions: [] });
    m.rerender(<LedgerOcean width={1024} height={512} verdicts={[V]} sealHash="h1" onSealDone={done} />);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('exposes the canvas as an image with its description', () => {
    rec = installRecordingGL({ version: 2, extensions: FLOAT });
    render(<LedgerOcean width={512} height={256} />);
    expect(screen.getByRole('img', { name: /Ledger ocean/ })).toBeTruthy();
  });
});

describe('LedgerOcean river picking', () => {
  // 512 × 256 hero at the world view: css px of a lon/lat.
  const at = (lon, lat) => ({ clientX: ((lon + 180) / 360) * 512, clientY: ((90 - lat) / 180) * 256 });
  // A stretch of the Danube with no ring and no other river within reach.
  const onDanube = () => {
    const c = getOceanWorld().sources.find((x) => x.id === 'preset:danube').course;
    return at((c[13][0] + c[14][0]) / 2, (c[13][1] + c[14][1]) / 2);
  };
  const OPEN_PACIFIC = at(-140, 0);
  const press = (canvas, type, p, up = p) => {
    act(() => { fireEvent.pointerDown(canvas, { pointerType: type, button: 0, ...p }); });
    act(() => { fireEvent.pointerUp(canvas, { pointerType: type, button: 0, ...up }); });
  };
  const mountPick = (props = {}) => {
    const onPickRiver = vi.fn();
    const m = mountLive(<LedgerOcean width={512} height={256} onPickRiver={onPickRiver} {...props} />);
    m.frames(2);
    return { ...m, onPickRiver, canvas: oceanCanvas() };
  };

  it('a click on a course picks that river and does not probe the water under it', () => {
    const m = mountPick();
    const reads = count('readPixels');
    press(m.canvas, 'mouse', onDanube());
    m.frames(8);
    expect(m.onPickRiver).toHaveBeenCalledWith('preset:danube');
    expect(count('readPixels')).toBe(reads);
    expect(m.container.querySelector('[data-hud="tooltip"]')).toBeNull();   // a preset surfaces in the form
  });

  it('a click on open water picks nothing', () => {
    const m = mountPick();
    press(m.canvas, 'mouse', OPEN_PACIFIC);
    expect(m.onPickRiver).not.toHaveBeenCalled();
  });

  it('a fingertip 11 px off the course still picks it; a mouse that far off does not', () => {
    const m = mountPick();
    const p = onDanube();
    const off = { clientX: p.clientX, clientY: p.clientY - 11 };
    press(m.canvas, 'mouse', off);
    expect(m.onPickRiver).not.toHaveBeenCalled();
    press(m.canvas, 'touch', off);
    expect(m.onPickRiver).toHaveBeenCalledWith('preset:danube');
  });

  it('a touch that scrolls from a river picks nothing', () => {
    const m = mountPick();
    const p = onDanube();
    press(m.canvas, 'touch', p, { clientX: p.clientX, clientY: p.clientY + 40 });
    expect(m.onPickRiver).not.toHaveBeenCalled();
  });

  it('shows a pointer cursor over a course only', () => {
    const m = mountPick();
    act(() => { fireEvent.pointerMove(m.canvas, { pointerType: 'mouse', ...onDanube() }); });
    expect(m.canvas.style.cursor).toBe('pointer');
    act(() => { fireEvent.pointerMove(m.canvas, { pointerType: 'mouse', ...OPEN_PACIFIC }); });
    expect(m.canvas.style.cursor).toBe('');
  });

  it('picking a river with no preset opens its tooltip, which a press elsewhere closes', () => {
    const m = mountPick({ verdicts: [V] });
    const ring = m.container.querySelector('[data-site="h1"]');
    act(() => { fireEvent.click(ring); });
    expect(m.onPickRiver).toHaveBeenCalledWith('h1');
    expect(m.container.querySelector('[data-hud="tooltip"]')).not.toBeNull();
    press(m.canvas, 'mouse', OPEN_PACIFIC);
    expect(m.container.querySelector('[data-hud="tooltip"]')).toBeNull();
  });

  it('picking the already lit river after WORLD frames its basin again', () => {
    const m = mountPick({ activeSourceId: 'preset:danube' });
    const settle = Math.ceil(CAMERA_MS / FRAME_MS) + 3;
    const left = () => parseFloat(m.container.querySelector('[data-site="preset:brazil"]').style.left);
    m.frames(settle);
    const framed = left();
    act(() => { m.container.querySelector('[data-hud="world"]').click(); });
    m.frames(settle);
    expect(left()).not.toBeCloseTo(framed, 0);
    press(m.canvas, 'mouse', onDanube());
    m.frames(settle);
    expect(left()).toBeCloseTo(framed, 0);
  });

  // Mouth-only catalog rivers have no course to hit: a halo around the mouth stands in for it.
  const nearAmazon = (dy, w = 512, h = 256) => {
    const [lon, lat] = getOceanWorld().sources.find((x) => x.id === 'catalog:amazon').course[0];
    return { clientX: ((lon + 180) / 360) * w, clientY: ((90 - lat) / 180) * h - dy };
  };

  it('a click 12 px from a mouth-only river picks it and shows its tooltip', () => {
    const m = mountPick();
    press(m.canvas, 'mouse', nearAmazon(12));
    expect(m.onPickRiver).toHaveBeenCalledWith('catalog:amazon');
    expect(m.container.querySelector('[data-hud="tooltip"]')).not.toBeNull();
  });

  it('17 px from the mouth picks nothing', () => {
    const m = mountPick();
    press(m.canvas, 'mouse', nearAmazon(17));
    press(m.canvas, 'touch', nearAmazon(17));
    expect(m.onPickRiver).not.toHaveBeenCalled();
  });

  it('a phone tap 12 px from the mouth picks it without probing the water', () => {
    const onPickRiver = vi.fn();
    const m = mountLive(<LedgerOcean width={360} height={180} onPickRiver={onPickRiver} />);
    m.frames(2);
    const reads = count('readPixels');
    const canvas = screen.getByLabelText(/Ledger ocean/);
    canvas.getBoundingClientRect = () => ({ ...RECT, width: 360, height: 180, right: 360, bottom: 180 });
    press(canvas, 'touch', nearAmazon(12, 360, 180));
    m.frames(8);
    expect(onPickRiver).toHaveBeenCalledWith('catalog:amazon');
    expect(count('readPixels')).toBe(reads);
  });

  it('shows a pointer cursor around a mouth-only river', () => {
    const m = mountPick();
    act(() => { fireEvent.pointerMove(m.canvas, { pointerType: 'mouse', ...nearAmazon(12) }); });
    expect(m.canvas.style.cursor).toBe('pointer');
  });
});
