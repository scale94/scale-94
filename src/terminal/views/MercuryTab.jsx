import { useState, useCallback, useMemo, useEffect, useRef, useReducer } from 'react';
import MercuryCanvas    from '../mercury/MercuryCanvas';
import MercuryControls  from '../mercury/MercuryControls';
import InstrumentsPanel       from '../mercury/InstrumentsPanel';
import SlowNoonDial           from '../mercury/SlowNoonDial';
import CastleGrid             from '../mercury/CastleGrid';
import CosmosRegistry         from '../mercury/CosmosRegistry';
import ObservationMatrix      from '../mercury/ObservationMatrix';
import QuintessenceAltar       from '../mercury/QuintessenceAltar';
import CompiledMercuryKernel     from '../mercury/CompiledMercuryKernel';
import ReliquaryView          from '../quintessence/ReliquaryView';
import { loadSealedArtifact } from '../quintessence/sealedArtifact';
import { useSealRefresh }    from '../quintessence/useSealRefresh';
import { useMercuryState }    from '../mercury/useMercuryState';
import { computeInstruments } from '../mercury/instruments';
import { phoneStageHeightCss } from '../mercury/planet/phoneLayout';

const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

// Desktop stage: full width, 16:9, capped so the whole canvas sits below the nav on load.
// Calibrated live (stage-layout plan Task 4): canvas top at scrollY 0 + a little breathing room.
const NAV_OFFSET_PX = 208;

// A portrait phone's stage: its width (which does not depend on its height) and the window's orientation, for the
// corner-trigger layout's taller stage (planet/phoneLayout.js). Desktop never reads it.
function usePhoneStage(ref) {
  const [st, setSt] = useState({ w: 0, portrait: false });
  useEffect(() => {
    const el = ref.current;
    if (!isMobile || !el) return undefined;
    const read = () => setSt((p) => {
      const w = el.clientWidth, portrait = window.innerHeight > window.innerWidth;
      return p.w === w && p.portrait === portrait ? p : { w, portrait };
    });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    window.addEventListener('resize', read);
    return () => { ro.disconnect(); window.removeEventListener('resize', read); };
  }, [ref]);
  return st;
}

// The nearest ancestor that scrolls, else the page.
function scrollParentOf(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return window;
}

// The Kernel of Quintessence opens under the altar the instant Phase 2 starts: height (grid 0fr → 1fr) and
// opacity together. A kernel already held on load is simply there. The clip lifts once open, so the
// frame's pulse glow is never cut.
function Unfold({ animate, innerRef, className, children }) {
  const [still] = useState(() => {
    try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch (_) { return false; }
  });
  const [open, setOpen] = useState(() => !animate || still);
  const [settled, setSettled] = useState(() => !animate || still);
  useEffect(() => {
    if (open) return undefined;
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setOpen(true)); });
    return () => cancelAnimationFrame(id);
  }, [open]);
  // A backgrounded tab may never fire transitionend: lift the clip anyway once the unfold is surely over.
  useEffect(() => {
    if (settled || !open) return undefined;
    const t = setTimeout(() => setSettled(true), 700);
    return () => clearTimeout(t);
  }, [open, settled]);
  return (
    <div ref={innerRef} className={className}
      onTransitionEnd={(e) => { if (e.target === e.currentTarget && e.propertyName === 'grid-template-rows') setSettled(true); }}
      style={{
        display: 'grid',
        // minmax(0, 1fr): the one column is the page's width, never the content's. An implicit auto column let
        // the Rust source's long lines widen the whole block past a phone's screen (the dossier buttons went
        // off the right edge) once the clip lifted.
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateRows: open ? '1fr' : '0fr',
        opacity: open ? 1 : 0,
        transition: settled ? 'none' : 'grid-template-rows 480ms cubic-bezier(0.16,1,0.3,1), opacity 360ms ease-out',
      }}>
      <div style={{ minHeight: 0, minWidth: 0, overflow: settled ? 'visible' : 'hidden' }}>{children}</div>
    </div>
  );
}

const DEFAULT_PARAMS = {
  speed:        0.1,
  turbulence:   0.25,
  density:      isMobile ? 600 : 1200,
  // Fluid-specific
  curlAmp:      0.02,
  tubeRadius:   0.32,
  chromatic:    0.0,
  // Thermal-specific
  flameWidth:   0.85,
  // Earth-specific
  eruptStrength: 0.8,
  // Air-specific
  orbitalSpeed: 1.2,
  spread:       1.0,
};

export default function MercuryTab({ onNavigateTab }) {
  // The reliquary lives here now (spec §5, revised): the altar forges the seal
  // and it appears in place, below. bumpSeal forces a re-read of the seal the
  // moment it lands; "view the seal" scrolls to it by its id (#kernel-of-quintessence).
  const [, bumpSeal] = useReducer(x => x + 1, 0);
  useSealRefresh(bumpSeal);
  // Phase 2 of the seal (the unlock): the altar hands its live print-out here, and the reliquary streams it.
  const [reveal, setReveal] = useState(null); // { hash, aeadBytes, signature } while unsealing
  const reliquaryRef = useRef(null);
  const startReveal = useCallback((r) => {
    setReveal(r);
    // The print-out plays below the altar; if that is under the fold, bring its top into view, unhurried,
    // leaving the altar's lower edge in sight. The Eye rides in the nav, so it stays in view either way.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = reliquaryRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      const vh = window.innerHeight;
      if (top < vh * 0.62) return;
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      scrollParentOf(el).scrollBy({ top: top - vh * 0.38, behavior: still ? 'auto' : 'smooth' });
    }));
  }, []);
  const endReveal = useCallback(() => setReveal(null), []);
  const purged = useCallback(() => { setReveal(null); bumpSeal(); }, []);
  const stageRef = useRef(null);
  const phoneStage = usePhoneStage(stageRef);
  const cornerStage = isMobile && phoneStage.portrait && phoneStage.w > 0;
  const sealedArtifact = loadSealedArtifact();
  // "view the seal": glide to the Kernel of Quintessence and pulse its frame once, so the eye lands on it.
  const revealSeal = useCallback(() => {
    bumpSeal();
    requestAnimationFrame(() => {
      const el = document.getElementById('kernel-of-quintessence');
      if (!el) return;
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
      el.classList.remove('kq-pulse');
      void el.offsetWidth; // restart the pulse on a second press
      el.classList.add('kq-pulse');
    });
  }, []);
  const [params, setParams]           = useState(DEFAULT_PARAMS);
  const [activePhase, setActivePhase] = useState(null);
  const [fps, setFps]                 = useState(0);
  const [slowNoonOverlay, setSlowNoonOverlay] = useState(false);
  const [liveDensity, setLiveDensity] = useState(DEFAULT_PARAMS.density);
  const densityTimer = useMemo(() => ({ current: null }), []);

  // Debounce density changes to avoid buffer churn
  const handleParamsChange = useCallback((next) => {
    setParams(next);
    if (next.density !== params.density) {
      clearTimeout(densityTimer.current);
      densityTimer.current = setTimeout(() => setLiveDensity(next.density), 200);
    }
  }, [params.density, densityTimer]);

  // FPS-adaptive quality: auto-reduce density on mobile if sustained below 30fps
  const fpsAdaptive = useRef({ history: [], adjusted: false });
  useEffect(() => {
    if (!isMobile || fps === 0) return;
    const ad = fpsAdaptive.current;
    ad.history.push(fps);
    if (ad.history.length > 60) ad.history.shift();
    if (!ad.adjusted && ad.history.length >= 60) {
      const avg = ad.history.reduce((a, b) => a + b, 0) / ad.history.length;
      if (avg < 30) {
        ad.adjusted = true;
        setParams(p => {
          const reduced = Math.max(500, Math.round(p.density * 0.75 / 100) * 100); // a floor under the phone default (600), so it reduces
          setLiveDensity(reduced);
          return { ...p, density: reduced };
        });
      }
    }
  }, [fps]);

  const mergedParams = { ...params, density: liveDensity };

  const mercuryState = useMercuryState();
  const canvasState  = useMemo(
    () => ({ activePhase, fps, ...params, density: liveDensity }),
    [activePhase, fps, params, liveDensity],
  );
  const instruments  = useMemo(
    () => mercuryState ? computeInstruments(mercuryState, canvasState) : null,
    [mercuryState, canvasState],
  );

  return (
    <div className="max-w-[1800px] mx-auto" style={{ position: 'relative' }}>
      <style>{`
        @keyframes hg-titleReveal {
          0%   { opacity: 0; filter: brightness(3) blur(6px); letter-spacing: 0.4em; }
          40%  { opacity: 1; filter: brightness(2) blur(1px); letter-spacing: 0.15em; }
          100% { opacity: 1; filter: brightness(1) blur(0); letter-spacing: 0.05em; }
        }
        @keyframes hg-energyLine {
          from { width: 0; } to { width: 100%; }
        }
      `}</style>

      {/* Stage — the simulation gets the full width (16:9, capped at the viewport); the title rides inside it */}
      <div
        ref={stageRef}
        className="w-full rounded-sm overflow-hidden"
        style={{
          // portrait phone: taller, for the corner triggers (phoneLayout); landscape phone: as before; desktop: 16:9
          ...(cornerStage
            ? { height: phoneStageHeightCss(phoneStage.w) }
            : isMobile
              ? { height: 'calc(100svh - 420px - env(safe-area-inset-bottom, 0px))' }
              : { aspectRatio: '16 / 9', maxHeight: `calc(100svh - ${NAV_OFFSET_PX}px)` }),
          minHeight: '300px',
          background: '#000',
          position: 'relative',
          touchAction: 'none',
        }}
      >
        <MercuryCanvas
          params={mergedParams}
          onPhaseChange={setActivePhase}
          onFps={setFps}
          overlay={slowNoonOverlay}
        />

        {/* Energy line — the stage's top edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none"
          style={{
            position: 'absolute', left: 0, top: 0, height: '1px',
            background: 'linear-gradient(90deg, rgba(192,192,192,0.6), rgba(192,192,192,0.1), transparent)',
            animation: 'hg-energyLine 1.2s 0.3s cubic-bezier(0.16,1,0.3,1) both',
          }}
        />

        {/* HUD — title + phase, top-left, in the credit's register; never takes the pointer */}
        {/* a phone: one title line + one phase line across the top (≤ phoneLayout TITLE_BAND_PX), so the corner triggers
            sit below it; the old half-width column wrapped into ~7 lines under the top-left trigger */}
        <div className="absolute top-3 left-4 pointer-events-none select-none flex items-start gap-2" style={{ maxWidth: isMobile ? 'calc(100% - 32px)' : 'calc(50% - 80px)' }}>
          <span
            aria-hidden="true"
            style={{
              fontSize: 16,
              lineHeight: 1,
              color: 'rgba(192,192,192,0.4)',
              animation: 'hg-titleReveal 1s cubic-bezier(0.16,1,0.3,1) both',
              marginTop: 2,
            }}
          >◉</span>
          <div className="min-w-0">
            <h2
              className={`text-sm sm:text-base font-bold tracking-tight uppercase font-mono${isMobile ? ' whitespace-nowrap' : ''}`}
              style={{
                background: 'linear-gradient(90deg, #c0c0c0, #e8e8e8, #a0a0a0)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                animation: 'hg-titleReveal 0.8s cubic-bezier(0.16,1,0.3,1) both',
              }}
            >
              Mercury Terminal
            </h2>
            <div
              className={`text-[9px] font-mono text-zinc-500/50 uppercase tracking-[0.2em] mt-0.5${isMobile ? ' whitespace-nowrap overflow-hidden text-ellipsis' : ''}`}
              style={{ animation: 'hg-titleReveal 0.6s 0.1s cubic-bezier(0.16,1,0.3,1) both' }}
            >
              {activePhase ?? 'neutral'} :: phase active // perihelion precession // metallurgy of the present
            </div>
          </div>
        </div>

        <span
          className="absolute bottom-2 right-3 pointer-events-none select-none font-mono uppercase"
          style={{ fontSize: 9, letterSpacing: '0.18em', color: 'rgba(255,255,255,0.28)' }}
        >
          MESSENGER MDIS · USGS ASTROGEOLOGY
        </span>
      </div>

      {/* Under the stage — the altar, the controls, the Slow Noon dial, then the vision statement as a caption.
       * DOM order is the one-column (phone/tablet) order: the altar sits above the physics sliders.
       * lg: dial | altar, with the controls under the dial. xl: controls | dial | altar. Placement is CSS only,
       * so a resize never remounts the altar mid-ceremony. */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[280px_320px_minmax(0,1fr)] gap-4">
        {/* §B.5 — The Quintessence Altar (spec §4): the compile trigger */}
        <div className="min-w-0 lg:col-start-2 lg:row-start-1 xl:col-start-3">
          <QuintessenceAltar className="h-full" onDeposited={revealSeal} onPurged={purged}
            onReveal={startReveal} unsealing={!!reveal} onNavigate={onNavigateTab} />
        </div>
        <div className="min-w-0 lg:col-start-1 lg:row-start-2 xl:row-start-1">
          <MercuryControls
            activePhase={activePhase}
            params={mergedParams}
            onChange={handleParamsChange}
            fps={fps}
            particleCount={liveDensity}
          />
        </div>
        {/* Capped at its track: below lg the grid is one column and the dial's SVG (w-full) would fill the screen */}
        <div className="w-full max-w-[320px] mx-auto lg:mx-0 lg:col-start-1 lg:row-start-1 xl:col-start-2">
          <SlowNoonDial onOverlay={setSlowNoonOverlay} />
        </div>
        <div
          className="font-mono text-[8px] tracking-[0.12em] leading-relaxed lg:col-start-2 lg:row-start-2 xl:col-start-1 xl:col-span-3"
          style={{
            color: 'rgba(192,192,192,0.2)',
            animation: 'hg-titleReveal 0.8s 0.25s cubic-bezier(0.16,1,0.3,1) both',
          }}
        >
          <span style={{ color: 'rgba(192,192,192,0.4)' }}>{`// MERCURY`}</span>
          {' '}— building fairy tale castles on mercury · surveying from perihelion · holding up the mirror
          <br />
          <span style={{ color: 'rgba(192,192,192,0.4)' }}>{`// EYE PROTOCOL`}</span>
          {' '}— the observer is the instrument · four elements · one surface · humanity reflected
          <br />
          <span style={{ color: 'rgba(192,192,192,0.4)' }}>{`// OBSERVATION LOOP`}</span>
          {' '}— outer cosmos × inner mirror · castles cast in real time · the log writes itself
        </div>
      </div>

      {/* The Kernel of Quintessence — one block: the compiled source and the reliquary that holds it. It prints
       * here, right under the altar that forges it (spec §5, revised: the reliquary lives on Mercury). The
       * uncompiled schematic stays on the kernel tab's /dev/tty0. "view the seal" lands the block (#kernel-of-quintessence)
       * at the top of main, which already starts below the nav. */}
      {sealedArtifact && (
        <Unfold innerRef={reliquaryRef} animate={!!reveal} className="mt-4">
          <ReliquaryView reveal={reveal} onRevealDone={endReveal} />
        </Unfold>
      )}

      {/* §A — Six observation instruments */}
      <InstrumentsPanel
        mercury={mercuryState}
        canvas={canvasState}
      />

      {/* §B — Four fairy-tale castles */}
      <CastleGrid
        activePhase={activePhase}
        mercury={mercuryState}
        canvas={canvasState}
      />

      {/* The off-altar kernel — the bypass artifact of the ceremony above.
       * Renders nothing until the 7-tap root flips the flag. */}
      <CompiledMercuryKernel />

      {/* §D — Cosmos Registry (the fifth element's taxonomy of the whole site) */}
      <CosmosRegistry />

      {/* §C — Live observation log */}
      <ObservationMatrix
        mercury={mercuryState}
        instruments={instruments}
        activePhase={activePhase}
        onNavigate={onNavigateTab}
      />

      {/* Footer — mock-discipline citations */}
      <div className="mt-8 pt-4 border-t border-zinc-600/[0.03] text-[7px] font-mono text-zinc-700 leading-relaxed max-w-4xl">
        <p>
          MERCURY TERMINAL v2.0 — sub-solar temperature derived from
          T = ((1−α)·S₀·(1/r²)/εσ)<sup>¼</sup> with Bond albedo α=0.142, emissivity ε=0.95.
          Orbital elements: J2000 epoch, Meeus <i>Astronomical Algorithms</i> 2nd ed. ch.32.
          Mercury rotation: 3:2 spin-orbit resonance (Pettengill &amp; Dyce 1965).
          Solar constant S₀=1361 W/m² (Kopp &amp; Lean 2011).
        </p>
        <p className="mt-2 text-zinc-700/70">
          {`// observation log compiled by the architect from perihelion · cathedral · forge · citadel · spire`}
          <br />
          {`// all instruments cross-referenced against the fifth element's own apocrypha · which refuses citation`}
        </p>
      </div>
    </div>
  );
}
