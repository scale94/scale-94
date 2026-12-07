// src/terminal/quintessence/ReliquaryView.jsx — the reliquary (spec §5).
// Pre-compile: monument + live schematic of the unfinished kernel.
// Post-compile: the sealed artifact, full code view, copy vial.
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { getSpine, subscribeSpine, missingVertebrae } from './spineStore';
import { isScentMarked } from './vertebrae';
import { snapshotPeriphery } from './periphery';
import { subscribe as subscribeBus } from '../../observatory/observatoryBus';
import { loadSealedArtifact } from './sealedArtifact';
import { ownerOf } from './taxonomyRegistry';
import { trendToPressure } from './engineWitness';
import FormulaBench, { BenchToolbar } from './FormulaBench';
import AccordReveal from '../mercury/AccordReveal';
import { signLine } from '../mercury/revealSchedule';
import { buildDossierExport, saveFile } from '../lib/dossierExport';

const MONUMENT_CSS = `
/* ── Monument pattern (Fade-Doctrine compliant) ──────────────────────
   Modernist typography moments for the project's load-bearing claims.
   Two-gold monochrome: #e8d28a (luminous, body) + #d4a82a (deep, emphasis).
   No pure white anywhere. No spin, no breath, no color cycle.
   Spec: docs/superpowers/specs/2026-05-21-scaling-tab-monument-elevation-design.md
   ──────────────────────────────────────────────────────────────────── */
@keyframes sc-monumentReveal {
  from { opacity: 0; }
  to   { opacity: 1; }
}
.sc-monument-marker {
  font-family: 'Geist Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  font-size: 10px;
  color: #d4a82a;
  letter-spacing: 0.35em;
  text-transform: uppercase;
}
.sc-monument-eyebrow,
.sc-monument-subtitle {
  font-family: 'Geist Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  font-size: 10px;
  color: rgba(6, 182, 212, 0.6);
  letter-spacing: 0.25em;
  text-transform: uppercase;
}
.sc-monument-display {
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  font-weight: 900;
  line-height: 0.95;
  letter-spacing: -0.028em;
  text-wrap: balance;
  color: #e8d28a;
}
.sc-monument-display--thesis  { font-size: clamp(28px, 4.2vw, 52px); }
.sc-monument-display--heading { font-size: clamp(36px, 5.5vw, 68px); }
.sc-monument-display--emphasis { color: #d4a82a; }
.sc-monument-accent {
  height: 2px;
  width: 80px;
  background: #d4a82a;
  border: 0;
}
/* ── The sealed kernel's one scroll (formula, then the compiled source) ──
   Scrolling chains: at either end of the body the page takes over (overscroll-behavior auto, never
   contain). The source below is a horizontal-only scroller that must hand every vertical wheel to the
   body: overflow-y hidden + overscroll auto. 'contain' on it froze the wheel over the code. */
.kq-scroll, .kq-code {
  scrollbar-width: thin;
  scrollbar-color: rgba(217, 119, 6, 0.35) transparent;
  overscroll-behavior: auto;
}
.kq-code { overflow-x: auto; overflow-y: hidden; }
.kq-scroll::-webkit-scrollbar, .kq-code::-webkit-scrollbar { width: 4px; height: 4px; }
.kq-scroll::-webkit-scrollbar-track, .kq-code::-webkit-scrollbar-track { background: transparent; }
.kq-scroll::-webkit-scrollbar-thumb, .kq-code::-webkit-scrollbar-thumb { background: rgba(217, 119, 6, 0.3); border-radius: 2px; }
.kq-scroll::-webkit-scrollbar-thumb:hover, .kq-code::-webkit-scrollbar-thumb:hover { background: rgba(245, 158, 11, 0.6); }
/* "view the seal" lands here: one quiet pulse of the frame, then rest. */
@keyframes kq-sealPulse {
  0%   { border-color: rgba(120, 53, 15, 0.3); box-shadow: 0 0 0 0 rgba(245, 158, 11, 0); }
  30%  { border-color: rgba(251, 191, 36, 0.75); box-shadow: 0 0 18px 0 rgba(245, 158, 11, 0.18); }
  100% { border-color: rgba(120, 53, 15, 0.3); box-shadow: 0 0 0 0 rgba(245, 158, 11, 0); }
}
.kq-pulse { animation: kq-sealPulse 1.4s cubic-bezier(0.16, 1, 0.3, 1) 2; }
@media (prefers-reduced-motion: reduce) { .kq-pulse { animation: none; } }
/* Phase 2 settles in place: the print-out fades, the formula and source fade in where it was. */
@keyframes kq-fadeIn { from { opacity: 0; } to { opacity: 1; } }
.kq-fadeIn { animation: kq-fadeIn 280ms ease-out both; }
.kq-revealOut { opacity: 0; transition: opacity 160ms ease-in; }
.kq-chrome { transition: opacity 300ms ease-out, visibility 0s; }
@media (prefers-reduced-motion: reduce) { .kq-fadeIn { animation: none; } .kq-revealOut, .kq-chrome { transition: none; } }
`;

// Which collision this kernel was compiled from. A kernel sealed before the
// field existed may still name its card in the signed payload; else, nothing.
function collisionOf(artifact) {
  if (artifact.collision?.cardName) return artifact.collision;
  try {
    const name = JSON.parse(artifact.dossierPayload)?.name;
    return typeof name === 'string' && name ? { cardName: name, pair: null } : null;
  } catch (_) { return null; }
}

const slot = (id, label, filled, preview) => ({ id, label, filled, preview });

// The scroll body's height: the formula and the source share one bounded scroll, so the tab below
// (observation instruments) stays a short page-scroll away.
const KERNEL_SCROLL_MAX = 'clamp(460px, 58vh, 640px)';

// Phase 2 hands over in place: the print-out fades out, then the formula and source fade in.
const REVEAL_OUT_MS = 160;
const reducedMotion = () => {
  try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch (_) { return false; }
};

// The sealed kernel: one fixed header (title, seal, copy, batch, dossier), then one scroll that
// holds the formula first and the compiled Rust kernel below it.
// With `reveal` (the altar's Phase 2 hand-off, for this very seal) the scroll first streams the live
// unsealing print-out; the header's controls wait, hidden but in place, so nothing moves when they appear.
function SealedKernel({ artifact, reveal = null, onRevealDone }) {
  // Fixed at mount: the host drops `reveal` when Phase 2 ends, and the fade-in must not lose its class mid-run.
  const [revealing0] = useState(() => !!(reveal && reveal.hash === artifact.hash && artifact.formula && reveal.aeadBytes));
  // Held for the run: the artifact is re-read from storage on every render, so its formula is a new object
  // each time; handing that to the reveal would restart its clock on any bus event and desync it from the Eye.
  const [handoff] = useState(() => (revealing0 ? { ...reveal, formula: artifact.formula } : null));
  const [phase, setPhase] = useState(revealing0 ? 'reveal' : 'done'); // reveal → settling → done
  const stick = useRef(true);      // the scroll follows the print-out until the visitor scrolls up
  const revealRef = useRef(null);
  const settleTimer = useRef(null);
  const doneRef = useRef(onRevealDone);
  doneRef.current = onRevealDone;
  useEffect(() => () => clearTimeout(settleTimer.current), []);
  const [copied, setCopied] = useState(false);
  const [exportFail, setExportFail] = useState(false);
  const [pick, setPick] = useState(() => {
    const names = artifact.formula ? Object.keys(artifact.formula.batches) : [];
    return names.includes('small') ? 'small' : (names[0] ?? null);
  });
  const [more, setMore] = useState(false); // content below the fold of the scroll: the fade shows
  const copyTimer = useRef(null);
  const scrollRef = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const formula = artifact.formula ?? null;
  const activePick = pick;

  const readMore = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  }, []);

  // Follow the print-out down while it streams, unless the visitor has scrolled away from its end.
  const follow = useCallback(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, []);
  useLayoutEffect(() => {
    if (phase !== 'reveal') return undefined;
    const el = revealRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(follow);
    ro.observe(el);
    return () => ro.disconnect();
  }, [phase, follow]);
  const onScroll = () => {
    const el = scrollRef.current;
    if (el && phase === 'reveal') stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    readMore();
  };

  // The print-out ran its course (or was skipped): fade it, then print the sheet at the top, in place.
  const revealDone = useCallback(() => {
    const land = () => {
      setPhase('done');
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      doneRef.current?.();
    };
    if (reducedMotion()) { land(); return; }
    setPhase('settling');
    settleTimer.current = setTimeout(land, REVEAL_OUT_MS);
  }, []);
  const done = phase === 'done';
  // Hidden but laid out: the controls take their place from the first frame and only fade in.
  const chrome = { opacity: done ? 1 : 0, visibility: done ? 'visible' : 'hidden' };
  useLayoutEffect(() => {
    readMore();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(readMore);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [readMore, artifact.hash, activePick, phase]);

  const collision = collisionOf(artifact);
  const copySeal = async () => {
    try {
      await navigator.clipboard.writeText(artifact.source);
      setCopied(true);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    }
    catch (_) { /* clipboard denied — the source below remains selectable */ }
  };
  // Take the dossier home (P4 Task 4): the payload stored at ignite, byte for byte.
  const exportDossier = async (batchKey, ext) => {
    try { saveFile(await buildDossierExport(artifact, batchKey, ext)); setExportFail(false); }
    catch (e) { console.warn('[AETHER] the dossier could not be written:', e?.message ?? e); setExportFail(true); }
  };

  return (
    <section id="kernel-of-quintessence" aria-label="kernel of quintessence"
      className="scroll-mt-2 border border-amber-900/30 bg-black/40" data-testid="reliquary-sealed">
      <style>{MONUMENT_CSS}</style>
      {/* The fixed header: it never scrolls with the body below. */}
      <div className="p-5 pb-4 border-b border-zinc-800/70">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h3 className="font-mono text-[12px] text-amber-200 tracking-[0.2em] uppercase mb-1">
              ◈ Kernel of Quintessence · BUILD 0x{artifact.hash.slice(0, 8).toUpperCase()}
              {artifact.meta.verdict ? ` · VERDICT ${artifact.meta.verdict}` : ''}
            </h3>
            <div className="sc-monument-eyebrow">the reliquary · one kernel at a time</div>
          </div>
          <button type="button" onClick={copySeal} style={chrome} aria-hidden={done ? undefined : 'true'}
            className="kq-chrome shrink-0 border border-amber-400/60 text-amber-200 font-mono text-[10px] tracking-[0.3em] uppercase px-4 py-2 hover:bg-amber-950/30">
            {copied ? '◈ seal copied' : 'copy the seal →'}
          </button>
        </div>
        <div className="font-mono text-[10px] text-amber-300/80 tracking-[0.15em] break-all">
          ◈ SEAL sha256:{artifact.hash} · {artifact.meta.compiledAt} · {artifact.meta.element}
          {artifact.signature && (
            <div data-testid="reliquary-signature" className="text-stone-400">{signLine(artifact.signature).text}</div>
          )}
        </div>
        {artifact.meta.volatile && (
          <div className="font-mono text-[9px] text-red-400/70 tracking-[0.2em] uppercase mt-2">
            VOLATILE BUILD — will not survive reload
          </div>
        )}
        {formula && (
          <div className="kq-chrome mt-3" style={chrome} aria-hidden={done ? undefined : 'true'}>
            <BenchToolbar formula={formula} pick={activePick} onPick={setPick} onExport={exportDossier} />
          </div>
        )}
        {exportFail && (
          <div role="status" className="mt-2 font-mono text-[10px] text-rose-300/80 tracking-[0.2em] uppercase">
            THE DOSSIER COULD NOT BE WRITTEN — the seal is unchanged
          </div>
        )}
      </div>

      {/* One scroll: the formula first, the compiled Rust kernel below it. Nothing inside scrolls vertically. */}
      <div className="relative">
        <div ref={scrollRef} onScroll={onScroll} data-testid="kernel-scroll" data-phase={phase} tabIndex={0}
          aria-label="formula and compiled kernel"
          className="kq-scroll overflow-y-auto px-5 pt-4 pb-5 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-700/50"
          style={{ maxHeight: KERNEL_SCROLL_MAX }}>
          <div>
            {collision && (
              <div data-testid="reliquary-accord" className="font-mono text-[12px] text-amber-200 tracking-[0.15em] mb-3 break-words">
                ACCORD · {collision.cardName}{collision.pair ? ` (${collision.pair})` : ''}
              </div>
            )}
            {phase !== 'done' ? (
              // Phase 2, live: the unsealing prints here, where the formula will rest.
              <div ref={revealRef} data-testid="reliquary-reveal" className={phase === 'settling' ? 'kq-revealOut' : undefined}>
                <AccordReveal formula={handoff.formula} aeadBytes={handoff.aeadBytes} signature={handoff.signature ?? null} onDone={revealDone} />
              </div>
            ) : (
              <div className={revealing0 ? 'kq-fadeIn' : undefined}>
                {/* The opened vial (scent-aether P3): a kernel compiled before the
                    feature has no formula, and says so — an empty house, not an error. */}
                {formula
                  ? <FormulaBench formula={formula} pick={activePick} onPick={setPick} />
                  : <div className="font-mono text-[10px] text-zinc-600 mb-4">{'// sealed before the aether'}</div>}

                <div data-testid="kernel-divider" className="flex items-center gap-3 my-4" role="separator" aria-label="compiled rust kernel">
                  <span className="h-px flex-1 bg-zinc-800/80" />
                  <span className="font-mono text-[9px] text-zinc-500 tracking-[0.3em] uppercase">[compiled rust kernel]</span>
                  <span className="h-px flex-1 bg-zinc-800/80" />
                </div>
                <pre data-testid="kernel-source" className="kq-code border border-zinc-800 bg-black/70 p-4 mb-3 text-[11px] leading-relaxed font-mono text-emerald-300/90 whitespace-pre">
                  {artifact.source}
                </pre>
                <div className="font-mono text-[8px] text-zinc-600 lowercase">
                  genome: fish_scale_kernel_11.2 · the parent · every kernel is a fork of one master prompt
                </div>
              </div>
            )}
          </div>
        </div>
        {/* More below: a quiet fade over the scroll's lower edge. */}
        <div aria-hidden="true" data-testid="kernel-scroll-fade"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12 transition-opacity duration-300"
          style={{ opacity: more ? 1 : 0, background: 'linear-gradient(to bottom, transparent, rgba(0,0,0,0.85))' }} />
      </div>
    </section>
  );
}

// `reveal` / `onRevealDone`: the altar's Phase 2 hand-off (MercuryTab carries it across).
export default function ReliquaryView({ reveal = null, onRevealDone } = {}) {
  const [, force] = useReducer(x => x + 1, 0);
  // Deferred re-render: bus/spine events may fire during another component's
  // render (e.g. an emit inside a state updater) — a microtask keeps our
  // setState out of that render phase.
  useEffect(() => subscribeSpine(() => queueMicrotask(force)), []);
  useEffect(() => subscribeBus(() => queueMicrotask(force)), []);

  const artifact = loadSealedArtifact();
  // Keyed by the seal: a recompile is a new kernel, with its own batch and scroll.
  if (artifact) return <SealedKernel key={artifact.hash} artifact={artifact} reveal={reveal} onRevealDone={onRevealDone} />;

  // ── pre-compile: the live schematic ─────────────────────────────────────
  const spine = getSpine();
  const p = snapshotPeriphery();
  const slots = [
    slot('narcos_payload',      'narcos payload · bsky trend',   !!spine.trend,   spine.trend?.label),
    slot('council_pair',        'friction pair · council',       !!spine.council, spine.council?.pair?.join(' × ')),
    slot('pirarucu',            'dryness · olfactory phase',     !!spine.phase,   spine.phase),
    slot('sealed_accord',       'sealed accord · scent',         isScentMarked(spine), isScentMarked(spine) ? spine.scent.cardName : null),
    slot('entropy_lock',        'entropy_lock · lunar transit',  !!p.lunarRead,   p.lunarRead ? `${p.lunarRead.phase}` : null),
    slot('house_transmissions', 'mummy · transmission',          !!p.transmissions,
      p.transmissions?.lastKernel
        ?? (p.transmissions?.lastSignal ? 'signal marked · no kernel yet' : null)
        ?? (p.transmissions ? `${p.transmissions.count ?? 0} witnessed` : null)),
    slot('daemon',              'daemon · element',              !!spine.element, spine.element),
    slot('house_ciphers',       'house: ciphers',                !!p.ciphers,     p.ciphers && `${p.ciphers.verifies} verified`),
    slot('house_essences',      'house: essences',               !!p.essences,    p.essences && `${p.essences.collisions} collisions`),
    slot('house_chaos',         'house: chaos',                  !!p.art,
      p.art && (p.art.visits != null
        ? `entered ${p.art.visits}×`
        : (p.art.lastR != null
            ? `sphere r ${Number(p.art.lastR).toFixed(2)}${spine.trend
                ? ` · Δr ${p.art.lastR - trendToPressure(spine.trend.velocity) >= 0 ? '+' : '-'}${Math.abs(p.art.lastR - trendToPressure(spine.trend.velocity)).toFixed(2)}`
                : ''}`
            : (p.art.chimeras ? `${p.art.chimeras} chimera${p.art.chimeras === 1 ? '' : 's'}` : 'touched')))),
    slot('house_ecocide',       'house: ecocide',                !!(p.houses.ecocide || p.ecocideSim), p.ecocideSim?.phase ?? (p.houses.ecocide && `entered ${p.houses.ecocide}×`)),
    slot('house_ledger',        'house: ledger',                 !!(p.houses.ledger || p.ledgerVerdict), p.ledgerVerdict ?? (p.houses.ledger && `entered ${p.houses.ledger}×`)),
    slot('house_privacy',       'house: privacy',                !!p.houses.privacy, p.houses.privacy && `entered ${p.houses.privacy}×`),
    slot('house_surveillance',  'house: surveillance',           !!p.houses.surveillance, p.houses.surveillance && `entered ${p.houses.surveillance}×`),
  ];
  const missing = missingVertebrae();

  return (
    <div className="max-w-5xl mx-auto mt-8" data-testid="reliquary-schematic">
      <style>{MONUMENT_CSS}</style>
      {/* Monument — the axiom's only home (spec §5.1) */}
      <div className="mb-10">
        <div className="sc-monument-marker mb-3">ᛟ axiomatic law Ⅰ</div>
        <h2 className="sc-monument-display sc-monument-display--thesis">
          THEORY THAT CANNOT BE COMPILED<br />
          <span className="sc-monument-display--emphasis">DOES NOT YET EXIST AS KNOWLEDGE</span>
        </h2>
        <hr className="sc-monument-accent mt-4" />
      </div>

      <div className="sc-monument-eyebrow mb-4">
        the reliquary · your kernel is uncompiled · {missing.length === 0 ? 'the altar waits on mercury' : missing.join(' · ').toLowerCase()}
      </div>

      <div className="font-mono text-[11px] leading-relaxed border border-zinc-800/70 bg-black/60 p-5">
        <div className="text-zinc-500 mb-3">{'// KERNEL OF QUINTESSENCE :: awaiting quintessence event'}</div>
        {slots.map(s => (
          <div key={s.label} className="flex gap-3 mb-1 items-baseline">
            <span className={s.filled ? 'text-amber-300' : 'text-zinc-700'}>
              {s.filled ? `Some(${s.preview})` : 'None'}
            </span>
            <span className="text-zinc-600">{'// ' + s.label}{!s.filled && ' · awaiting witness'}</span>
            {ownerOf(s.id) && (
              <span className="ml-auto text-zinc-700 text-[9px] tracking-[0.15em] whitespace-nowrap">
                read by ⟨{ownerOf(s.id)}⟩
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
