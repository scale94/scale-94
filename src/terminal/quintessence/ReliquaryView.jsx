// src/terminal/quintessence/ReliquaryView.jsx — the reliquary (spec §5).
// Pre-compile: monument + live schematic of the unfinished kernel.
// Post-compile: the sealed artifact, full code view, copy vial.
import { useEffect, useReducer, useRef, useState } from 'react';
import { getSpine, subscribeSpine, missingVertebrae } from './spineStore';
import { isScentMarked } from './vertebrae';
import { snapshotPeriphery } from './periphery';
import { subscribe as subscribeBus } from '../../observatory/observatoryBus';
import { loadSealedArtifact } from './sealedArtifact';
import { ownerOf } from './taxonomyRegistry';
import { trendToPressure } from './engineWitness';
import FormulaBench from './FormulaBench';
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

export default function ReliquaryView() {
  const [, force] = useReducer(x => x + 1, 0);
  const [copied, setCopied] = useState(false);
  const [exportFail, setExportFail] = useState(false);
  const copyTimer = useRef(null);
  // Deferred re-render: bus/spine events may fire during another component's
  // render (e.g. an emit inside a state updater) — a microtask keeps our
  // setState out of that render phase.
  useEffect(() => subscribeSpine(() => queueMicrotask(force)), []);
  useEffect(() => subscribeBus(() => queueMicrotask(force)), []);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const artifact = loadSealedArtifact();

  if (artifact) {
    const collision = collisionOf(artifact);
    const copyVial = async () => {
      try {
        await navigator.clipboard.writeText(artifact.source);
        setCopied(true);
        clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(false), 2000);
      }
      catch (_) { /* clipboard denied — the pre below remains selectable */ }
    };
    // Take the dossier home (P4 Task 4): the payload stored at ignite, byte for byte.
    const exportDossier = async (batchKey, ext) => {
      try { saveFile(await buildDossierExport(artifact, batchKey, ext)); setExportFail(false); }
      catch (e) { console.warn('[AETHER] the dossier could not be written:', e?.message ?? e); setExportFail(true); }
    };
    return (
      <div className="max-w-5xl mx-auto mt-8" data-testid="reliquary-sealed">
        <style>{MONUMENT_CSS}</style>
        <div className="sc-monument-eyebrow mb-2">the reliquary · one kernel at a time</div>
        <div className="font-mono text-[10px] text-amber-300/80 tracking-[0.15em] mb-4 break-all">
          ◈ SEAL sha256:{artifact.hash} · {artifact.meta.compiledAt} · {artifact.meta.element}
        </div>
        {artifact.meta.volatile && (
          <div className="font-mono text-[9px] text-red-400/70 tracking-[0.2em] uppercase mb-2">
            VOLATILE BUILD — will not survive reload
          </div>
        )}
        {collision && (
          <div data-testid="reliquary-accord" className="font-mono text-[12px] text-amber-200 tracking-[0.15em] mb-3 break-words">
            ACCORD · {collision.cardName}{collision.pair ? ` (${collision.pair})` : ''}
          </div>
        )}
        {/* The opened vial (scent-aether P3): a kernel compiled before the
            feature has no formula, and says so — an empty house, not an error. */}
        {artifact.formula
          ? <FormulaBench formula={artifact.formula} onExport={exportDossier} />
          : <div className="font-mono text-[10px] text-zinc-600 mb-4">{'// sealed before the aether'}</div>}
        {exportFail && (
          <div role="status" className="font-mono text-[10px] text-rose-300/80 tracking-[0.2em] uppercase mb-3">
            THE DOSSIER COULD NOT BE WRITTEN — the vial below is unchanged
          </div>
        )}
        <button type="button" onClick={copyVial}
          className="mb-4 border border-amber-400/60 text-amber-200 font-mono text-[10px] tracking-[0.3em] uppercase px-4 py-2 hover:bg-amber-950/30">
          {copied ? '◈ vial copied' : 'copy the vial →'}
        </button>
        <pre className="border border-zinc-800 bg-black/70 p-4 overflow-x-auto text-[11px] leading-relaxed font-mono text-emerald-300/90 whitespace-pre">
          {artifact.source}
        </pre>
        <div className="mt-3 font-mono text-[8px] text-zinc-600 lowercase">
          genome: fish_scale_kernel_11.2 · the parent · every kernel is a fork of one master prompt
        </div>
      </div>
    );
  }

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
