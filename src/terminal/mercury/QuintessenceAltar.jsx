// src/terminal/mercury/QuintessenceAltar.jsx — the altar (spec §4).
// Four elements · one click · the quintessence compiles. The nebula ignites
// only when the deliberate spine exists; otherwise absences are named.
import { useEffect, useReducer, useRef, useState } from 'react';
import { getSpine, setElement, missingVertebrae, subscribeSpine } from '../quintessence/spineStore';
import { snapshotPeriphery } from '../quintessence/periphery';
import { witnessEngine, trendToPressure } from '../quintessence/engineWitness';
import { compileKernel, countFilledHouses } from '../quintessence/compileKernel';
import { getClouds, subscribeClouds } from '../sol/cloudStore';
import { cloudStatus } from '../sol/cloudClock';
import { holdVolatile } from '../quintessence/volatileHold';
import { STORAGE_KEY, clearSealedArtifact } from '../quintessence/sealedArtifact';
import { drynessFor } from '../data/lunarAccords';
import { getTotals, subscribe as subscribeBus, emit as emitObs } from '../../observatory/observatoryBus';
import { notifyAltarStage } from '../quintessence/observerStore';
import { openAccordForAltar } from '../lib/openAccordForAltar';
import { signDossier } from '../lib/signDossier';
import { fromB64 } from '../lib/bytes.js';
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

// The sealed state arrives by a short fade (the Phase 1 lines leave as it lands); the unsealing line breathes.
const SEALED_CSS = `
@keyframes qa-sealedIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes qa-breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
.qa-sealedIn { animation: qa-sealedIn 250ms ease-out both; }
.qa-unsealing { animation: qa-breathe 1.6s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .qa-sealedIn, .qa-unsealing { animation: none; } }
`;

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

// Phase 2 (the unlock) prints in the Kernel of Quintessence below, not here: at stage 6 the altar
// hands the reveal to its host (onReveal) and becomes its sealed state at once. `unsealing` is the
// host saying the print-out is still running there.
export default function QuintessenceAltar({ onDeposited, onNavigate, onReveal, unsealing = false, onPurged, className = 'mt-8' }) {
  const [, force] = useReducer(x => x + 1, 0);
  const [stage, setStage] = useState(-1);          // -1 idle, 0..5 compiling, 6 done
  const [result, setResult] = useState(null);
  // A named reason the accord did not open, tied to the envelope it was about:
  // a fresh crystallize (a new envelope) retires it.
  const [sealFail, setSealFail] = useState(null);   // { line, ct }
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
  // An armed card has two zones. On the seal itself (data-seal-zone,
  // touch-action none) the finger belongs to the ritual: pointercancel and
  // pointerleave, which a browser can raise while the finger is still down, are
  // ignored, and the hold ends on pointerup, on the touch events (the real lift
  // or a system takeover), or on a swipe away. The rest of the card is pan-y so
  // the page still scrolls: there pointercancel means the browser took the
  // finger for a scroll, and the hold ends.
  const lastPointerType = useRef('mouse');
  const pressOnSeal = useRef(false);
  const pressOrigin = useRef({ x: 0, y: 0 });
  const abortUnlessFinger = () => { if (lastPointerType.current !== 'touch') hold.cancel(); };
  const abortUnlessOnSeal = () => {
    if (lastPointerType.current !== 'touch' || !pressOnSeal.current) hold.cancel();
  };
  const [confirming, setConfirming] = useState(null); // element id — keyboard path
  // Spec §5.2: the reliquary holds one kernel, so a recompile asks first. The
  // altar asks inline: window.confirm blocks the hold mid-gesture, and the
  // built-in browser pane answers it `false` at once with no dialog, which
  // silently refused every recompile (author's live mouse test, P3).
  const [overwriteFor, setOverwriteFor] = useState(null); // element id
  // The sealed state's one question: open the altar for a new seal, or destroy the held kernel.
  const [resealAsk, setResealAsk] = useState(false);
  const coolAltar = () => { setResealAsk(false); setResult(null); setStage(-1); };
  const purgeKernel = () => { clearSealedArtifact(); coolAltar(); onPurged?.(); };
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
      // The reveal (spec §8) paints over the ciphertext that was opened at this ignite.
      const revealBytes = fromB64(spine.scent.envelope.aead_ct);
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
      // Phase 2 hands off in this same tick: the host prints the reveal in the reliquary in the commit that
      // shows stage 6, and kernel_sealed (the Eye's unlock spin) follows, exactly as when it printed here.
      if (artifact.formula && revealBytes) {
        onReveal?.({ hash: artifact.hash, aeadBytes: revealBytes, signature: artifact.signature ?? null });
      }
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
    // A size container: the seal grid answers to the altar's own width (it shares a row on desktop), not the window's.
    // Sealed, it is a column so the actions can sit on its floor; idle and compiling keep plain block flow.
    <div className={`${className} [container-type:inline-size] ${stage === 6 ? 'flex flex-col' : ''} border border-zinc-800/60 p-5`} data-testid="quintessence-altar">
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
        <div className="grid grid-cols-2 [@container_(min-width:520px)]:grid-cols-4 gap-3 mt-3">
          {ELEMENTS.map(el => {
            const wet = (visited[el.house] || 0) > 0;
            return (
              <button key={el.id} type="button"
                data-wet={wet ? 'true' : 'false'}
                onPointerDown={(e) => {
                  lastPointerType.current = e.pointerType;
                  pressOnSeal.current = !!e.target.closest?.('[data-seal-zone]');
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
                onPointerCancel={abortUnlessOnSeal}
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
                // Armed, only the seal zone owns the finger; the card around it
                // scrolls the page (the altar sits high on a phone).
                style={{ touchAction: armed ? 'pan-y' : 'manipulation', WebkitTouchCallout: 'none',
                  WebkitUserSelect: 'none', userSelect: 'none', WebkitTapHighlightColor: 'transparent' }}
                className={`border p-4 text-center font-mono transition-colors cursor-pointer relative ${armed
                  ? 'border-amber-500/40 text-amber-200 hover:border-amber-300 hover:bg-amber-950/20'
                  : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:bg-zinc-900/30'}`}>
                <div data-seal-zone className="mx-auto w-fit rounded-full"
                  style={{ touchAction: armed ? 'none' : 'manipulation' }}>
                  <ElementSeal wet={wet} tint={el.tint} armed={armed}
                    holdProgress={hold.holding === el.id ? hold.progress : 0} size={72} />
                </div>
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

      {/* Sealed: the four seals stay on the altar, the sealed one locked; a strip names the build; the
          kernel itself prints once, in the block below. Never an empty box. */}
      {stage === 6 && result && (() => {
        const sealedId = result.meta?.element;
        const accord = result.collision?.cardName ?? null;
        return (
          <div data-testid="altar-sealed" className="qa-sealedIn mt-1 flex-1 flex flex-col">
            <style>{SEALED_CSS}</style>
            <div role="status" data-unsealing={unsealing ? 'true' : 'false'}
              className="font-mono text-[10px] text-amber-300/90 tracking-[0.2em] uppercase">
              {unsealing
                ? <span className="qa-unsealing">[UNSEALING INTO RELIQUARY ↓ ···]</span>
                : `[KERNEL SEALED · ${sealedId ?? 'QUINTESSENCE'} LOCKED]`}
            </div>
            <div className="grid grid-cols-4 gap-2 mt-3">
              {ELEMENTS.map(el => {
                const on = el.id === sealedId;
                const wet = (visited[el.house] || 0) > 0;
                return (
                  <div key={el.id} data-element={el.id} data-sealed={on ? 'true' : 'false'}
                    aria-label={on ? `${el.id} · sealed` : el.id}
                    className={`relative border py-4 px-1 text-center font-mono transition-colors ${on
                      ? 'border-amber-400/60 bg-amber-950/20 text-amber-200'
                      : 'border-zinc-800/70 text-zinc-600'}`}>
                    <div className={on ? '' : 'opacity-40'}>
                      <ElementSeal wet={wet} tint={el.tint} armed={on} holdProgress={on ? 1 : 0} size={60} />
                    </div>
                    <div className="text-[10px] tracking-[0.3em] mt-2">{el.id}</div>
                    <div className="text-[8px] tracking-[0.25em] mt-0.5 uppercase"
                      style={{ color: on ? 'rgba(252,211,77,0.8)' : 'transparent' }}>
                      {on ? '◈ locked' : '·'}
                    </div>
                  </div>
                );
              })}
            </div>
            <div data-testid="altar-sealed-strip"
              className="mt-3 border-y border-amber-900/30 py-2 font-mono text-[10px] tracking-[0.18em] uppercase flex flex-wrap gap-x-4 gap-y-1">
              <span className="text-amber-200">◈ BUILD 0x{result.hash.slice(0, 8).toUpperCase()}</span>
              {accord && <span className="text-amber-200/80 break-words min-w-0">ACCORD · {accord}</span>}
              {result.meta?.verdict && <span className="text-amber-300/90">VERDICT {result.meta.verdict}</span>}
            </div>
            {result.meta?.volatile && (
              <div className="mt-2 font-mono text-[9px] text-red-400/70 tracking-[0.2em] uppercase">
                VOLATILE BUILD — will not survive reload
              </div>
            )}
            {resealAsk && (
              <div role="dialog" data-testid="altar-reseal" aria-label="re-seal or purge the kernel"
                className="mt-3 border border-zinc-700/80 p-3 font-mono text-[10px] tracking-[0.2em] uppercase flex flex-wrap items-center gap-3">
                <button type="button" autoFocus onClick={coolAltar}
                  className="border border-amber-400/60 px-3 py-1 text-amber-200 hover:bg-amber-950/30">
                  re-seal · open the altar
                </button>
                <button type="button" onClick={purgeKernel}
                  className="border border-red-500/60 px-3 py-1 text-red-300 hover:bg-red-500/10">
                  purge the kernel
                </button>
                <span className="text-red-300/60 lowercase tracking-[0.15em]">the vial is destroyed · cannot be undone</span>
                <button type="button" onClick={() => setResealAsk(false)}
                  className="ml-auto text-zinc-500 hover:text-zinc-300 lowercase">keep</button>
              </div>
            )}
            {/* The actions sit on the altar's floor, level with the dial beside it. */}
            <div className="mt-auto pt-3 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => onDeposited?.()}
                className="border border-amber-400/60 text-amber-200 font-mono text-[10px] tracking-[0.3em] uppercase px-4 py-2 hover:bg-amber-950/30">
                view the seal ↓
              </button>
              <button type="button" aria-expanded={resealAsk ? 'true' : 'false'} onClick={() => setResealAsk(v => !v)}
                className="border border-zinc-700 text-zinc-400 font-mono text-[10px] tracking-[0.3em] uppercase px-4 py-2 hover:border-zinc-500 hover:text-zinc-200">
                re-seal / purge
              </button>
            </div>
          </div>
        );
      })()}

      <SolWitness />
    </div>
  );
}
