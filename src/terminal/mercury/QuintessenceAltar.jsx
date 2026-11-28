// src/terminal/mercury/QuintessenceAltar.jsx — the altar (spec §4).
// Four elements · one click · the quintessence compiles. The nebula ignites
// only when the deliberate spine exists; otherwise absences are named.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { getSpine, setElement, missingVertebrae, subscribeSpine } from '../quintessence/spineStore';
import { snapshotPeriphery } from '../quintessence/periphery';
import { witnessEngine, trendToPressure } from '../quintessence/engineWitness';
import { compileKernel, countFilledHouses } from '../quintessence/compileKernel';
import { getClouds, subscribeClouds } from '../sol/cloudStore';
import { cloudStatus } from '../sol/cloudClock';
import { holdVolatile } from '../quintessence/volatileHold';
import { STORAGE_KEY } from '../quintessence/sealedArtifact';
import { drynessFor } from '../data/lunarAccords';
import { getTotals, subscribe as subscribeBus, emit as emitObs } from '../../observatory/observatoryBus';
import { notifyAltarStage } from '../quintessence/observerStore';
import { openAccordForAltar } from '../lib/openAccordForAltar';
import { signDossier } from '../lib/signDossier';
import { fromB64 } from '../lib/bytes.js';
import AccordReveal from './AccordReveal';
import ElementSeal from './ElementSeal';
import SpineMirror from './SpineMirror';
import { useHoldToSeal } from './useHoldToSeal';

// Keystone (guidance spec §0): each element IS a house. Seal hue = house tab hue.
const ELEMENTS = [
  { id: 'FIRE',  sigil: '△', house: 'art',          tint: [255, 176, 32],  note: 'boson · force · the mask drops'   },
  { id: 'AIR',   sigil: '🜁', house: 'transmission', tint: [168, 85, 247],  note: 'boson · carrier · the mask drops' },
  { id: 'EARTH', sigil: '🜃', house: 'ecocide',      tint: [122, 184, 0],   note: 'fermion · structure · armor held' },
  { id: 'WATER', sigil: '▽', house: 'ledger',       tint: [20, 184, 166],  note: 'fermion · matter · armor held'    },
];

// A finger is never still: drift inside this radius (CSS px) keeps the hold; a
// swipe beyond it is a change of mind.
const TOUCH_DRIFT_PX = 40;

const STAGES = ['SPINE READ', 'PERIPHERY WITNESSED', 'ENGINE FIRED', 'HASH PRECIPITATED', 'VERDICT', 'SEALED'];

// /SOL (sol spec §11): what left the star, still on its way. Re-read from the
// wall clock once a minute and whenever the cloud store changes. Never the
// orientation: the Altar knows no more than the visitor.
const SOL_TICK_MS = 60e3;

function arrivesIn(ms) {
  const min = Math.floor(ms / 60e3);
  if (min < 1) return 'arrives in < 1 min';
  const h = Math.floor(min / 60);
  return `arrives in ${h} h ${String(min % 60).padStart(2, '0')} min`;
}

function readSolFlight() {
  try {
    const now = Date.now();
    return getClouds()
      .map(c => ({ id: c.id, s: cloudStatus(c, now) }))
      .filter(({ s }) => s.phase === 'flight')
      .sort((a, b) => a.s.etaMs - b.s.etaMs);
  } catch (_) { return []; }
}

function SolWitness() {
  const [flight, setFlight] = useState(readSolFlight);
  useEffect(() => {
    const read = () => setFlight(readSolFlight());
    const off = subscribeClouds(read);
    const id = setInterval(read, SOL_TICK_MS);
    return () => { off(); clearInterval(id); };
  }, []);
  if (!flight.length) return null;
  return (
    <div className="mt-4 font-mono text-[9px] tracking-[0.2em] lowercase text-yellow-100/60 space-y-0.5">
      {flight.map(({ id, s }) => (
        <div key={id} data-testid="altar-sol-line">
          ☉ sol · {s.mercuryPassed ? "crossed Mercury's orbit" : 'ejecta in flight'} · {arrivesIn(s.etaMs)}
        </div>
      ))}
    </div>
  );
}

export default function QuintessenceAltar({ onDeposited, onNavigate }) {
  const [, force] = useReducer(x => x + 1, 0);
  const [stage, setStage] = useState(-1);          // -1 idle, 0..5 compiling, 6 done
  const [result, setResult] = useState(null);
  // A named reason the accord did not open, tied to the envelope it was about:
  // a fresh crystallize (a new envelope) retires it.
  const [sealFail, setSealFail] = useState(null);   // { line, ct }
  // The reveal (spec §8) paints over the ciphertext that was opened at this ignite.
  const [revealBytes, setRevealBytes] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const markRevealed = useCallback(() => setRevealed(true), []);
  const alive = useRef(true);
  const igniting = useRef(false);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => subscribeSpine(force), []);

  // The seals remember (spec §5): wet = house visited, read live off the witness.
  const readVisited = () => {
    try { return { ...getTotals().gaze.tabsVisited }; } catch (_) { return {}; } // dead bus → all dry
  };
  const [visited, setVisited] = useState(readVisited);
  useEffect(() => subscribeBus(evt => {
    if (evt.category === 'gaze' && evt.kind === 'tab_navigated') setVisited(readVisited());
  }), []);

  const sealNote = sealFail && sealFail.ct === getSpine().scent?.envelope?.ct ? sealFail.line : null;
  const missing = missingVertebrae();
  const armed = missing.length === 0 && stage === -1;

  const hold = useHoldToSeal(elId => ignite(elId));
  // The hold outlasts a touch long-press (1200ms vs ~500ms), so on touch the OS
  // fires `contextmenu` mid-hold. That must not cancel the ritual — swallow it.
  // A finger's hold also ignores pointercancel / pointerleave, which a browser
  // can raise while the finger is still down: it ends on pointerup, on the touch
  // events (the real lift or a system takeover), or on a swipe away.
  const lastPointerType = useRef('mouse');
  const pressOrigin = useRef({ x: 0, y: 0 });
  const abortUnlessFinger = () => { if (lastPointerType.current !== 'touch') hold.cancel(); };
  const [confirming, setConfirming] = useState(null); // element id — keyboard path
  // Spec §5.2: the reliquary holds one kernel, so a recompile asks first. The
  // altar asks inline: window.confirm blocks the hold mid-gesture, and the
  // built-in browser pane answers it `false` at once with no dialog, which
  // silently refused every recompile (author's live mouse test, P3).
  const [overwriteFor, setOverwriteFor] = useState(null); // element id
  const kernelHeld = () => {
    try { return !!localStorage.getItem(STORAGE_KEY); } catch (_) { return false; } // no storage → nothing to overwrite
  };

  // Grid remount (stage back to -1): clear the hold latch. A completed hold
  // unmounts the grid before pointerup, so its click-swallow flag would
  // otherwise survive and eat the first click on the fresh grid.
  // (hold.reset is useCallback-stable; the hold wrapper object is not.)
  const holdReset = hold.reset;
  useEffect(() => { if (stage === -1) holdReset(); }, [stage, holdReset]);

  async function ignite(elementId, { overwrite = false } = {}) {
    if (!armed || igniting.current) return;
    // Spec §5.2: the reliquary holds one kernel at a time — recompile confirms, inline.
    if (!overwrite && kernelHeld()) { setOverwriteFor(elementId); return; }
    setOverwriteFor(null);
    igniting.current = true;
    let sealed = false;
    let opened = null;
    try {
      setElement(elementId);
      emitObs('edge', 'kernel_ignited', { element: elementId });
      setSealFail(null);
      // The compile is the unsealing (scent-aether P3 ruling 1): open the
      // accord before any stage, so a seal that cannot open costs nothing and
      // no stage line ever claims what didn't happen. Never throws.
      const tried = getSpine().scent?.envelope?.ct;
      opened = await openAccordForAltar(getSpine());
      if (!alive.current) return;
      if (opened.state !== 'ok') { setSealFail({ line: opened.line, ct: tried }); return; }
      const spine = getSpine();
      setRevealBytes(fromB64(spine.scent.envelope.aead_ct));
      setRevealed(false);
      const periphery = snapshotPeriphery();
      for (let s = 0; s < 3; s++) {
        setStage(s);
        try { notifyAltarStage(s); } catch (_) { /* the eye is ancillary */ }
        await new Promise(r => setTimeout(r, 650));
        if (!alive.current) return;
      }
      // The kernel's own count (sol included: a witnessed sun deepens the run),
      // plus the four spine vertebrae themselves.
      const filledHouses = countFilledHouses(periphery) + 4;
      const engine = await witnessEngine({
        rPressure: trendToPressure(spine.trend.velocity),
        maxLayers: Math.max(4, filledHouses),
        burnSensitivity: Math.max(0.1, Math.min(2.0, drynessFor(spine.phase) / 50)),
      });
      if (!alive.current) return;
      for (let s = 3; s < 6; s++) {
        setStage(s);
        try { notifyAltarStage(s); } catch (_) { /* the eye is ancillary */ }
        await new Promise(r => setTimeout(r, 650));
        if (!alive.current) return;
      }
      const artifact = await compileKernel(spine, periphery, engine, {
        accord: { baseAccord: opened.baseAccord, salt: opened.salt, envelopeMeta: opened.envelopeMeta },
      });
      if (!alive.current) return;
      // The artifact names its own collision, fixed at ignite: a later
      // crystallize changes the spine, never what this kernel was built from.
      if (spine.scent?.cardName) {
        artifact.collision = { cardName: spine.scent.cardName, pair: spine.scent.pair ?? null };
      }
      // Signing at ignite (P4 rulings 2–4): the exact canonical payload and its
      // ML-DSA-65 signature are stored with the artifact, so export never needs
      // the secret key. A signature that cannot be made never blocks the seal.
      if (artifact.formula) {
        let signed;
        try { signed = await signDossier(artifact, spine.scent?.cardName ?? null); }
        catch (_) { signed = { dossierPayload: null, signature: { state: 'unsigned', reason: 'error' } }; }
        if (!alive.current) return;
        if (signed.dossierPayload) artifact.dossierPayload = signed.dossierPayload;
        artifact.signature = signed.signature;
      }
      let volatile = false;
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(artifact)); }
      catch (_) {
        volatile = true;
        // spec §7: storage refused the seal — hold the vial in memory so the
        // reliquary can still read it. Evaporates on reload, as VOLATILE must.
        holdVolatile({ ...artifact, meta: { ...artifact.meta, volatile: true } });
      }
      setResult(volatile ? { ...artifact, meta: { ...artifact.meta, volatile: true } } : artifact);
      setStage(6);
      sealed = true;
      emitObs('edge', 'kernel_sealed', { hash: artifact.hash });
    } catch (err) {
      // The one link that can throw is compileKernel (crypto.subtle on a
      // non-secure origin). The altar must never brick: cool down, name nothing.
      if (import.meta.env?.DEV) console.debug('[quintessence] compile failed at the altar:', err);
      if (alive.current) { setResult(null); setStage(-1); }
    } finally {
      // Opened vial (decision 17): the formula is the record, the salt is not kept.
      if (opened?.salt) opened.salt.fill(0);
      igniting.current = false;
      // Every exit without a seal (catch, unmount midway) closes the ignition.
      if (!sealed) emitObs('edge', 'kernel_ignite_ended', { sealed: false });
    }
  }

  return (
    <div className="mt-8 border border-zinc-800/60 p-5" data-testid="quintessence-altar">
      <div className="text-[10px] font-mono tracking-[0.3em] uppercase text-zinc-500 mb-1">
        ⌘ quintessence altar
      </div>
      <div className="text-[9px] font-mono text-zinc-600 mb-4 lowercase">
        four elements are bound to the earth · the fifth is compiled from your spine
      </div>

      {/* The mirror stays lit when armed: filling up and THEN arming is the payoff. */}
      {stage === -1 && <SpineMirror spine={getSpine()} armed={armed} onNavigate={onNavigate} />}

      {stage === -1 && sealNote && (
        <div role="status" className="mt-3 text-[10px] font-mono tracking-[0.2em] text-rose-300/80 uppercase">
          [{sealNote}]
        </div>
      )}

      {armed && !sealNote && (
        <div role="status" className="mt-3 text-[10px] font-mono tracking-[0.2em] text-amber-300/90 uppercase">
          [ALTAR ARMED · HOLD AN ELEMENT TO SEAL THE KERNEL]
        </div>
      )}

      {stage === -1 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
          {ELEMENTS.map(el => {
            const wet = (visited[el.house] || 0) > 0;
            return (
              <button key={el.id} type="button"
                data-wet={wet ? 'true' : 'false'}
                onPointerDown={(e) => {
                  lastPointerType.current = e.pointerType;
                  pressOrigin.current = { x: e.clientX, y: e.clientY };
                  if (armed && e.button === 0) hold.start(el.id);
                }}
                onPointerMove={(e) => {
                  if (hold.holding !== el.id || lastPointerType.current !== 'touch') return;
                  const { x, y } = pressOrigin.current;
                  if (Math.hypot(e.clientX - x, e.clientY - y) > TOUCH_DRIFT_PX) hold.cancel();
                }}
                onPointerUp={() => hold.cancel()}
                onPointerLeave={abortUnlessFinger}
                onPointerCancel={abortUnlessFinger}
                onTouchEnd={() => hold.cancel()}
                onTouchCancel={() => hold.cancel()}
                onContextMenu={(e) => {
                  if (lastPointerType.current === 'mouse') hold.cancel();
                  else e.preventDefault();
                }}
                onClick={() => { if (hold.consumedClick()) return; onNavigate?.(el.house); }}
                onKeyDown={(e) => {
                  if (armed && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setConfirming(el.id);
                  }
                }}
                // Armed, the seal owns the finger: `pan-y` let the browser claim
                // vertical drift as a scroll. Unarmed, the page still scrolls.
                style={{ touchAction: armed ? 'none' : 'manipulation', WebkitTouchCallout: 'none',
                  WebkitUserSelect: 'none', userSelect: 'none', WebkitTapHighlightColor: 'transparent' }}
                className={`border p-4 text-center font-mono transition-colors cursor-pointer relative ${armed
                  ? 'border-amber-500/40 text-amber-200 hover:border-amber-300 hover:bg-amber-950/20'
                  : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:bg-zinc-900/30'}`}>
                <ElementSeal wet={wet} tint={el.tint} armed={armed}
                  holdProgress={hold.holding === el.id ? hold.progress : 0} size={72} />
                {hold.holding === el.id && (
                  <div className="absolute inset-x-0 bottom-0 h-[3px] bg-amber-400/80"
                    style={{ width: `${Math.round(hold.progress * 100)}%` }} />
                )}
                <div className="text-[11px] tracking-[0.3em] mt-2">{el.id}</div>
                {/* Hue = provenance (hue spec §3): the note wears the house hue
                    whether or not the altar is armed. Gold belongs to the
                    compile, not to an element that is merely available. */}
                <div className="text-[8px] mt-1 lowercase"
                  style={{ color: `rgba(${el.tint[0]},${el.tint[1]},${el.tint[2]},0.6)` }}>{el.note}</div>
              </button>
            );
          })}
        </div>
      )}

      {stage === -1 && confirming && (() => {
        const el = ELEMENTS.find(x => x.id === confirming);
        return (
          <div role="dialog" aria-label={`seal at ${el.id}?`}
            className="mt-3 border border-amber-500/40 p-3 font-mono text-[10px] tracking-[0.2em] uppercase flex items-center gap-4">
            <span className="text-amber-200">{el.sigil} {el.id} —</span>
            <button type="button" autoFocus
              onClick={() => { setConfirming(null); ignite(el.id, { overwrite: true }); }}
              className="border border-amber-400/60 px-3 py-1 text-amber-200 hover:bg-amber-950/30">
              {kernelHeld() ? 'seal over the old kernel' : 'seal the kernel here'}
            </button>
            <button type="button"
              onClick={() => { setConfirming(null); onNavigate?.(el.house); }}
              className="text-zinc-400 hover:text-zinc-200 lowercase">
              walk the house →
            </button>
            <button type="button" onClick={() => setConfirming(null)}
              className="ml-auto text-zinc-600 hover:text-zinc-400 lowercase">esc</button>
          </div>
        );
      })()}

      {stage === -1 && overwriteFor && (() => {
        const el = ELEMENTS.find(x => x.id === overwriteFor);
        return (
          <div role="dialog" data-testid="altar-overwrite" aria-label="the reliquary holds one kernel"
            className="mt-3 border border-amber-500/40 p-3 font-mono text-[10px] tracking-[0.2em] uppercase flex flex-wrap items-center gap-4">
            <span className="text-amber-200">{el.sigil} {el.id} — the reliquary holds one kernel</span>
            <button type="button" autoFocus
              onClick={() => ignite(el.id, { overwrite: true })}
              className="border border-amber-400/60 px-3 py-1 text-amber-200 hover:bg-amber-950/30">
              seal over it
            </button>
            <button type="button" onClick={() => setOverwriteFor(null)}
              className="ml-auto text-zinc-400 hover:text-zinc-200 lowercase">
              keep the old seal
            </button>
          </div>
        );
      })()}

      {stage >= 0 && stage < 6 && (
        <div aria-live="polite" className="font-mono text-[10px] tracking-[0.25em] text-amber-300/90 uppercase py-6">
          {STAGES.slice(0, stage + 1).map(s => <div key={s} className="mb-1">✓ {s}</div>)}
        </div>
      )}

      {/* The reveal stays at its end state: the formula is what the build sealed. */}
      {stage === 6 && result?.formula && revealBytes && (
        <AccordReveal formula={result.formula} aeadBytes={revealBytes} signature={result.signature ?? null} onDone={markRevealed} />
      )}

      {stage === 6 && result && (!result.formula || !revealBytes || revealed) && (
        <div className="py-4">
          <div className="font-mono text-[11px] text-amber-200 tracking-[0.2em] uppercase mb-1">
            ◈ BUILD 0x{result.hash.slice(0, 8).toUpperCase()} · VERDICT {result.meta.verdict}
          </div>
          {result.meta.volatile && (
            <div className="font-mono text-[9px] text-red-400/70 tracking-[0.2em] uppercase mb-1">
              VOLATILE BUILD — will not survive reload
            </div>
          )}
          <button type="button" onClick={() => onDeposited?.()}
            className="mt-2 border border-amber-400/60 text-amber-200 font-mono text-[10px] tracking-[0.3em] uppercase px-4 py-2 hover:bg-amber-950/30">
            view the seal ↓
          </button>
          <button type="button" onClick={() => { setResult(null); setRevealBytes(null); setRevealed(false); setStage(-1); }}
            className="mt-2 ml-3 text-zinc-500 font-mono text-[9px] tracking-[0.25em] lowercase hover:text-zinc-300">
            the altar cools →
          </button>
        </div>
      )}

      <SolWitness />
    </div>
  );
}
