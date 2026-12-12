import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import useStageCameraDist from './useStageCameraDist';
import * as THREE from 'three';

import { TUNE } from './mercuryTuning';
import ParticleFlow    from '../fluid/ParticleFlow';
import ThermalFlow     from '../thermal/ThermalFlow';
import SedimentFlow    from '../earth/SedimentFlow';
import AtmosphericFlow from '../air/AtmosphericFlow';
import MercurySphere   from './MercurySphere';
import MercuryPlanet   from './MercuryPlanet';
import MercuryPerfHud from './MercuryPerfHud';
import { TIERS, pickTier, perfHudOn } from './planet/planetQuality';
import { CAMERA_DIST, CAMERA_FOV_DEG } from './planet/planetLook';
import { gasCounts } from './planet/gasStreak';
import { precompileHidden } from './planet/precompileHidden';
import { loadSpan, loadGpuSync, loadMarksOn } from './planet/loadMarks';
import { onPlanetShown } from './planet/planetShown';
import { preloadPlanetMaps } from './planet/planetMapLoader';
import { MAPS } from './planet/mercuryMaps.generated';
import usePhaseTransition from './usePhaseTransition';
import useCalm from './useCalm';
import { createAetherClock, configureAetherClock } from './planet/aetherClock';
import { emit as emitObs } from '../../observatory/observatoryBus';
import { ELEMENTS } from './elements';

const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
// The gas cap: additive blending accumulates fast — the planet (MercuryPlanet) must stay legible.
const ACTIVE_OPACITY = 0.45;
const SEARCH = typeof window !== 'undefined' ? window.location.search : '';
const TIER = pickTier({ isMobile, search: SEARCH });
// Start the planet maps now, at module load: the fetch used to begin in a mount effect, behind the first draw's program link.
preloadPlanetMaps(isMobile ? MAPS.mobile : MAPS.desktop).catch(() => {});
const PERF_HUD = import.meta.env.DEV && perfHudOn(SEARCH);

// Keeps the four element handles fully in frame at any canvas size (spec: stage layout §2).
// Writes the camera only when the fitted distance changes; FOV is untouched.
function StageCameraFit({ isMobile }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const dist = useStageCameraDist(isMobile);
  useLayoutEffect(() => {
    camera.position.set(0, 0, dist);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, dist, invalidate]);
  return null;
}

// Builds the four gas programs at boot while their flows are hidden, so the first tap of an element never compiles mid-switch.
function PrecompileGasFlows() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const flows = [];
    scene.traverse((o) => { if (o.isPoints && o.material?.uniforms?.uOpacity) flows.push(o); });
    try { loadSpan('precompileGasFlows', () => precompileHidden(gl, scene, camera, flows))?.catch(() => {}); } catch { /* the old first-tap compile */ }
    loadGpuSync('sync-after-gasFlows', gl); // ?mercuryPerf bisect: what the four gas programs cost the GPU process
  }, [gl, scene, camera]);
  return null;
}

// The planet's first shaded frame waits on the GPU process finishing the first draws of everything ELSE that is visible at
// mount (exosphere, beads, the small meshes): phone traces (2026-12) put the whole 0.5 s / ~2.15 s wait on the first blocking
// call in this context, behind no shader that could cost it, with other contexts' pings answering in 6 ms at the same
// moment. So those objects stay hidden until the planet is on screen, then come back one per REVEAL_STEP_MS: their first
// draws (and any lazy driver build) land behind the planet instead of in front of it. Nothing is lowered; they were
// empty or near-empty in the first second anyway. ?mercuryPerf spans draw-sync[...] time each object's first draw.
const REVEAL_STEP_MS = 150;
function StagedReveal() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    const held = [];
    scene.traverseVisible((o) => { if (o.material && (o.isMesh || o.isPoints || o.isLine)) held.push(o); });
    held.forEach((o) => { o.visible = false; });
    let cancelled = false;
    const timers = [];
    const reveal = (i) => {
      if (cancelled || i >= held.length) return;
      const o = held[i];
      o.visible = true;
      if (loadMarksOn()) {
        const label = `${i} ${o.type} ${o.material.type} fs${o.material.fragmentShader?.length ?? 0}`;
        requestAnimationFrame(() => requestAnimationFrame(() => loadGpuSync(`draw-sync[${label}]`, gl)));
      }
      timers.push(setTimeout(() => reveal(i + 1), REVEAL_STEP_MS));
    };
    const off = onPlanetShown(gl, () => reveal(0));
    return () => { cancelled = true; off(); timers.forEach(clearTimeout); held.forEach((o) => { o.visible = true; }); };
  }, [gl, scene]);
  return null;
}

export default function MercuryCanvas({
  params,
  onPhaseChange = null,
  onFps = null,
  overlay = false,
}) {
  const { activePhase, targetPhase, fades, transitionState, triggerTransition } = usePhaseTransition();

  const calm = useCalm();
  // One time base for the gas and the mirror sky (mirror-sky spec §1). Configured every render, ticked per frame.
  const [aetherClock] = useState(createAetherClock);
  configureAetherClock(aetherClock, { speed: params.speed ?? 0.1, orbitalSpeed: params.orbitalSpeed ?? 1.2, calm });
  const dpr = [1, TIERS[TIER].dprMax];

  // A tap on the lit node means neutral, so the phase is reported from the machine, not from the tap.
  const handleNodeTap = useCallback((phase) => {
    triggerTransition(phase);
  }, [triggerTransition]);
  useEffect(() => {
    onPhaseChange?.(targetPhase);
  }, [targetPhase, onPhaseChange]);
  // The masthead eye: a tap that lights an element focuses it into that element's palette. The
  // tap is stamped so only the change it causes counts (a refused tap lends no hand to a later one).
  const tapAtRef = useRef(-Infinity);
  const onNodeTap = useCallback((phase) => {
    tapAtRef.current = performance.now();
    handleNodeTap(phase);
  }, [handleNodeTap]);
  useEffect(() => {
    if (performance.now() - tapAtRef.current > 500) return;
    tapAtRef.current = -Infinity;
    if (ELEMENTS[targetPhase]) emitObs('gaze', 'mercury_element', { phase: targetPhase, hand: true });
  }, [targetPhase]);

  // Element strikes for the planet (MercuryPlanet drains this every frame and launches a visitor per strike).
  // The press and onNodeTap both fire once per pointerdown.
  const strikesRef = useRef([]);
  const handleElementFired = useCallback((phase) => {
    if (strikesRef.current.length < 8) strikesRef.current.push(phase);
  }, []);

  // Gas counts (mirror-sky spec §3e): fog = the old (base) count; the tier multiplier feeds the filaments.
  // Fire: body = the old body count, embers = the old ember count × the multiplier.
  const gasBase = params.density ?? (isMobile ? 600 : 1200);
  const gasFor = (phase) => gasCounts(gasBase, TIERS[TIER].gasDensity, phase === 'thermal');

  const opacityFor = (phase) => fades[phase] * ACTIVE_OPACITY;

  return (
    <Canvas
      camera={{ position: [0, 0, isMobile ? CAMERA_DIST.mobile : CAMERA_DIST.desktop], fov: isMobile ? CAMERA_FOV_DEG.mobile : CAMERA_FOV_DEG.desktop }}
      dpr={dpr}
      // the layout box, not the transformed rect: the landing mounts this inside the boot reveal's scale(0.01 → 1),
      // which no ResizeObserver sees (mercuryCanvasMeasure.test.js)
      resize={{ offsetSize: true }}
      gl={{ antialias: !isMobile, alpha: false, powerPreference: 'high-performance' }}
      style={{ background: '#000' }}
      onCreated={(state) => { if (import.meta.env.DEV) window.__mercury = state; }}
    >
      <Suspense fallback={null}>
        <StageCameraFit isMobile={isMobile} />
        {/* NormalBlending: prevents additive accumulation to white in multi-system canvas */}
        {/* No transmission-glass boundary meshes here: drei's transmission-glass material renders the
            whole scene into its own FBO every frame even while hidden (8 extra renders per frame). */}
        <ParticleFlow
          isMobile={isMobile}
          aetherClock={aetherClock}
          speed={params.speed}
          curlAmp={params.curlAmp ?? 0.02}
          tubeRadius={params.tubeRadius ?? 0.32}
          chromatic={params.chromatic ?? 0}
          density={gasFor('fluid').n}
          fogCount={gasFor('fluid').fog}
          opacityMultiplier={opacityFor('fluid')}
          blending={THREE.NormalBlending}
          premultiplied
          onFps={activePhase === 'fluid' ? onFps : null}
          visible={fades.fluid > 0}
          condense={0}
          condenseSizeBite={TUNE.condenseSizeBite}
          planetWindow={1}
        />

        <ThermalFlow
          isMobile={isMobile}
          aetherClock={aetherClock}
          speed={params.speed}
          turbulence={params.turbulence ?? 0.4}
          flameWidth={params.flameWidth ?? 0.85}
          density={gasFor('thermal').n}
          fogCount={gasFor('thermal').fog}
          opacityMultiplier={opacityFor('thermal')}
          blending={THREE.NormalBlending}
          premultiplied
          onFps={activePhase === 'thermal' ? onFps : null}
          visible={fades.thermal > 0}
          condense={0}
          condenseSizeBite={TUNE.condenseSizeBite}
          planetWindow={1}
        />

        <SedimentFlow
          isMobile={isMobile}
          aetherClock={aetherClock}
          speed={params.speed}
          turbulence={params.turbulence ?? 0.25}
          eruptStrength={params.eruptStrength ?? 0.8}
          density={gasFor('earth').n}
          fogCount={gasFor('earth').fog}
          opacityMultiplier={opacityFor('earth')}
          blending={THREE.NormalBlending}
          premultiplied
          onFps={activePhase === 'earth' ? onFps : null}
          visible={fades.earth > 0}
          condense={0}
          condenseSizeBite={TUNE.condenseSizeBite}
          planetWindow={1}
        />

        <AtmosphericFlow
          isMobile={isMobile}
          aetherClock={aetherClock}
          orbitalSpeed={params.orbitalSpeed ?? 1.2}
          turbulence={params.turbulence ?? 0.18}
          spread={params.spread ?? 1.0}
          density={gasFor('air').n}
          fogCount={gasFor('air').fog}
          opacityMultiplier={opacityFor('air')}
          blending={THREE.NormalBlending}
          premultiplied
          onFps={activePhase === 'air' ? onFps : null}
          visible={fades.air > 0}
          condense={0}
          condenseSizeBite={TUNE.condenseSizeBite}
          planetWindow={1}
        />

        <StagedReveal />
        <PrecompileGasFlows />

        <MercuryPlanet
          isMobile={isMobile}
          tier={TIER}
          calm={calm}
          strikes={strikesRef}
          emitters={{
            fluid: opacityFor('fluid'),
            thermal: opacityFor('thermal'),
            earth: opacityFor('earth'),
            air: opacityFor('air'),
          }}
          overlay={overlay}
          activePhase={activePhase}
          aetherClock={aetherClock}
          fades={fades}
          onFps={activePhase ? null : onFps}
        />
        <MercurySphere
          activePhase={activePhase}
          activeFade={activePhase ? fades[activePhase] : 0}
          transitionState={transitionState}
          onNodeTap={onNodeTap}
          onElementFired={handleElementFired}
          isMobile={isMobile}
        />
        {PERF_HUD && <MercuryPerfHud tier={TIER} calm={calm} />}

        {/* No bloom in Mercury mode — four simultaneous particle systems would blow out.
            The planet (MercuryPlanet) shader reads fine unpostprocessed. */}
      </Suspense>
    </Canvas>
  );
}
