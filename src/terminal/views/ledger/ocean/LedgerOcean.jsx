// LedgerOcean.jsx — the Ledger ocean: WebGL2 advection of audited discharge,
// composited on the shared harness, with the HUD overlay (OceanHud). The sim
// runs inside onInit/draw; the ledger is never written. Sources = the ambient
// presets and mouth-only catalog rivers plus every archived verdict (straight-line course to its snapped
// ocean cell). Without float render targets (or if a sim program fails to
// build) it draws the static coastline only; without WebGL2 it says so.
//
// Lifecycle:
// - Size changes resize the canvas in place (hostRef.resize). The host is
//   built once per GL context, never per size: a rebuild would loseContext()
//   on dispose, and the next getContext() on the same canvas returns that
//   dead context (CouncilField pattern).
// - A lost context suspends drawing. On restore the canvas is remounted
//   (key = generation) and the host rebuilt; the ocean restarts from T+0,
//   because its state lived in GPU memory.
// - Reduced motion: no running loop. The warm-up (800 steps, 16 per frame) starts once sourcesReady and chains its own frames; then one frame is held and repainted only on demand (resize, new source, ghost), never idled.
// - Pick: a click or tap on a river course (or its ring) selects it through
//   onPickRiver, and never also probes the water under it.
// - Probe: a 1-texel float readback of the state, at most every
//   PROBE_INTERVAL_MS of frame time; mouse hover on desktop, tap elsewhere
//   (a touch that moves TAP_SLOP_PX or more is a scroll and does not probe).
// - Ghost: the form draft as a provisional source, written into the source texture by row bands (never a full upload, never a warm-up reset); dashed and labelled PROVISIONAL in the HUD.
// - Seal: holdClock eases the clock to 2 % over 600 ms of wall time (exact per-frame mean); sealHash flares its course over 1.2 s, then onSealDone.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShaderCanvas } from '../../../gl/useShaderCanvas';
import { createFloatTexture } from '../../../gl/pingPong';
import { getOceanWorld } from '../../../ledger/ocean/oceanWorld';
import { createOceanGpu } from '../../../ledger/ocean/gpu/oceanGpu';
import { createParticleLayer } from '../../../ledger/ocean/gpu/particleLayer';
import { createVeinLayer } from '../../../ledger/ocean/gpu/veinLayer';
import { buildVeins, nearestVein, arcPxAt } from '../../../ledger/ocean/veinGeometry';
import { PULSE, PULSE_VETO, crestOffset, mouthPhase, mouthGain, bloomAt, bloomScale, parcelCarrier } from '../../../ledger/ocean/veinPulse';
import { veinStates } from './activeVein';
import { riverState } from '../../../ledger/ocean/kinetics';
import {
  prepareRiver, fillParticles, advanceParcelPhase, writeFlare, particleColor, pulseParcels, GHOST_ALPHA, PARTICLES_PER_RIVER, FLOATS_PER_PARTICLE,
} from '../../../ledger/ocean/riverStage';
import { packSources, packSourceRows, sourceRowBands, scaledSource } from '../../../ledger/ocean/gpu/gpuData';
import { verdictSources, buildSource, ghostSourceSpec } from '../../../ledger/ocean/sources';
import { SIM_VS, COMPOSITE_FS, COMPOSITE_UNIFORMS } from '../../../ledger/ocean/gpu/shaders';
import { OCEAN_EXPOSURE, OCEAN_FLOW, OCEAN_ISOLATE } from '../../../ledger/ocean/gpu/palette';
import { DT_DAYS } from '../../../ledger/ocean/grid';
import { DISPLAY_LAND_NX, DISPLAY_LAND_NY, displayLandMask, displayLandMix } from '../../../ledger/ocean/displayLand';
import { flowPhases } from '../../../ledger/ocean/flowPhase';
import { createStepClock } from '../../../ledger/ocean/clock';
import { createOceanDriver, REDUCED_MOTION_DAYS } from './oceanDriver';
import { createClockEase, SEAL_FLARE_MS } from './clockEase';
import OceanHud from './OceanHud';
import { FRAME_MS, WORLD_VIEW, basinView, easeInOut, lerpView, sameView, viewVec4 } from './camera';
import {
  COMPACT_BELOW_PX, DEFAULT_COMPRESSION, FLARE_PX, PARTICLE_PX, PROBE_INTERVAL_MS, PROBE_TAP_HOLD_MS,
  MOUTH_HIT_PX, RING_TAP_RADIUS_PX, VEIN_HIT_PX, VEIN_TAP_RADIUS_PX, describeSites, formatProbe, nextCompression, pickSite, pointerToLonLat,
} from './hudFormat';

const CONTEXT_OPTIONS = { alpha: false, antialias: false, premultipliedAlpha: false };
const NO_VERDICTS = [];
const TAP_SLOP_PX = 8; // a press that moves further is a scroll or a drag, not a tap

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function paint({ gl, prog, U, vao }, grid, tex, sim, tsec, flow = [0, 0.5], isolate = 0, view = WORLD_VIEW, landHi = null) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.useProgram(prog);
  gl.bindVertexArray(vao);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sim ? sim.stateTexture() : tex.zero);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, tex.static);
  // The lit river's tracer on unit 2 (the state again when there is no sim:
  // isolate is 0 then, so it is never read).
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, sim ? sim.tracerTexture() : tex.zero);
  gl.uniform1i(U.uState, 0);
  gl.uniform1i(U.uStatic, 1);
  gl.uniform1i(U.uTracer, 2);
  gl.uniform1f(U.uIsolate, sim ? isolate : 0);
  gl.uniform1f(U.uDim, OCEAN_ISOLATE.dim);
  const v = viewVec4(view);
  gl.uniform4f(U.uView, v[0], v[1], v[2], v[3]);
  // The fine display coast (unit 3) once it is built; the grid's alone until then.
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, landHi);
  gl.uniform1i(U.uLandHi, 3);
  gl.uniform1f(U.uLandHiMix, landHi ? displayLandMix(view.span) : 0);
  gl.uniform2f(U.uGrid, grid.nx, grid.ny);
  gl.uniform2f(U.uRes, gl.canvas.width, gl.canvas.height);
  gl.uniform1f(U.uTime, tsec);
  const { ref, gain, rim, aberration } = OCEAN_EXPOSURE;
  gl.uniform4f(U.uRef, ref[0], ref[1], ref[2], ref[3]);
  gl.uniform4f(U.uGain, gain[0], gain[1], gain[2], gain[3]);
  gl.uniform1f(U.uRim, rim);
  gl.uniform1f(U.uAberration, aberration);
  gl.uniform1f(U.uCellKm, grid.cellKm);
  gl.uniform2f(U.uFlowPhase, flow[0], flow[1]);
  gl.uniform1f(U.uFlowGain, OCEAN_FLOW.gain);
  gl.uniform1f(U.uFlowScale, OCEAN_FLOW.scale);
  gl.uniform1f(U.uFlowSpanDays, OCEAN_FLOW.spanDays);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

// The rivers whose parcels are drawn: only the lit vein (stable array per id).
const NO_RIVERS = [];
const activeRiversCache = new WeakMap();
function activeRiversOf(all, activeId) {
  if (!activeId) return NO_RIVERS;
  let byId = activeRiversCache.get(all);
  if (!byId) { byId = new Map(); activeRiversCache.set(all, byId); }
  if (!byId.has(activeId)) byId.set(activeId, all.filter((r) => r.id === activeId));
  return byId.get(activeId);
}

// The plume pulse: which source's rows carry an extra k × its load.
const NO_PULSE = Object.freeze({ src: null, k: 0, at: -Infinity });
const PULSE_REWRITE_MS = 100;
const LIT_PARCEL_SPACING_PX = 3; // device px of on-screen course per lit parcel
// The `extra` sources for a row rewrite: the ghost, and the pulse's scaled copy.
function rowExtras(ghost, pulse) {
  const out = ghost ? [ghost] : [];
  if (pulse.src && pulse.k !== 0) out.push(scaledSource(pulse.src, pulse.k));
  return out;
}

function writeBloom({ lon, lat, rgb, alpha }, out, index) {
  const o = index * FLOATS_PER_PARTICLE;
  out[o] = lon / 180;
  out[o + 1] = lat / 90;
  out[o + 2] = rgb[0];
  out[o + 3] = rgb[1];
  out[o + 4] = rgb[2];
  out[o + 5] = alpha;
}

export default function LedgerOcean({
  width,
  height,
  daysPerSecond = DEFAULT_COMPRESSION,
  verdicts = NO_VERDICTS,
  latestHash = null,
  sourcesReady = true,
  ghost = null,
  holdClock = false,
  sealHash = null,
  onSealDone = null,
  onFrame = null, // (simDays, displayDays): step-clock days, and the wall-time interpolated display days
  activeSourceId = null, // the lit vein (activeVein.activeVeinFor); null = every river at rest
  activeTone = 'normal', // 'normal' | 'veto'
  onPickRiver = null, // (sourceId): a river clicked or tapped on the map
}) {
  const canvasRef = useRef(null);
  const hudRef = useRef(null);
  const world = useMemo(() => getOceanWorld(), []);

  // The camera (author ruling 2026-12-09): a lit river's basin is framed —
  // course plus plume, inside the band the readouts leave free — over
  // FRAME_MS on the wall clock (snapped under reduced motion); WORLD pins the
  // whole map until another river is lit. Every layer reads viewRef in draw;
  // the HUD gets it as state.
  const rootRef = useRef(null);
  const [view, setView] = useState(WORLD_VIEW);
  const viewRef = useRef(WORLD_VIEW);
  const camRef = useRef({ from: WORLD_VIEW, to: WORLD_VIEW, t0: 0 });
  const [worldPinned, setWorldPinned] = useState(false);
  const landHiRef = useRef(null); // the display coast texture (displayLand.js), per GL context
  // Reduced motion as the current draw context was built with it: the harness
  // re-reads the media query on every rebuild (a context restore) and passes
  // it to each draw, so `draw` records it here. Frame requests, the seal and
  // the HUD follow this value, never a read of their own. Until the first draw
  // it holds the mount-time read.
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);
  const rmRef = useRef(reducedMotion);
  const [dps, setDps] = useState(daysPerSecond);
  const [mode, setMode] = useState('live'); // 'live' | 'static' | 'static-shader' | 'unsupported' | 'lost'
  const [generation, setGeneration] = useState(0);

  const simRef = useRef(null);
  const driverRef = useRef(null);
  const texRef = useRef(null);
  const uploadedRef = useRef(null);
  const ghostUploadedRef = useRef(null);
  const lostRef = useRef(false);
  const warmRef = useRef(false);
  const dirtyRef = useRef(true);
  const particlesRef = useRef(null);
  const fillRef = useRef({ rivers: null, n: 0 });
  const rafRef = useRef(0);
  const drawRef = useRef(null);
  const requestFrameRef = useRef(() => {});
  const readyRef = useRef(sourcesReady);
  readyRef.current = sourcesReady;
  const easeRef = useRef(null);
  if (easeRef.current === null) easeRef.current = createClockEase();
  const holdRef = useRef(holdClock);
  holdRef.current = holdClock;
  const flareRef = useRef(null);
  const onSealDoneRef = useRef(onSealDone);
  onSealDoneRef.current = onSealDone;
  const phaseRef = useRef(new Map());   // river id → parcel phase (survives ghost edits)
  const lastDisplayRef = useRef(0);
  const sizeRef = useRef({ width, height });
  const probeRef = useRef(null);
  const probeAtRef = useRef(-Infinity);
  const tapTimerRef = useRef(0);
  const tapStartRef = useRef(null);
  const dpsRef = useRef(dps);
  dpsRef.current = dps;
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;
  const onPickRiverRef = useRef(onPickRiver);
  onPickRiverRef.current = onPickRiver;

  const userSources = useMemo(() => verdictSources(verdicts, world.grid, world.mask), [world, verdicts]);
  const sources = useMemo(() => [...world.sources, ...userSources], [world, userSources]);
  const sourceData = useMemo(
    () => (userSources.length ? packSources(world.grid, world.mask.land, sources) : world.ambientSourceData),
    [world, sources, userSources],
  );
  // The ghost (spec §3, §4 Form): the unsubmitted draft as a provisional
  // source. It never joins `sources`/`sourceData` — that path re-uploads the
  // whole 2 MB source texture and restarts a reduced-motion warm-up. `draw`
  // writes it into the source texture by row bands instead.
  const ghostSource = useMemo(
    () => (ghost ? buildSource(ghostSourceSpec(ghost), world.grid, world.mask) : null),
    [world, ghost],
  );
  const ghostRef = useRef(ghostSource);
  ghostRef.current = ghostSource;
  const sites = useMemo(
    () => describeSites(ghostSource ? [...sources, ghostSource] : sources, verdicts, ghost, { width, height, view }),
    [sources, verdicts, ghostSource, ghost, width, height, view],
  );
  const sitesRef = useRef(sites);
  sitesRef.current = sites;
  const compactRef = useRef(width < COMPACT_BELOW_PX);
  compactRef.current = width < COMPACT_BELOW_PX;
  const sourceDataRef = useRef(sourceData);
  sourceDataRef.current = sourceData;
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;

  // River stage: one prepared river per source with a course to walk.
  const riverBuf = useMemo(() => {
    const rivers = sources.map((s) => prepareRiver(s));
    if (ghostSource) rivers.push(prepareRiver(ghostSource, { alpha: GHOST_ALPHA }));
    const drawn = rivers.filter(Boolean);
    // + 2 vertices: the seal flare's slot (writeFlare) and the mouth bloom's, after the parcels.
    return { rivers: drawn, buf: new Float32Array((drawn.length * PARTICLES_PER_RIVER + 2) * FLOATS_PER_PARTICLE) };
  }, [sources, ghostSource]);
  const riverBufRef = useRef(riverBuf);
  riverBufRef.current = riverBuf;

  // Veins (river veins spec §2.1–2.2): every river as a ribbon — a neutral
  // hairline at rest, faint kinetics colour on hover, and the active vein lit
  // with the wall-clock carrier. Geometry is rebuilt in draw whenever the river
  // set, the backing size, the layer (context restore) or a state changes.
  const veinsRef = useRef(null);
  const veinBuiltRef = useRef({ key: null, built: null, layer: null });
  const [hoverId, setHoverId] = useState(null);
  const hoverRef = useRef(null);
  const activeRef = useRef({ id: activeSourceId, tone: activeTone, hover: hoverId });
  activeRef.current = { id: activeSourceId, tone: activeTone, hover: hoverId };
  const dischargeOf = useMemo(() => {
    const m = new Map(sources.map((x) => [x.id, x.dischargeM3s]));
    if (ghostSource) m.set(ghostSource.id, ghostSource.dischargeM3s);
    return (id) => m.get(id);
  }, [sources, ghostSource]);
  const dischargeOfRef = useRef(dischargeOf);
  dischargeOfRef.current = dischargeOf;

  const pulseRef = useRef(NO_PULSE);
  // Plume isolation: which source feeds the tracer (and at what pulse gain),
  // how many spin-up steps it still owes, and the wall-clock isolate ramp.
  const tracerRef = useRef({ src: null, gain: 1, spin: 0, stale: false });
  const isoRef = useRef(0);
  const tracerZeros = useMemo(() => new Float32Array(world.grid.n * 4), [world]);


  const drawVeins = (gl, now) => {
    const layer = veinsRef.current;
    if (!layer) return;
    const { rivers } = riverBufRef.current;
    const { id: activeId, tone, hover } = activeRef.current;
    const W = gl.canvas.width; const H = gl.canvas.height;
    const vb = veinBuiltRef.current;
    const view = viewRef.current;
    if (vb.key?.rivers !== rivers || vb.key.W !== W || vb.key.H !== H || vb.key.activeId !== activeId
      || vb.key.hover !== hover || vb.layer !== layer || vb.key.view !== view) {
      const dpr = W / Math.max(1, sizeRef.current.width);
      const built = buildVeins(rivers, {
        width: W / dpr, height: H / dpr, dpr,
        states: veinStates(rivers, { activeId, hoverId: hover }),
        dischargeOf: dischargeOfRef.current,
        view,
      });
      layer.upload(built.data);
      veinBuiltRef.current = { key: { rivers, W, H, activeId, hover, view }, built, layer };
    }
    const { built } = veinBuiltRef.current;
    const order = { rest: 0, hover: 1, active: 2 };
    const ranges = [...built.ranges].sort((a, b) => order[a.state] - order[b.state]);
    const scale = W / Math.max(1, sizeRef.current.width);
    for (const rg of ranges) {
      let carrier = null;
      if (rg.state === 'active' && !rmRef.current) {
        const veto = tone === 'veto';
        const hz = veto ? PULSE_VETO.hz : PULSE.hz;
        carrier = {
          crest: crestOffset(now / 1000, hz),
          amp: veto ? PULSE_VETO.amp : PULSE.amp,
          base: veto ? PULSE_VETO.base : PULSE.base,
          tint: veto ? PULSE_VETO.tint : undefined,
          tintMix: veto ? PULSE_VETO.tintMix : 0,
          crestWhite: veto ? PULSE_VETO.crestWhite : PULSE.crestWhite,
        };
      }
      layer.draw(rg, { carrier, aaPx: 1.5 * scale });
    }
  };

  const readProbe = (now, sim) => {
    const p = probeRef.current;
    if (!p) return;
    // Throttled. A held reduced-motion ocean has no loop, so ask for the frame
    // that will read it (a no-op while the loop runs).
    if (now - probeAtRef.current < PROBE_INTERVAL_MS) {
      requestFrameRef.current();
      return;
    }
    probeAtRef.current = now;
    const land = !!world.mask.land[p.k];
    const v = land || !sim ? null : sim.readCell(p.i, p.j);
    hudRef.current?.setProbe(formatProbe(p.lon, p.lat, v, land));
  };

  // River stage (spec §3) plus the seal flare (spec §4): PARTICLES_PER_RIVER
  // parcels per river, positions and colours from the exact kinetics, drawn as
  // GL points over the composite. Parcels glide on display time (step clock +
  // its wall-time remainder, slowed to ≥ MIN_CYCLE_S per course), re-filled
  // whenever it moves or the river set changes; while a flare runs, every
  // frame, with the flare as one extra vertex after them.
  // The lit vein's bloom at `now`, from its built range (crest phase at the mouth).
  const bloomFor = (river, now) => {
    const rg = veinBuiltRef.current.built?.ranges.find((x) => x.id === river.id);
    if (!rg) return null;
    const veto = activeRef.current.tone === 'veto';
    const hz = veto ? PULSE_VETO.hz : PULSE.hz;
    const { sizePx, alpha } = bloomAt(mouthPhase(now / 1000, hz, rg.coursePx, rg.lambdaPx));
    const col = particleColor(riverState(river.kernel, river.travelDays, river.hyd), river.sat, 1, new Float32Array(4), 0);
    const rgb = veto ? col.slice(0, 3).map((c, i) => c + (PULSE_VETO.tint[i] - c) * PULSE_VETO.tintMix) : col.slice(0, 3);
    const [lon, lat] = river.course[river.course.length - 1];
    const p = veto ? PULSE_VETO : PULSE;
    const carrier = { crest: crestOffset(now / 1000, hz), lambdaPx: rg.lambdaPx, base: p.base, amp: p.amp };
    return { lon, lat, rgb, alpha: alpha * (river.alpha ?? 1), sizePx, coursePx: rg.coursePx, carrier };
  };

  const drawParticles = (gl, now) => {
    // The flare's timing runs even with nothing to draw it on (a restore that
    // failed to rebuild the particle layer or the sim), so a pending seal
    // completes and releases the clock whenever drawing resumes. While the
    // context is lost `draw` returns before reaching here, so the flare waits
    // (the ocean is suspended too); the restore rebuild then finishes it.
    const flare = flareRef.current;
    let frac = null;
    if (flare) {
      if (flare.t0 === null) flare.t0 = now;
      frac = (now - flare.t0) / SEAL_FLARE_MS;
      if (frac >= 1) {
        flareRef.current = null;
        frac = null;
        onSealDoneRef.current?.();
      }
    }
    const layer = particlesRef.current;
    const driver = driverRef.current;
    if (!layer || !driver) return;
    const { rivers: allRivers, buf } = riverBufRef.current;
    // Parcels only on the lit vein: at rest the map is a hairline network (author ruling 2026-12-09).
    const activeId = activeRef.current.id;
    const rivers = activeRiversOf(allRivers, activeId);
    const disp = driver.displayDays();
    const dD = disp - lastDisplayRef.current;
    lastDisplayRef.current = disp;
    const phases = phaseRef.current;
    if (dD > 0) {
      for (const r of rivers) phases.set(r.id, advanceParcelPhase(phases.get(r.id) ?? 0, dD, r.travelDays, dpsRef.current));
    }
    const scale = gl.canvas.width / Math.max(1, sizeRef.current.width);
    drawVeins(gl, now);
    // Mouth bloom (spec §2.3): as each carrier crest reaches the sea, a soft
    // point at the river's last course point, swelling and fading on the
    // wall clock. Not under reduced motion.
    const bloom = !rmRef.current && rivers.length === 1 ? bloomFor(rivers[0], now) : null;
    // The lit river's range: its parcels are thinned to beads in every mode,
    // and carry the carrier only when it runs (no reduced motion).
    const litRange = rivers.length === 1 ? veinBuiltRef.current.built?.ranges.find((x) => x.id === rivers[0].id) ?? null : null;
    const fill = fillRef.current;
    if (frac !== null || bloom || dD > 0 || rivers !== fill.rivers || fill.activeId !== activeId || fill.litRange !== litRange) {
      const n = fillParticles(rivers, rivers.map((r) => phases.get(r.id) ?? 0), buf);
      // The carrier runs through the lit parcels too, and they are thinned to
      // about one per LIT_PARCEL_SPACING_PX of on-screen course: 256 stacked on
      // a short course read as one solid band over the ribbon (Task 8 capture).
      // Parcels sit by km, the ribbon pulses by on-screen px: arcPxAt maps one to the other.
      if (litRange) {
        const river = rivers[0];
        const stride = Math.max(1, Math.round(PARTICLES_PER_RIVER / Math.max(1, litRange.coursePx / LIT_PARCEL_SPACING_PX)));
        const carrier = bloom?.carrier ?? null;
        pulseParcels(river, phases.get(river.id) ?? 0, buf, 0, (f, q) => {
          if (q % stride !== 0) return 0;
          return carrier ? parcelCarrier(arcPxAt(litRange, f * river.courseKm), carrier) : 1;
        });
      }
      let extra = n;
      if (frac !== null) writeFlare(flare.river, frac, buf, extra++);
      if (bloom) writeBloom(bloom, buf, extra++);
      layer.upload(buf, extra);
      fillRef.current = { rivers, n, activeId, litRange };
    }
    const view = viewRef.current;
    layer.draw(0, fillRef.current.n, PARTICLE_PX * scale, view);
    if (frac !== null) layer.draw(fillRef.current.n, 1, FLARE_PX * scale, view);
    if (bloom) layer.draw(fillRef.current.n + (frac !== null ? 1 : 0), 1, bloom.sizePx * bloomScale(sizeRef.current.width) * scale, view);
  };

  const draw = (host, { now, dt, tsec, hidden, reducedMotion: rm }) => {
    if (rm !== rmRef.current) {
      rmRef.current = rm;
      setReducedMotion(rm);
    }
    if (lostRef.current) return;
    const sim = simRef.current;
    const driver = driverRef.current;
    if (sim && uploadedRef.current !== sourceDataRef.current) {
      sim.setSources(sourceDataRef.current);
      uploadedRef.current = sourceDataRef.current;
      ghostUploadedRef.current = null; // the full upload holds permanent sources only
      pulseRef.current = NO_PULSE;
      if (rm) {
        driver.resetWarmup();
        warmRef.current = false;
      }
    }
    // Ghost: rewrite only the rows its old and new splats touch (≤ 11 each),
    // from the permanent rows plus the new ghost. No warm-up reset. Under
    // reduced motion it waits for the warm-up to finish, so the provisional
    // plume is never integrated into the held frame (its parcels still show).
    if (sim && ghostUploadedRef.current !== ghostRef.current && !(rm && !warmRef.current)) {
      const prev = ghostUploadedRef.current;
      const next = ghostRef.current;
      // A pulse on the old ghost goes with it; the pulse below re-lights the new one.
      if (prev && pulseRef.current.src === prev) pulseRef.current = NO_PULSE;
      const extra = rowExtras(next, pulseRef.current);
      for (const [j0, rows] of sourceRowBands(world.grid, prev ? prev.cells : [], next ? next.cells : [])) {
        sim.setSourceRows(j0, rows, packSourceRows(world.grid, world.mask.land, sourceDataRef.current, extra, j0, rows));
      }
      ghostUploadedRef.current = next;
    }
    // Plume pulse (spec §2.3): the lit river's source rows carry mouthGain × its
    // load, rewritten at most every PULSE_REWRITE_MS on the wall clock. The gain
    // averages 1 over a cycle, so the load put into the sea is conserved. When
    // the vein goes dark, or under reduced motion, the rows return to gain 1 once.
    if (sim && ghostUploadedRef.current === ghostRef.current) {
      const pr = pulseRef.current;
      const id = activeRef.current.id;
      const act = rm || !id ? null : id === 'ghost' ? ghostRef.current : sourcesRef.current.find((x) => x.id === id) ?? null;
      let next = null;
      if (act && (act !== pr.src || now - pr.at >= PULSE_REWRITE_MS)) {
        const rg = veinBuiltRef.current.built?.ranges.find((x) => x.id === act.id);
        const hz = activeRef.current.tone === 'veto' ? PULSE_VETO.hz : PULSE.hz;
        const k = rg ? mouthGain(mouthPhase(now / 1000, hz, rg.coursePx, rg.lambdaPx)) - 1 : 0;
        next = { src: act, k, at: now };
      } else if (!act && pr.src) {
        next = NO_PULSE;
      }
      if (next) {
        const cells = [pr.src && pr.src !== next.src ? pr.src.cells : [], next.src ? next.src.cells : []];
        const extra = rowExtras(ghostRef.current, next);
        for (const [j0, rows] of sourceRowBands(world.grid, ...cells)) {
          sim.setSourceRows(j0, rows, packSourceRows(world.grid, world.mask.land, sourceDataRef.current, extra, j0, rows));
        }
        pulseRef.current = next;
      }
    }
    // Plume isolation (author ruling 2026-12-09): the tracer carries only the
    // lit river's load — × its pulse gain, like its rows in the ocean — so the
    // composite can keep that plume full and dim the rest. A new lit river
    // restarts the tracer from zero and spins it up over a few frames
    // (OCEAN_ISOLATE.spinUpDays); the composite never shows more of it than
    // the ocean holds.
    let tracerBusy = false;
    if (sim) {
      const id = activeRef.current.id;
      const act = !id ? null : id === 'ghost' ? ghostRef.current : sourcesRef.current.find((x) => x.id === id) ?? null;
      const tr = tracerRef.current;
      const gain = act && pulseRef.current.src === act ? 1 + pulseRef.current.k : 1;
      if (act !== tr.src || (act && gain !== tr.gain)) {
        const fresh = act !== tr.src;
        if (fresh) sim.setTracerEnabled(!!act);
        const cells = [tr.src && fresh ? tr.src.cells : [], act ? act.cells : []];
        const extra = act ? [scaledSource(act, gain)] : [];
        if (act || tr.src) {
          for (const [j0, rows] of sourceRowBands(world.grid, ...cells)) {
            sim.setTracerSourceRows(j0, rows, packSourceRows(world.grid, world.mask.land, tracerZeros, extra, j0, rows));
          }
        }
        if (fresh && act) sim.clearTracer();
        tracerRef.current = {
          src: act, gain, spin: fresh ? (act ? Math.round(OCEAN_ISOLATE.spinUpDays / DT_DAYS) : 0) : tr.spin,
          stale: !!act || tr.stale,
        };
      }
      const t = tracerRef.current;
      if (t.src && t.spin > 0) {
        const loaded = driver && driver.frameMs() > 20;
        const n = Math.min(t.spin, loaded ? OCEAN_ISOLATE.spinUpStepsPerFrame / 2 : OCEAN_ISOLATE.spinUpStepsPerFrame);
        sim.stepTracer(n);
        t.spin -= n;
        tracerBusy = t.spin > 0;
        dirtyRef.current = true;
      }
      // Isolate ramp on wall time; held still (snapped) under reduced motion.
      const target = t.src ? 1 : 0;
      const before = isoRef.current;
      isoRef.current = rm ? target
        : before < target ? Math.min(target, before + (dt * 1000) / OCEAN_ISOLATE.rampMs)
          : Math.max(target, before - (dt * 1000) / OCEAN_ISOLATE.rampMs);
      if (isoRef.current !== before) dirtyRef.current = true;
      // Faded out with nothing lit: the frozen tracer can go.
      if (!t.src && t.stale && isoRef.current === 0) {
        sim.clearTracer();
        t.stale = false;
      }
    }
    // Camera: ease toward the target on the wall clock; snap under reduced motion.
    {
      const cam = camRef.current;
      if (cam.t0 === null) cam.t0 = now;
      const k = rm ? 1 : Math.min(1, (now - cam.t0) / FRAME_MS);
      const v = k >= 1 || sameView(cam.from, cam.to) ? cam.to : lerpView(cam.from, cam.to, easeInOut(k));
      if (!sameView(v, viewRef.current)) {
        viewRef.current = v;
        dirtyRef.current = true;
        setView(v);
      }
    }
    let paintNow = true;
    if (rm) {
      if (driver && !warmRef.current) {
        // The warm-up waits for the archive (sourcesReady), so the held clock
        // reads one warm-up with every source in it; then it chains frames.
        if (readyRef.current) {
          warmRef.current = driver.warmupChunk(REDUCED_MOTION_DAYS);
          if (!warmRef.current) requestFrameRef.current();
        }
        paintNow = warmRef.current;
      } else {
        paintNow = dirtyRef.current;
        if (tracerBusy) requestFrameRef.current();
      }
    } else if (driver && !hidden) {
      // Seal: ease the clock on wall time; feed the driver the exact mean
      // factor over this frame's interval (frame-rate independent).
      const ease = easeRef.current;
      if (ease.held() !== holdRef.current) ease.hold(holdRef.current, now);
      driver.advance(dt, dpsRef.current * ease.meanFactor(now - dt * 1000, now));
    }
    readProbe(now, sim);
    if (paintNow) {
      // Flow texture phases on display days; held still under reduced motion.
      const flow = rm || !driver ? [0, 0.5] : flowPhases(driver.displayDays(), OCEAN_FLOW.spanDays);
      paint(host, world.grid, texRef.current, sim, tsec, flow, isoRef.current, viewRef.current, landHiRef.current?.tex ?? null);
      drawParticles(host.gl, now);
      dirtyRef.current = false;
    }
    const simDays = driver ? driver.simDays() : 0;
    hudRef.current?.setFrame({ simDays, frameMs: driver ? driver.frameMs() : 0, now });
    onFrameRef.current?.(simDays, driver ? driver.displayDays() : 0);
  };
  drawRef.current = draw;

  const { hostRef } = useShaderCanvas(canvasRef, {
    version: 2,
    strategy: 'lunar',
    vs: SIM_VS,
    fs: COMPOSITE_FS,
    uniforms: COMPOSITE_UNIFORMS,
    pixelSize: { w: width, h: height },
    setStyleSize: true,
    blend: 'none',
    contextOptions: CONTEXT_OPTIONS,
    label: 'LedgerOcean',
    trackVisibility: true,
    // Reduced motion: no running loop. The mount draw starts the warm-up and
    // requestFrame chains it; after that frames come only on demand (resize,
    // new source, ghost, probe, archive ready), so a held ocean costs nothing.
    haltOnReducedMotion: true,
    onInit: (gl, { vao }) => {
      const { grid } = world;
      // The display coast: rasterised off the first frame (~0.2 s once per
      // page), uploaded into this context if it is still the live one.
      landHiRef.current = null;
      setTimeout(() => {
        if (lostRef.current || gl.isContextLost?.()) return;
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, DISPLAY_LAND_NX, DISPLAY_LAND_NY, 0, gl.RED, gl.UNSIGNED_BYTE, displayLandMask());
        // Sampled by texelFetch (manual bilinear), like every ocean texture.
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        landHiRef.current = { tex, gl };
        dirtyRef.current = true;
        requestFrameRef.current();
      }, 0);
      lostRef.current = false;
      warmRef.current = false;
      dirtyRef.current = true;
      let sim = null;
      let failed = false;
      try {
        sim = createOceanGpu(gl, { grid, staticData: world.staticData, rowData: world.rowData, vao });
      } catch (err) {
        // createOceanGpu has released everything it built; the host itself
        // (display program + quad) is fine, so draw the static coastline.
        console.error(err);
        failed = true;
      }
      if (sim) {
        sim.setSources(sourceDataRef.current);
        uploadedRef.current = sourceDataRef.current;
        ghostUploadedRef.current = null;
        tracerRef.current = { src: null, gain: 1, spin: 0, stale: false };
        simRef.current = sim;
        driverRef.current = createOceanDriver({ clock: createStepClock(), step: () => sim.step() });
        texRef.current = { static: sim.staticTexture(), zero: null };
        fillRef.current = { rivers: null, n: 0 };
        lastDisplayRef.current = 0; // a new driver starts at T+0
        try {
          particlesRef.current = createParticleLayer(gl);
        } catch (err) {
          // The river stage draws over the ocean; without it the sim runs on.
          console.error(err);
          particlesRef.current = null;
        }
        try {
          veinsRef.current = createVeinLayer(gl);
        } catch (err) {
          // Veins are drawn over the ocean; without them the parcels still run.
          console.error(err);
          veinsRef.current = null;
        }
      } else {
        texRef.current = {
          static: createFloatTexture(gl, grid.nx, grid.ny, world.staticData),
          zero: createFloatTexture(gl, grid.nx, grid.ny, new Float32Array(grid.n * 4)),
        };
        setMode(failed ? 'static-shader' : 'static');
      }
    },
    onDispose: (gl) => {
      if (landHiRef.current?.gl === gl) gl.deleteTexture(landHiRef.current.tex);
      landHiRef.current = null;
      particlesRef.current?.dispose();
      particlesRef.current = null;
      veinsRef.current?.dispose();
      veinsRef.current = null;
      simRef.current?.dispose();
      if (texRef.current?.zero) {
        gl.deleteTexture(texRef.current.zero);
        gl.deleteTexture(texRef.current.static);
      }
      simRef.current = null;
      driverRef.current = null;
      texRef.current = null;
      uploadedRef.current = null;
      ghostUploadedRef.current = null;
    },
    draw,
    onUnsupported: () => setMode('unsupported'),
    deps: [generation],
  });

  // One frame on demand under reduced motion (at most one pending); a no-op
  // while the loop runs. A request left pending across a rebuild that turned
  // reduced motion off draws nothing.
  const requestFrame = useCallback(() => {
    if (!rmRef.current || rafRef.current) return;
    rafRef.current = requestAnimationFrame((t) => {
      rafRef.current = 0;
      const host = hostRef.current;
      if (host && rmRef.current) drawRef.current(host, { now: t, dt: 0, tsec: t / 1000, hidden: document.hidden, reducedMotion: true });
    });
  }, [hostRef]);
  requestFrameRef.current = requestFrame;

  useEffect(() => {
    const raf = rafRef; // alias: avoids a ref-in-cleanup lint warning (no new lint warnings)
    return () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, []);

  // A new source set, or the archive arriving, needs a frame under reduced motion.
  useEffect(() => {
    requestFrameRef.current();
  }, [sourceData, sourcesReady]);

  // A ghost change needs its band upload, and a held reduced-motion frame
  // repaints once to show its parcels.
  useEffect(() => {
    dirtyRef.current = true;
    requestFrameRef.current();
  }, [ghostSource]);

  // Seal (spec §4): flare the sealed verdict's course, site → mouth, then
  // report done so LedgerTab releases the clock. Nothing to flare on (reduced
  // motion, static ocean, no river stage): done at once.
  useEffect(() => {
    if (!sealHash) {
      flareRef.current = null;
      return;
    }
    const src = sourcesRef.current.find((s) => s.id === sealHash);
    const river = src ? prepareRiver(src) : null;
    if (!river || !particlesRef.current || rmRef.current || lostRef.current) {
      onSealDoneRef.current?.();
      return;
    }
    flareRef.current = { river, t0: null };
  }, [sealHash]);

  // Resize in place. Skips the mount pass (the host was just built at this
  // size): assigning canvas.width clears the drawing buffer even when the
  // value is unchanged.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (sizeRef.current.width === width && sizeRef.current.height === height) return;
    sizeRef.current = { width, height };
    host.resize(width, height);
    dirtyRef.current = true;
    requestFrameRef.current();
  }, [hostRef, width, height]);

  // Context loss (GPU reset, driver eviction, too many contexts). The listener
  // must preventDefault() or the browser never fires webglcontextrestored.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    const onLost = (e) => {
      e.preventDefault();
      lostRef.current = true;
      setMode('lost');
    };
    const onRestored = () => {
      setMode('live');
      setGeneration((g) => g + 1);
    };
    el.addEventListener('webglcontextlost', onLost);
    el.addEventListener('webglcontextrestored', onRestored);
    return () => {
      el.removeEventListener('webglcontextlost', onLost);
      el.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [generation]);

  useEffect(() => () => clearTimeout(tapTimerRef.current), []);

  const probeAt = useCallback((clientX, clientY) => {
    const el = canvasRef.current;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const p = pointerToLonLat(clientX - r.left, clientY - r.top, r.width, r.height, viewRef.current);
    if (!p) return false;
    const { i, j } = world.grid.lonLatToCell(p.lon, p.lat);
    probeRef.current = { ...p, i, j, k: world.grid.idx(i, j) };
    return true;
  }, [world]);

  const clearProbe = useCallback(() => {
    probeRef.current = null;
    hudRef.current?.setProbe(null);
  }, []);

  // The nearest river course within radiusPx css px of the pointer, or null.
  const veinAt = useCallback((clientX, clientY, radiusPx) => {
    const el = canvasRef.current;
    const built = veinBuiltRef.current.built;
    if (!el || !built) return null;
    const r = el.getBoundingClientRect();
    const k = built.W / Math.max(1, r.width);
    return nearestVein(built, (clientX - r.left) * k, (clientY - r.top) * k, radiusPx * k)?.id ?? null;
  }, []);

  // The mouth-only (catalog) river whose mouth is within MOUTH_HIT_PX, or null.
  const mouthAt = useCallback((clientX, clientY) => {
    const el = canvasRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const mouths = sitesRef.current.filter((s) => s.kind === 'catalog');
    return pickSite(mouths, clientX - r.left, clientY - r.top, r.width, r.height, MOUTH_HIT_PX, viewRef.current);
  }, []);

  // Hover (desktop only): the vein under the mouse brightens; a course or a
  // mouth within reach shows the pointer cursor.
  const hoverAt = useCallback((clientX, clientY) => {
    const id = veinAt(clientX, clientY, VEIN_HIT_PX) ?? mouthAt(clientX, clientY);
    if (id !== hoverRef.current) {
      hoverRef.current = id;
      setHoverId(id);
      dirtyRef.current = true; // a held reduced-motion frame repaints for the new state
      requestFrameRef.current();
    }
  }, [veinAt, mouthAt]);

  // A newly lit river releases the WORLD pin.
  useEffect(() => { setWorldPinned(false); }, [activeSourceId]);

  // The band the readouts leave free, as fractions of the hero's height.
  const measureSafe = useCallback(() => {
    const root = rootRef.current;
    if (!root || !(height > 0)) return { top: 0, bottom: 1 };
    const r = root.getBoundingClientRect();
    if (!(r.height > 0)) return { top: 0, bottom: 1 };
    let top = 0; let bottom = 1;
    for (const el of root.querySelectorAll('[data-hud="top-left"], [data-hud="title"]')) {
      const b = el.getBoundingClientRect();
      if (b.height > 0) top = Math.max(top, (b.bottom - r.top) / r.height);
    }
    for (const el of root.querySelectorAll('[data-hud="bottom-left"], [data-hud="bottom-right"]')) {
      const b = el.getBoundingClientRect();
      if (b.height > 0) bottom = Math.min(bottom, (b.top - r.top) / r.height);
    }
    return top < bottom ? { top, bottom } : { top: 0, bottom: 1 };
  }, [height]);

  // Camera target: the lit river's basin, or the world (nothing lit / pinned).
  // A ghost's target waits for typing to settle.
  useEffect(() => {
    const src = !activeSourceId ? null
      : activeSourceId === 'ghost' ? ghostSource : sources.find((x) => x.id === activeSourceId) ?? null;
    const retarget = () => {
      const to = !src || worldPinned ? WORLD_VIEW : basinView(src.course, src.dischargeM3s, { safe: measureSafe() });
      if (sameView(to, camRef.current.to)) return;
      camRef.current = { from: viewRef.current, to, t0: null };
      dirtyRef.current = true;
      requestFrameRef.current();
    };
    if (activeSourceId === 'ghost' && src) {
      const t = setTimeout(retarget, 300);
      return () => clearTimeout(t);
    }
    retarget();
    return undefined;
  }, [activeSourceId, ghostSource, sources, worldPinned, width, height, measureSafe]);

  const showWorld = useCallback(() => setWorldPinned(true), []);

  // A picked river: frame it again even if it is already lit and WORLD is
  // pinned. A preset surfaces in the audit form (the owner's part); any other
  // river has only its tooltip to show. The ghost is the draft itself.
  const selectRiver = useCallback((id) => {
    setWorldPinned(false);
    if (id === 'ghost') return;
    if (!id.startsWith('preset:')) hudRef.current?.openSite(id);
    onPickRiverRef.current?.(id);
  }, []);

  // A new lit vein repaints a held reduced-motion frame too.
  useEffect(() => {
    dirtyRef.current = true;
    requestFrameRef.current();
  }, [activeSourceId, activeTone, hoverId]);

  const onPointerMove = useCallback((e) => {
    if (e.pointerType !== 'mouse') return;
    hoverAt(e.clientX, e.clientY);
    if (!probeAt(e.clientX, e.clientY)) clearProbe();
    else requestFrameRef.current();
  }, [probeAt, clearProbe, hoverAt]);

  const onPointerLeave = useCallback((e) => {
    if (e.pointerType !== 'mouse') return;
    clearProbe();
    hoverRef.current = null;
    setHoverId(null);
  }, [clearProbe]);

  // Picks, and a touch/pen probe, commit on pointerup, so a scroll that starts
  // on the hero does neither. Any press first closes an open tooltip.
  const onPointerDown = useCallback((e) => {
    tapStartRef.current = { x: e.clientX, y: e.clientY };
    hudRef.current?.openSite(null);
  }, []);

  // Compact: the rings take no pointer events; a tap (or click) within
  // RING_TAP_RADIUS_PX of a ring centre opens the nearest ring's tooltip.
  // Dismissal is OceanHud's: any pointerdown closes an open compact tooltip,
  // before this pointerup can reopen one. Returns the ring's source id, or null.
  const pickRing = useCallback((clientX, clientY) => {
    const el = canvasRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const id = pickSite(sitesRef.current, clientX - r.left, clientY - r.top, r.width, r.height, RING_TAP_RADIUS_PX, viewRef.current);
    if (id !== null) hudRef.current?.openSite(id);
    return id;
  }, []);

  const onPointerUp = useCallback((e) => {
    const start = tapStartRef.current;
    tapStartRef.current = null;
    const mouse = e.pointerType === 'mouse';
    if (mouse ? e.button > 0 : !start) return;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= TAP_SLOP_PX) return;
    const ring = compactRef.current ? pickRing(e.clientX, e.clientY) : null;
    // A drawn course beats a mouth's wider halo.
    const river = ring
      ?? veinAt(e.clientX, e.clientY, mouse ? VEIN_HIT_PX : VEIN_TAP_RADIUS_PX)
      ?? mouthAt(e.clientX, e.clientY);
    if (river !== null) {
      clearTimeout(tapTimerRef.current);
      clearProbe();
      selectRiver(river);
      return;
    }
    if (mouse || !probeAt(e.clientX, e.clientY)) return;
    requestFrameRef.current();
    clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(clearProbe, PROBE_TAP_HOLD_MS);
  }, [probeAt, clearProbe, pickRing, veinAt, mouthAt, selectRiver]);

  const cycleCompression = useCallback(() => setDps((d) => nextCompression(d)), []);

  return (
    <div ref={rootRef} style={{ position: 'relative', width, height, background: '#050505', overflow: 'hidden' }}>
      <canvas
        key={generation}
        ref={canvasRef}
        role="img"
        aria-label="Ledger ocean: advection of audited discharge"
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        style={{ display: mode === 'unsupported' ? 'none' : 'block', width, height, touchAction: 'manipulation', cursor: hoverId ? 'pointer' : undefined }}
      />
      <OceanHud
        ref={hudRef}
        compact={width < COMPACT_BELOW_PX}
        mode={mode}
        reducedMotion={reducedMotion}
        daysPerSecond={dps}
        onCycleCompression={cycleCompression}
        sites={sites}
        latestHash={latestHash}
        verdicts={verdicts}
        sealId={sealHash}
        width={width}
        height={height}
        activeId={activeSourceId}
        view={view}
        onPickSite={selectRiver}
        onWorld={view === WORLD_VIEW && camRef.current.to === WORLD_VIEW ? null : showWorld}
      />
    </div>
  );
}
