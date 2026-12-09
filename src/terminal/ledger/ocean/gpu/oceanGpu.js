// oceanGpu.js — the Ledger ocean on WebGL2. One step = BFECC (advect,
// correct, final) + diffusion substeps + react/inject, matching
// referenceStep.step() pass for pass. React-free so the parity probe can
// drive it directly. Texture units: 0 = state/src, 1 = static, 2 = rows,
// 3 = fwd/corr/sources.

import { buildProgram } from '../../../gl/glHost';
import {
  probeFloatTargets, createFloatTexture, createFloatTarget, createPingPong,
  disposeTarget, readTarget, readTexel, uploadFloatTexture, uploadFloatRows,
} from '../../../gl/pingPong';
import { DT_DAYS } from '../grid';
import { TAU_T_DAYS, TAU_N_DAYS } from '../kinetics';
import { EDDY_DIFFUSIVITY_KM2_DAY, diffusionSchedule } from '../referenceStep';
import { SIM_VS, SIM_PROGRAMS, SHARED_UNIFORMS } from './shaders';

const UNIT = { src: 0, static: 1, rows: 2, aux: 3 };
const SAMPLER_UNITS = { uSrc: UNIT.src, uState: UNIT.src, uFwd: UNIT.aux, uCorr: UNIT.aux, uSources: UNIT.aux };

export function createOceanGpu(gl, {
  grid, staticData, rowData, vao,
  diffusivity = EDDY_DIFFUSIVITY_KM2_DAY,
  dtDays = DT_DAYS,
}) {
  if (!probeFloatTargets(gl)) return null;
  const { nx, ny, n } = grid;

  const staticTex = createFloatTexture(gl, nx, ny, staticData);
  const rowsTex = createFloatTexture(gl, ny, 2, rowData);
  const sourcesTex = createFloatTexture(gl, nx, ny, new Float32Array(n * 4));
  const state = createPingPong(gl, nx, ny, new Float32Array(n * 4));
  // The tracer: a second state fed only by the lit river's source, stepped by
  // the same passes, so the display can isolate that river's plume exactly
  // (the transport and reactions are linear per source; the guard clamps only
  // non-finite or negative values and the DO-deficit ceiling).
  const tracerSourcesTex = createFloatTexture(gl, nx, ny, new Float32Array(n * 4));
  const tracer = createPingPong(gl, nx, ny, new Float32Array(n * 4));
  const fwd = createFloatTarget(gl, nx, ny);
  const corr = createFloatTarget(gl, nx, ny);
  const textures = [staticTex, rowsTex, sourcesTex, tracerSourcesTex];
  const P = {};
  // One release path for construction failure and for dispose(): programs,
  // ping-pong, scratch targets, then the plain textures.
  const release = () => {
    for (const { prog } of Object.values(P)) gl.deleteProgram(prog);
    state?.dispose();
    tracer?.dispose();
    disposeTarget(gl, fwd);
    disposeTarget(gl, corr);
    for (const t of textures) gl.deleteTexture(t);
  };
  if (!state || !tracer || !fwd || !corr) {
    release();
    return null;
  }

  try {
    for (const [name, def] of Object.entries(SIM_PROGRAMS)) {
      const prog = buildProgram(gl, SIM_VS, def.fs, { label: `ocean:${name}` });
      const U = {};
      for (const u of [...SHARED_UNIFORMS, ...def.uniforms]) U[u] = gl.getUniformLocation(prog, u);
      gl.useProgram(prog);
      gl.uniform1i(U.uStatic, UNIT.static);
      gl.uniform1i(U.uRows, UNIT.rows);
      gl.uniform2f(U.uGrid, nx, ny);
      gl.uniform1f(U.uCellKm, grid.cellKm);
      for (const u of def.uniforms) if (u in SAMPLER_UNITS) gl.uniform1i(U[u], SAMPLER_UNITS[u]);
      P[name] = { prog, U };
    }
  } catch (err) {
    // A program that fails mid-loop must not strand the 10 textures, 6
    // framebuffers and the programs already built. buildProgram has already
    // deleted the failed program itself.
    release();
    throw err;
  }
  gl.useProgram(P.react.prog);
  gl.uniform1f(P.react.U.uTauT, TAU_T_DAYS);
  gl.uniform1f(P.react.U.uTauN, TAU_N_DAYS);

  const sched = diffusionSchedule(grid, dtDays, diffusivity);

  const bind = (unit, tex) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  };
  const draw = (target) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // One step of one field: BFECC advect/correct/final, diffusion substeps,
  // then react + inject from its source texture.
  const stepField = (st, srcTex, reactions) => {
    gl.useProgram(P.advect.prog);
    gl.uniform1f(P.advect.U.uDt, dtDays);
    bind(UNIT.aux, srcTex);
    bind(UNIT.src, st.read.tex);
    draw(fwd);

    gl.useProgram(P.correct.prog);
    gl.uniform1f(P.correct.U.uDt, dtDays);
    bind(UNIT.src, st.read.tex);
    bind(UNIT.aux, fwd.tex);
    draw(corr);

    gl.useProgram(P.final.prog);
    gl.uniform1f(P.final.U.uDt, dtDays);
    bind(UNIT.src, st.read.tex);
    bind(UNIT.aux, corr.tex);
    draw(st.write);
    st.swap();

    if (sched.sub > 0) {
      gl.useProgram(P.diffuse.prog);
      gl.uniform1f(P.diffuse.U.uD, diffusivity);
      gl.uniform1f(P.diffuse.U.uH, sched.h);
      bind(UNIT.aux, srcTex);
      for (let s = 0; s < sched.sub; s++) {
        bind(UNIT.src, st.read.tex);
        draw(st.write);
        st.swap();
      }
    }

    gl.useProgram(P.react.prog);
    gl.uniform1f(P.react.U.uDt, dtDays);
    gl.uniform1f(P.react.U.uReact, reactions ? 1 : 0);
    bind(UNIT.src, st.read.tex);
    bind(UNIT.aux, srcTex);
    draw(st.write);
    st.swap();
  };
  const begin = () => {
    gl.bindVertexArray(vao);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, nx, ny);
    bind(UNIT.static, staticTex);
    bind(UNIT.rows, rowsTex);
  };
  let tracerOn = false;
  const zeros = () => new Float32Array(n * 4);

  return {
    step({ reactions = true } = {}) {
      begin();
      stepField(state, sourcesTex, reactions);
      if (tracerOn) stepField(tracer, tracerSourcesTex, reactions);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    // Steps the tracer alone (its spin-up after the lit river changes).
    stepTracer(count = 1, { reactions = true } = {}) {
      if (!tracerOn || count <= 0) return;
      begin();
      for (let i = 0; i < count; i++) stepField(tracer, tracerSourcesTex, reactions);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    // On: the tracer steps with every step(). Off: it stops (frozen, so a
    // fade-out can still read it; clearTracer empties it).
    setTracerEnabled(on) {
      tracerOn = !!on;
    },
    tracerEnabled() {
      return tracerOn;
    },
    clearTracer() {
      uploadFloatTexture(gl, tracer.read.tex, nx, ny, zeros());
    },
    setTracerSources(data) {
      uploadFloatTexture(gl, tracerSourcesTex, nx, ny, data);
    },
    setTracerSourceRows(j0, rows, data) {
      uploadFloatRows(gl, tracerSourcesTex, nx, j0, rows, data);
    },
    tracerTexture() {
      return tracer.read.tex;
    },
    setState(data) {
      uploadFloatTexture(gl, state.read.tex, nx, ny, data);
    },
    setSources(data) {
      uploadFloatTexture(gl, sourcesTex, nx, ny, data);
    },
    // Rows j0..j0+rows-1 of the source texture (the ghost's row bands).
    setSourceRows(j0, rows, data) {
      uploadFloatRows(gl, sourcesTex, nx, j0, rows, data);
    },
    readState() {
      return readTarget(gl, state.read);
    },
    // [ΔT, BOD, NO₃, D] of cell (i, j); row 0 = south. A pipeline stall: call
    // at most PROBE_INTERVAL_MS apart.
    readCell(i, j) {
      return readTexel(gl, state.read, i, j);
    },
    stateTexture() {
      return state.read.tex;
    },
    staticTexture() {
      return staticTex;
    },
    dispose() {
      release();
    },
  };
}
