// veinPulse.js — the active vein's downstream carrier (river veins spec §2.2,
// §2.3). Pure. Colour along a vein is the exact kinetics; only luminance moves.
// The carrier is a DISPLAY layer on wall time (HUD: PULSE SPEED DISPLAY ONLY):
// it never changes the 6 s parcel ruling (riverStage MIN_CYCLE_S).
//
// Shape: a crest with a bright head and an exponential tail trailing upstream,
// so direction reads at a glance. x ∈ [0,1) is the distance behind the crest as
// a fraction of the wavelength. The GLSL twin lives in gpu/veinShaders.js.
// Author look gate 2026-12-09: bolder — the lit river must read as a glowing,
// pulsing artery over the coastal plume. crestWhite: how far a crest burns
// toward white on top of its kinetics colour (luminance only; hue is kept in
// the trough and the tail).

export const PULSE = Object.freeze({
  hz: 1.6, amp: 1.4, base: 0.45, tail: 6, crestWhite: 0.45,
  lambdaFrac: 0.25, lambdaMinPx: 18, lambdaMaxPx: 48,
});
export const PULSE_VETO = Object.freeze({
  hz: 2.4, amp: 1.8, base: 0.55, crestWhite: 0.6, tint: [1, 0.09, 0.2], tintMix: 0.6,
});
export const MOUTH = Object.freeze({ envelope: 4, gainAmp: 0.6, bloomPx: [6, 22] });

const fract = (x) => x - Math.floor(x);
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function wavelengthPx(coursePx) {
  return Math.min(PULSE.lambdaMaxPx, Math.max(PULSE.lambdaMinPx, coursePx * PULSE.lambdaFrac));
}

export function pulseAt(x, aaFrac, tail = PULSE.tail) {
  return smoothstep(0, aaFrac, x) * Math.exp(-tail * x);
}

/** Carrier phase on wall seconds; the shader's x = fract(crestOffset − sPx/λ). */
export function crestOffset(tSec, hz) {
  return fract(hz * tSec);
}

/** 0 when a crest reaches the mouth, rising to 1 just before the next. */
export function mouthPhase(tSec, hz, coursePx, lambdaPx) {
  return fract(hz * tSec - coursePx / lambdaPx);
}

export function mouthEnvelope(phase) {
  return Math.exp(-MOUTH.envelope * phase);
}

const MEAN_ENVELOPE = (1 - Math.exp(-MOUTH.envelope)) / MOUTH.envelope;

/** Source gain for the active river: mean 1 over a cycle (load conserved), never negative. */
export function mouthGain(phase) {
  return 1 + MOUTH.gainAmp * (mouthEnvelope(phase) - MEAN_ENVELOPE);
}

/** The mouth bloom at a mouth phase: full size and opacity as a crest arrives, decaying with the envelope. */
export function bloomAt(phase) {
  const env = mouthEnvelope(phase);
  const [lo, hi] = MOUTH.bloomPx;
  return { sizePx: lo + (hi - lo) * env, alpha: env };
}

/**
 * The carrier at arc position sPx as an opacity factor for the lit river's
 * parcels: the GLSL carrier (base + amp·pulseAt) over its ceiling (base + amp),
 * so parcels in a crest stay as the kinetics coloured them and troughs fade.
 * Without it 256 parcels on a short course read as one solid band.
 */
export function parcelCarrier(sPx, { crest, lambdaPx, base = PULSE.base, amp = PULSE.amp, tail = PULSE.tail, aaPx = 1.5 }) {
  const x = crest - sPx / lambdaPx;
  return (base + amp * pulseAt(x - Math.floor(x), aaPx / lambdaPx, tail)) / (base + amp);
}

// Bloom sizes are tuned on a 1024 css px hero; a phone hero shrinks them in
// proportion so a 22 px flash never swallows a small coastline (look gate).
const BLOOM_REF_WIDTH = 1024;
export function bloomScale(heroCssWidth) {
  return Math.min(1, Math.max(0.25, heroCssWidth / BLOOM_REF_WIDTH));
}
