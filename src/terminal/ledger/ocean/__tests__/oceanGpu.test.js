import { describe, it, expect } from 'vitest';
import { createRecordingGL } from '../../../gl/__tests__/recordingGL';
import { makeGrid, DT_DAYS } from '../grid';
import { diffusionSchedule } from '../referenceStep';
import { createOceanGpu } from '../gpu/oceanGpu';

const grid = makeGrid(8, 4);
const staticData = new Float32Array(grid.n * 4);
const rowData = new Float32Array(grid.ny * 2 * 4);
const withFloat = () => createRecordingGL({ version: 2, extensions: ['EXT_color_buffer_float'] });
const make = (gl, opts = {}) => createOceanGpu(gl, { grid, staticData, rowData, vao: { __tag: 'vao:test' }, ...opts });

// Replays the WHOLE log (FBO→texture links are made at creation time), and
// for every draw at index >= from checks that the texture attached to the
// bound FBO is not bound on any texture unit (a WebGL feedback loop).
function feedback(log, from) {
  const fboTex = new Map();
  const bound = new Map();
  let fbo = null;
  let unit = 0;
  let bad = 0;
  let draws = 0;
  log.forEach(([name, ...a], idx) => {
    if (name === 'bindFramebuffer') fbo = a[1];
    else if (name === 'framebufferTexture2D') fboTex.set(fbo, a[3]);
    else if (name === 'activeTexture') unit = a[0] - 0x84c0;
    else if (name === 'bindTexture') bound.set(unit, a[1]);
    else if (name === 'drawArrays' && idx >= from) {
      draws++;
      const t = fboTex.get(fbo);
      if (t && [...bound.values()].includes(t)) bad++;
    }
  });
  return { bad, draws };
}

describe('createOceanGpu', () => {
  it('returns null without float render targets', () => {
    expect(make(createRecordingGL({ version: 2 }))).toBeNull();
  });

  it('runs 3 BFECC passes, each diffusion substep, and one react pass per step', () => {
    const gl = withFloat();
    const gpu = make(gl, { diffusivity: 5e6 });
    const { sub } = diffusionSchedule(grid, DT_DAYS, 5e6);
    expect(sub).toBeGreaterThan(1);
    const start = gl.__log.length;
    gpu.step();
    const stepLog = gl.__log.slice(start);
    expect(stepLog.filter((e) => e[0] === 'drawArrays')).toHaveLength(3 + sub + 1);
    expect(stepLog).toContainEqual(['viewport', 0, 0, 8, 4]);
    expect(stepLog[stepLog.length - 1]).toEqual(['bindFramebuffer', gl.FRAMEBUFFER, null]);
  });

  it('steps the tracer with every step only while it is enabled; stepTracer runs it alone', () => {
    const gl = withFloat();
    const gpu = make(gl, { diffusivity: 0 });
    const draws = () => gl.__log.filter((e) => e[0] === 'drawArrays').length;
    let d = draws(); gpu.step(); expect(draws() - d).toBe(4);
    gpu.stepTracer(3); expect(draws() - d).toBe(4);           // off: a no-op
    gpu.setTracerEnabled(true);
    d = draws(); gpu.step(); expect(draws() - d).toBe(8);     // ocean + tracer
    d = draws(); gpu.stepTracer(3); expect(draws() - d).toBe(12);
    expect(gpu.tracerTexture()).not.toBe(gpu.stateTexture());
    gpu.setTracerEnabled(false);
    d = draws(); gpu.step(); expect(draws() - d).toBe(4);
  });

  it('skips diffusion entirely when D = 0', () => {
    const gl = withFloat();
    const gpu = make(gl, { diffusivity: 0 });
    const start = gl.__log.length;
    gpu.step();
    expect(gl.__log.slice(start).filter((e) => e[0] === 'drawArrays')).toHaveLength(4);
  });

  it('never renders into a texture it is sampling', () => {
    const gl = withFloat();
    const gpu = make(gl, { diffusivity: 5e6 });
    const start = gl.__log.length;
    for (let s = 0; s < 3; s++) gpu.step();
    const { bad, draws } = feedback(gl.__log, start);
    expect(draws).toBe(3 * (3 + diffusionSchedule(grid, DT_DAYS, 5e6).sub + 1));
    expect(bad).toBe(0);
  });

  it('reads back the current state', () => {
    const gl = withFloat();
    const gpu = make(gl);
    expect(gpu.readState()).toHaveLength(grid.n * 4);
    expect(gl.__log.some((e) => e[0] === 'readPixels')).toBe(true);
  });

  it('releases every GL object when a sim program fails to build, then rethrows', () => {
    const gl = withFloat();
    let links = 0;
    gl.getProgramParameter = () => { links += 1; return links !== 3; }; // the 3rd sim program fails to link
    expect(() => make(gl)).toThrow(/failed to link/);
    const n = (name) => gl.__log.filter((e) => e[0] === name).length;
    expect(n('createTexture')).toBe(10); // static, rows, sources, tracer sources, 2 state, 2 tracer, fwd, corr
    expect(n('deleteTexture')).toBe(n('createTexture'));
    expect(n('createFramebuffer')).toBe(6);
    expect(n('deleteFramebuffer')).toBe(n('createFramebuffer'));
    expect(n('createProgram')).toBe(3);
    expect(n('deleteProgram')).toBe(n('createProgram'));
  });
  it('reads one cell of the current state texture', () => {
    const gl = withFloat();
    const gpu = make(gl);
    gpu.step();                                   // read and write have swapped at least once
    const fboTex = new Map();
    let cur = null;
    for (const [name, ...a] of gl.__log) {
      if (name === 'bindFramebuffer') cur = a[1];
      else if (name === 'framebufferTexture2D') fboTex.set(cur, a[3]);
    }
    const start = gl.__log.length;
    expect(gpu.readCell(5, 2)).toHaveLength(4);
    const log = gl.__log.slice(start);
    expect(log[1]).toEqual(['readPixels', 5, 2, 1, 1, gl.RGBA, gl.FLOAT, [0, 0, 0, 0]]);
    expect(fboTex.get(log[0][2])).toBe(gpu.stateTexture().__tag);
  });

  it('writes source rows into the same texture setSources fills, without a full upload', () => {
    const gl = withFloat();
    const gpu = make(gl);
    gpu.setSources(new Float32Array(grid.n * 4));
    const srcTex = gl.__log.filter((e) => e[0] === 'bindTexture').at(-1)[2];
    const mark = gl.__log.length;
    const rows = new Float32Array(grid.nx * 2 * 4).fill(2);
    gpu.setSourceRows(1, 2, rows);
    const tail = gl.__log.slice(mark);
    expect(tail).toEqual([
      ['bindTexture', gl.TEXTURE_2D, srcTex],
      ['texSubImage2D', gl.TEXTURE_2D, 0, 0, 1, grid.nx, 2, gl.RGBA, gl.FLOAT, Array.from(rows)],
    ]);
  });
});
