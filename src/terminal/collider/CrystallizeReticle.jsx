// CrystallizeReticle.jsx — crystallize condenses out of the chamber crosshair
// (scent-aether P4 Task 0, rulings 0a–0h).
//
// A DOM overlay, centred on the crosshair (the canvas centre). It mounts at
// `result` — after the third ring's emission has ended — so nothing here is
// timed against GL. The brackets start at the shader crosshair's own reach
// (40 × 40; its arms are ±19 px) and breathe out to 184 × 36; the label
// unclips from the centre outward along the horizontal hairline. Leaving
// `result` plays that in reverse for 180 ms, then unmounts. Reduced motion:
// everything instant. Absolutely positioned: zero layout shift.
import React, { useEffect, useMemo, useState } from 'react';
import { crystallizeLabel } from './crystallizeState.js';

const W_MIN = 184, H = 36, W0 = 40, H0 = 40;
// Geist Mono at 10px with 0.12em tracking measures 7.6 px a glyph (browser,
// 2026-11-28); 16 px of air each side keeps every label inside its brackets.
const CH_PX = 7.6, AIR_PX = 16;
const widthFor = (label) => Math.max(W_MIN, Math.ceil(label.length * CH_PX + 2 * AIR_PX));
const LEAVE_MS = 180;
const HOUSE = 'rgba(217, 70, 239, VAR)'; // the crosshair's own fuchsia
const house = (a) => HOUSE.replace('VAR', String(a));

function prefersReducedMotion() {
  try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; }
  catch (_) { return false; }
}

const CSS = `
[data-crystallize-reticle] { transition: width 300ms cubic-bezier(0.16,1,0.3,1), height 300ms cubic-bezier(0.16,1,0.3,1), opacity 180ms ease-out; }
[data-crystallize-reticle][data-leaving] { transition-duration: 180ms, 180ms, 180ms; }
[data-crystallize-reticle][data-motion="instant"], [data-crystallize-reticle][data-motion="instant"] * { transition: none !important; }
[data-crystallize-reticle] .cr-corner { position: absolute; width: 8px; height: 8px; border-color: ${house(0.35)}; border-style: solid; border-width: 0; transition: transform 120ms ease-out, border-color 120ms ease-out; }
[data-crystallize-reticle] .cr-tl { left: 0; top: 0; border-left-width: 1px; border-top-width: 1px; }
[data-crystallize-reticle] .cr-tr { right: 0; top: 0; border-right-width: 1px; border-top-width: 1px; }
[data-crystallize-reticle] .cr-bl { left: 0; bottom: 0; border-left-width: 1px; border-bottom-width: 1px; }
[data-crystallize-reticle] .cr-br { right: 0; bottom: 0; border-right-width: 1px; border-bottom-width: 1px; }
[data-crystallize-reticle] .cr-label { color: ${house(0.55)}; clip-path: inset(0 50% 0 50%); transition: clip-path 220ms cubic-bezier(0.16,1,0.3,1) 120ms, color 120ms ease-out; }
[data-crystallize-reticle][data-open] .cr-label { clip-path: inset(0 0 0 0); }
[data-crystallize-reticle] button[aria-disabled="false"]:hover .cr-tl, [data-crystallize-reticle] button[aria-disabled="false"]:focus-visible .cr-tl { transform: translate(2px, 2px); }
[data-crystallize-reticle] button[aria-disabled="false"]:hover .cr-tr, [data-crystallize-reticle] button[aria-disabled="false"]:focus-visible .cr-tr { transform: translate(-2px, 2px); }
[data-crystallize-reticle] button[aria-disabled="false"]:hover .cr-bl, [data-crystallize-reticle] button[aria-disabled="false"]:focus-visible .cr-bl { transform: translate(2px, -2px); }
[data-crystallize-reticle] button[aria-disabled="false"]:hover .cr-br, [data-crystallize-reticle] button[aria-disabled="false"]:focus-visible .cr-br { transform: translate(-2px, -2px); }
[data-crystallize-reticle] button[aria-disabled="false"]:hover .cr-corner, [data-crystallize-reticle] button[aria-disabled="false"]:focus-visible .cr-corner { border-color: ${house(0.7)}; }
[data-crystallize-reticle] button[aria-disabled="false"]:hover .cr-label, [data-crystallize-reticle] button[aria-disabled="false"]:focus-visible .cr-label { color: #f5d0fe; opacity: 0.9; }
[data-crystallize-reticle] button:focus-visible { outline: none; }
`;

export default function CrystallizeReticle({ phase, state, onCrystallize }) {
  const reduced = useMemo(prefersReducedMotion, []);
  const atResult = phase === 'result';
  const [mounted, setMounted] = useState(atResult);
  const [open, setOpen] = useState(atResult && reduced);

  useEffect(() => {
    if (atResult) {
      setMounted(true);
      if (reduced) { setOpen(true); return undefined; }
      // One frame at the crosshair's size, then breathe out.
      const id = setTimeout(() => setOpen(true), 16);
      return () => clearTimeout(id);
    }
    setOpen(false);
    if (reduced) { setMounted(false); return undefined; }
    const id = setTimeout(() => setMounted(false), LEAVE_MS);
    return () => clearTimeout(id);
  }, [atResult, reduced]);

  if (!mounted) return null;
  const label = crystallizeLabel(state);
  const ready = state?.status === 'ready' && atResult;
  const leaving = !atResult;

  return (
    <div
      data-crystallize-reticle
      data-motion={reduced ? 'instant' : 'animate'}
      {...(open ? { 'data-open': '' } : {})}
      {...(leaving ? { 'data-leaving': '' } : {})}
      className="absolute"
      style={{
        left: '50%', top: '50%',
        width: open ? widthFor(label) : W0, height: open ? H : H0,
        transform: 'translate(-50%, -50%)',
        opacity: leaving ? 0 : 1,
        pointerEvents: leaving ? 'none' : 'auto',
      }}
    >
      <style>{CSS}</style>
      <button
        type="button"
        aria-label={label}
        aria-disabled={ready ? 'false' : 'true'}
        onClick={() => { if (ready) onCrystallize?.(); }}
        className="relative w-full h-full font-mono"
        style={{
          background: 'rgba(6, 9, 13, 0.45)',
          cursor: ready ? 'pointer' : 'default',
          fontFamily: "'Geist Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
        }}
      >
        <span aria-hidden="true" className="cr-corner cr-tl" />
        <span aria-hidden="true" className="cr-corner cr-tr" />
        <span aria-hidden="true" className="cr-corner cr-bl" />
        <span aria-hidden="true" className="cr-corner cr-br" />
        <span aria-live="polite" className="cr-label block text-[10px] tracking-[0.12em] whitespace-nowrap">{label}</span>
      </button>
    </div>
  );
}
