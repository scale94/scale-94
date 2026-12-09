// OceanHud.jsx — the Ledger ocean's instrument overlay (spec §4 HUD).
// Monospace, over the canvas; pointer events only on the controls and the
// source rings. Per-frame text (clock, frame monitor) is written through the
// imperative handle, not React state, so the HUD does not re-render at the
// display rate. The probe readout is state: it changes at most at 10 Hz.

import { forwardRef, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  GHOST_DASH, GHOST_LABEL, HUD_FONT_PX, HUD_LETTER_SPACING_EM, HUD_TITLE, LEGEND_NOTES, LEGEND_SWATCHES, MODE_LABEL, PROBE_HINT, PROBE_NOTE,
  NOTES_TOGGLE_LABEL, SITES_GROUP_LABEL, formatClock, formatFrame, ghostLabelPlacement, keyStep, lonLatToPct,
  summaryLine, tooltipLines,
} from './hudFormat';
import { SEAL_FLARE_MS } from './clockEase';
import { OCEAN_ISOLATE } from '../../../ledger/ocean/gpu/palette';
import { WORLD_VIEW, viewBox } from './camera';

const INK = 'rgba(20,184,166,0.72)';
const DIM = 'rgba(20,184,166,0.42)';
const FRAME_TEXT_MS = 250;
const RING_PX = 16;
// Phone: the hit target is the drawn ring (10 px box, ring inset 1 px → 8 px
// circle), so a tap on open water a few rings away probes instead of opening
// a tooltip. Chrome's own touch adjustment can still snap a tap to a ring.
const RING_PX_COMPACT = 10;
const TIP_Z = 3;
const TIP_MARGIN_PX = 4;
// Dash-close (spec §4 Seal): while sealing, the verdict line keeps the ghost's
// dashes and a solid copy is revealed over them from the site (the flare's
// start, riverStage.writeFlare frac 0 = course[0]) to the mouth, on the
// flare's clock: SEAL_FLARE_MS, linear (LedgerOcean frac = elapsed /
// SEAL_FLARE_MS; a verdict course is one straight segment, so position is
// linear in frac too). dasharray L L with the offset L → 0 grows the dash from
// x1. The stroke is non-scaling, and Chrome dashes it in css px, so L is the
// line's on-screen length.
const SEAL_CLOSE = 'ocean-seal-close';
// Longhands, so nothing is left to shorthand defaults.
const SEAL_CLOSE_ANIMATION = {
  animationName: SEAL_CLOSE,
  animationDuration: `${SEAL_FLARE_MS}ms`,
  animationTimingFunction: 'linear',
  animationDelay: '0s',
  animationIterationCount: '1',
  animationDirection: 'normal',
  animationFillMode: 'both',
};
const sealKeyframes = (L) =>
  `@keyframes ${SEAL_CLOSE} { from { stroke-dashoffset: ${L}px; } to { stroke-dashoffset: 0px; } }`;
const TICK_PX = 7;

const controlStyle = {
  pointerEvents: 'auto',
  background: 'transparent',
  border: 'none',
  padding: 0,
  font: 'inherit',
  letterSpacing: 'inherit',
  color: 'rgba(94,234,212,0.9)',
  cursor: 'pointer',
  textDecoration: 'underline dotted',
};

function Swatch({ color, ring }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block', width: 7, height: 7, marginRight: 3, verticalAlign: 'middle',
        background: color, border: ring ? `1px solid ${ring}` : 'none',
      }}
    />
  );
}

function tooltipBox(site, compact, view) {
  const { left, top } = lonLatToPct(site.site[0], site.site[1], view);
  const box = {
    position: 'absolute',
    zIndex: TIP_Z,
    ...(left > 60 ? { right: `calc(${100 - left}% + 12px)` } : { left: `calc(${left}% + 12px)` }),
    ...(top > 60 ? { bottom: `calc(${100 - top}% + 10px)` } : { top: `calc(${top}% + 10px)` }),
    background: 'rgba(0,0,0,0.9)',
    border: `1px solid ${site.color}`,
    padding: '4px 7px',
    color: site.color,
    whiteSpace: 'nowrap',
  };
  if (!compact) return box;
  // Phone: opaque, wraps inside a max width; the layout effect in OceanHud
  // then clamps it inside the hero.
  return {
    ...box,
    background: '#000',
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
    maxWidth: `min(230px, calc(100% - ${2 * TIP_MARGIN_PX}px))`,
    boxSizing: 'border-box',
  };
}

const OceanHud = forwardRef(function OceanHud({
  compact = false,
  mode = 'live',
  reducedMotion = false,
  daysPerSecond,
  onCycleCompression,
  sites = [],
  latestHash = null,
  verdicts = [],
  sealId = null,
  width = null,   // hero css px; the ghost label uses them to stay inside and off other rings
  height = null,
  activeId = null, // the lit river: every other ring and snap line keeps OCEAN_ISOLATE.dim of its light
  view = WORLD_VIEW, // the camera (camera.js): rings, ticks and snap lines follow it
  onWorld = null,    // shown as a WORLD button while framed: back to the whole map
  onPickSite = null, // (id): a ring clicked, or activated from the keyboard
}, ref) {
  const dimFor = (id) => (activeId && id !== activeId ? OCEAN_ISOLATE.dim : 1);
  const clockRef = useRef(null);
  const frameRef = useRef(null);
  const frameAtRef = useRef(-Infinity);
  const [probe, setProbe] = useState(null);
  const [focus, setFocus] = useState(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const rootRef = useRef(null);
  const tipRef = useRef(null);
  const [rove, setRove] = useState(0);
  const ringEls = useRef([]);
  const notesId = useId();
  // Ring labels change with the sites, not with the 10 Hz probe re-render.
  const ringLabels = useMemo(() => sites.map((s) => tooltipLines(s).join(' · ')), [sites]);
  const roveIdx = Math.min(rove, Math.max(0, sites.length - 1));

  useImperativeHandle(ref, () => ({
    setFrame({ simDays, frameMs, now }) {
      const clock = formatClock(simDays);
      if (clockRef.current && clockRef.current.textContent !== clock) clockRef.current.textContent = clock;
      if (frameRef.current && now - frameAtRef.current >= FRAME_TEXT_MS) {
        frameRef.current.textContent = formatFrame(frameMs);
        frameAtRef.current = now;
      }
    },
    setProbe(text) {
      setProbe(text);
    },
    // Compact taps are resolved by distance in LedgerOcean (the rings take no
    // pointer events there): open a site's tooltip, or null to dismiss it.
    openSite(id) {
      setFocus(id);
    },
  }), []);

  const focused = sites.find((s) => s.id === focus) ?? null;
  const live = mode === 'live';
  const ringPx = compact ? RING_PX_COMPACT : RING_PX;
  // The sealing line's on-screen length (css px), or null when there is no
  // dash-close to run (no seal, reduced motion: the line is solid at once).
  const sealSite = sealId && !reducedMotion ? sites.find((s) => s.id === sealId && s.kind === 'verdict') : null;
  const sealLen = sealSite
    ? (360 / view.span) * Math.hypot(((sealSite.snap[0] - (sealSite.lineFrom ?? sealSite.site)[0]) / 360) * (width > 0 ? width : 360),
      ((sealSite.snap[1] - (sealSite.lineFrom ?? sealSite.site)[1]) / 180) * (height > 0 ? height : 180))
    : null;

  // Phone: any press dismisses an open tooltip (the page, a HUD control, the
  // ocean). A press on the ocean then reopens a ring on pointerup if it lands
  // within the tap radius (LedgerOcean), so the net effect is "elsewhere closes".
  const tipOpen = focused !== null;
  useEffect(() => {
    if (!compact || !tipOpen) return undefined;
    const close = () => setFocus(null);
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [compact, tipOpen]);

  // Phone: keep the tooltip inside the hero (TIP_MARGIN_PX from each edge).
  useLayoutEffect(() => {
    const tip = tipRef.current;
    const root = rootRef.current;
    if (!compact || !tip || !root) return;
    tip.style.transform = '';
    const t = tip.getBoundingClientRect();
    const b = root.getBoundingClientRect();
    const shift = (lo, hi, bLo, bHi) => {
      if (hi > bHi - TIP_MARGIN_PX) return Math.max(bHi - TIP_MARGIN_PX - hi, bLo + TIP_MARGIN_PX - lo);
      if (lo < bLo + TIP_MARGIN_PX) return bLo + TIP_MARGIN_PX - lo;
      return 0;
    };
    const dx = shift(t.left, t.right, b.left, b.right);
    const dy = shift(t.top, t.bottom, b.top, b.bottom);
    if (dx || dy) tip.style.transform = `translate(${dx}px, ${dy}px)`;
  }, [compact, focused]);

  return (
    <div
      ref={rootRef}
      style={{
        position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none', overflow: 'hidden', // framed: off-view rings clip
        font: `${compact ? HUD_FONT_PX.compact : HUD_FONT_PX.desktop}px monospace`,
        letterSpacing: `${HUD_LETTER_SPACING_EM}em`, lineHeight: 1.5, color: INK,
      }}
    >
      {sealLen !== null && <style>{sealKeyframes(sealLen)}</style>}
      <svg
        aria-hidden="true"
        viewBox={viewBox(view)}
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        {sites
          .filter((s) => (s.kind === 'verdict' || s.kind === 'ghost') && Math.abs(s.snap[0] - (s.lineFrom ?? s.site)[0]) <= 180)
          .flatMap((s) => {
            const line = {
              'data-line': s.id,
              x1: (s.lineFrom ?? s.site)[0] + 180, y1: 90 - (s.lineFrom ?? s.site)[1], x2: s.snap[0] + 180, y2: 90 - s.snap[1],
              stroke: s.color, strokeOpacity: String(0.6 * dimFor(s.id)), strokeWidth: '1', vectorEffect: 'non-scaling-stroke',
              'data-sealing': s.id === sealId ? 'true' : undefined,
            };
            if (s.id === sealId && sealLen !== null) {
              return [
                <line key={`${s.id}:dash`} {...line} data-seal="dash" strokeDasharray={GHOST_DASH} />,
                <line key={`${s.id}:close`} {...line} data-seal="close" strokeDasharray={`${sealLen} ${sealLen}`}
                  style={SEAL_CLOSE_ANIMATION} />,
              ];
            }
            return [<line key={s.id} {...line} strokeDasharray={s.kind === 'ghost' ? GHOST_DASH : undefined} />];
          })}
      </svg>

      <div role="group" aria-label={SITES_GROUP_LABEL}>
        {sites.map((s, i) => {
          const { left, top } = lonLatToPct(s.site[0], s.site[1], view);
          const latest = s.id === latestHash;
          const inset = compact ? (latest ? 0 : 1) : (latest ? 2 : 4);
          // A course shorter than the drawn ring sits inside it: thin the
          // ring so the parcels and the tick read over it.
          const shortCourse = Number.isFinite(s.courseCssPx) && s.courseCssPx < ringPx - 2 * inset;
          return (
            <button
              key={s.id}
              ref={(el) => { ringEls.current[i] = el; }}
              type="button"
              data-site={s.id}
              aria-label={ringLabels[i]}
              // One tab stop for all rings (roving tabindex); arrows move between them.
              tabIndex={i === roveIdx ? 0 : -1}
              onKeyDown={(e) => {
                // Alt+Arrow is history, Ctrl+Home/End is the page: not ours.
                if (e.altKey || e.ctrlKey || e.metaKey) return;
                const next = keyStep(e.key, i, sites.length);
                if (next === null) return;
                e.preventDefault();
                setRove(next);
                ringEls.current[next]?.focus();
              }}
              onMouseEnter={() => setFocus(s.id)}
              onMouseLeave={() => setFocus((f) => (f === s.id ? null : f))}
              onFocus={() => { setFocus(s.id); setRove(i); }}
              onBlur={() => setFocus((f) => (f === s.id ? null : f))}
              // Set, never toggle: a real tap/click arrives as mouseenter →
              // focus → click, and a toggle would clear what enter just opened.
              // Dismissal: blur or mouseleave (tapping elsewhere does both).
              onClick={() => { setFocus(s.id); onPickSite?.(s.id); }}
              style={{
                position: 'absolute', left: `${left}%`, top: `${top}%`, width: ringPx, height: ringPx,
                transform: 'translate(-50%, -50%)', padding: 0, border: 'none', background: 'transparent',
                // Phone: no pointer events, so Chrome's touch adjustment has
                // nothing to snap a tap to; still focusable from the keyboard.
                cursor: 'pointer', pointerEvents: compact ? 'none' : 'auto',
              }}
            >
              <span
                style={{
                  position: 'absolute', inset, borderRadius: '50%',
                  border: `${shortCourse ? 1 : latest ? 2 : 1.5}px ${s.kind === 'ghost' ? 'dashed' : 'solid'} ${s.color}`, opacity: (s.kind === 'preset' || s.kind === 'catalog' ? 0.6 : 0.95) * dimFor(s.id),
                  transition: 'opacity 350ms linear',
                }}
              />
            </button>
          );
        })}
      </div>

      {/* After the rings, so a tick draws over the ring it sits in. Phone: no
          ticks (they merge into the rings); the ring tooltip carries DO_MIN. */}
      {!compact && sites.filter((s) => s.tick).map((s) => {
        const { left, top } = lonLatToPct(s.tick.lon, s.tick.lat, view);
        return (
          <span
            key={`tick:${s.id}`}
            data-hud="domin-tick"
            data-tick={s.id}
            aria-hidden="true"
            style={{
              position: 'absolute', left: `${left}%`, top: `${top}%`,
              width: 1, height: TICK_PX, background: s.color, opacity: 0.9 * dimFor(s.id),
              transform: `translate(-50%, -50%) rotate(${s.tick.angleDeg}deg)`, pointerEvents: 'none',
            }}
          />
        );
      })}

      {sites.filter((s) => s.kind === 'ghost').map((s) => {
        const { left, top } = lonLatToPct(s.site[0], s.site[1], view);
        // Right of the ring; on the left if it would clip at the hero's edge;
        // nudged a ring diameter off any other ring it would cover.
        const sized = width > 0 && height > 0;
        const px = (o) => { const p = lonLatToPct(o.site[0], o.site[1], view); return [(p.left / 100) * width, (p.top / 100) * height]; };
        const place = ghostLabelPlacement({
          x: sized ? (left / 100) * width : 0,
          y: sized ? (top / 100) * height : 0,
          heroWidth: sized ? width : Infinity,
          heroHeight: sized ? height : Infinity,
          ringPx,
          fontPx: compact ? HUD_FONT_PX.compact : HUD_FONT_PX.desktop,
          others: sized ? sites.filter((o) => o !== s).map(px) : [],
        });
        return (
          <span
            key="ghost-label"
            data-hud="ghost-label"
            data-side={place.side}
            aria-hidden="true"
            style={{
              position: 'absolute',
              ...(place.side === 'right'
                ? { left: `calc(${left}% + ${place.gap}px)` }
                : { right: `calc(${100 - left}% + ${place.gap - place.dx}px)` }),
              top: place.dy ? `calc(${top}% + ${place.dy}px)` : `${top}%`,
              transform: 'translateY(-50%)', color: s.color, whiteSpace: 'nowrap', pointerEvents: 'none',
            }}
          >
            {GHOST_LABEL}
          </span>
        );
      })}

      <div data-hud="top-left" style={{ position: 'absolute', left: 8, top: 6 }}>
        {onWorld && (
          <>
            <button
              type="button"
              data-hud="world"
              onClick={onWorld}
              aria-label="Show the whole world map"
              style={{ ...controlStyle, color: INK, pointerEvents: 'auto' }}
            >
              ◱ WORLD
            </button>
            {' · '}
          </>
        )}
        {live ? (
          <>
            <span ref={clockRef} data-hud="clock" />
            {reducedMotion ? (
              <span style={{ color: DIM }}> · STILL · REDUCED MOTION</span>
            ) : (
              <>
                {' · '}
                <button
                  type="button"
                  data-hud="compression"
                  onClick={onCycleCompression}
                  aria-label={`Time compression: 1 s = ${daysPerSecond} simulated days. Click to change.`}
                  style={controlStyle}
                >
                  {`1 s = ${daysPerSecond} d`}
                </button>
                {!compact && (
                  <>
                    {' · '}
                    <span ref={frameRef} data-hud="frame" style={{ color: DIM }} />
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <span data-hud="mode">{MODE_LABEL[mode]}</span>
        )}
      </div>

      {!compact && (
        <div data-hud="title" style={{ position: 'absolute', right: 8, top: 6, color: DIM, letterSpacing: '0.2em' }}>
          {HUD_TITLE}
        </div>
      )}

      <div data-hud="bottom-left" style={{ position: 'absolute', left: 8, bottom: 6, maxWidth: compact ? 'calc(100% - 16px)' : '58%' }}>
        {compact && probe ? (
          <>
            <div data-hud="probe">{probe}</div>
            <div style={{ color: DIM }}>{PROBE_NOTE}</div>
          </>
        ) : (
          <>
            {!compact && <div data-hud="summary">{summaryLine(verdicts)}</div>}
            {compact ? (
              <div data-hud="legend" style={{ color: DIM }}>
                {notesOpen && (
                  <div data-hud="notes" id={notesId} style={{ background: 'rgba(0,0,0,0.8)', padding: '2px 4px', marginBottom: 2 }}>
                    <div data-hud="summary" style={{ color: INK }}>{summaryLine(verdicts)}</div>
                    {LEGEND_NOTES.map((note) => <div key={note}>{note}</div>)}
                  </div>
                )}
                <div data-hud="legend-key" style={{ whiteSpace: 'nowrap' }}>
                  {LEGEND_SWATCHES.map((s) => (
                    <span key={s.label} style={{ marginRight: 6 }}>
                      <Swatch color={s.color} ring={s.ring} />
                      {s.label}
                    </span>
                  ))}
                  <button
                    type="button"
                    data-hud="notes-toggle"
                    aria-expanded={notesOpen}
                    aria-label={NOTES_TOGGLE_LABEL}
                    aria-controls={notesId}
                    onClick={() => setNotesOpen((o) => !o)}
                    style={{ ...controlStyle, color: INK, marginLeft: 2 }}
                  >
                    {notesOpen ? 'NOTES ▾' : 'NOTES ▸'}
                  </button>
                </div>
              </div>
            ) : (
              <div data-hud="legend" style={{ color: DIM }}>
                {LEGEND_SWATCHES.map((s) => (
                  <span key={s.label} style={{ marginRight: 8, whiteSpace: 'nowrap' }}>
                    <Swatch color={s.color} ring={s.ring} />
                    {s.label}
                  </span>
                ))}
                <div>{LEGEND_NOTES.join(' / ')}</div>
              </div>
            )}
          </>
        )}
      </div>

      {!compact && (
        <div data-hud="bottom-right" style={{ position: 'absolute', right: 8, bottom: 6, maxWidth: '40%', textAlign: 'right' }}>
          <div data-hud="probe">{probe ?? PROBE_HINT}</div>
          {probe && <div style={{ color: DIM }}>{PROBE_NOTE}</div>}
        </div>
      )}

      {/* Last in the HUD and on its own z-index: nothing draws over it. */}
      {focused && (
        <div ref={tipRef} data-hud="tooltip" role="tooltip" style={tooltipBox(focused, compact, view)}>
          {tooltipLines(focused).map((line, i) => <div key={i}>{line}</div>)}
        </div>
      )}
    </div>
  );
});

export default OceanHud;
