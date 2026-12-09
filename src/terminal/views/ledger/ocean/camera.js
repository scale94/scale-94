// camera.js — the Ledger map's view (author ruling 2026-12-09: frame the lit
// river's basin). Pure. A view is { cx, cy, span }: its centre in degrees and
// its width in degrees of longitude; the hero is 2:1, so it spans span / 2 of
// latitude. WORLD_VIEW is the full equirectangular map every layer used to
// draw, so at WORLD_VIEW every projection here equals the old one exactly.

export const WORLD_VIEW = Object.freeze({ cx: 0, cy: 0, span: 360 });
export const FRAME_MS = 600;          // the ease between views, wall clock
export const MIN_SPAN_DEG = 8;        // zoom floor for a river of some length: the ocean grid is 0.7°/cell
export const SHORT_SPAN_DEG = 3;      // floor for a short river (author ruling 2026-12-09): its line is vector, only the plume cells coarsen
export const SHORT_FLOOR_PER_DEG = 4; // the floor is 4× the course's own extent, between those two
export const PLUME_PAD_DEG = 1.5;     // room kept around the mouth for the head of its plume …
export const PLUME_PAD_PER_DECADE = 0.75; // … plus this per decade of discharge above 100 m³/s (the course leads the frame)
export const FRAME_MARGIN = 0.12;     // of the framed box, on each side

const ASPECT = 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const spanLat = (v) => v.span / ASPECT;

/** Keep a view on the map: span in [MIN_SPAN_DEG, 360], latitude inside ±90°, longitude wraps at 360° only. */
export function clampView({ cx, cy, span }, floor = MIN_SPAN_DEG) {
  const s = clamp(span, floor, 360);
  const halfLat = s / ASPECT / 2;
  return { cx: s >= 360 ? 0 : clamp(cx, -180 + s / 2, 180 - s / 2), cy: clamp(cy, -90 + halfLat, 90 - halfLat), span: s };
}

/**
 * The view that frames a river: its whole course plus a plume margin around the
 * mouth (wider for more discharge), fitted into the hero's free band — the
 * part between the top readouts and the bottom ones — so nothing crowds it.
 * safe: { top, bottom } as fractions of hero height (0 = top edge).
 */
export function basinView(course, dischargeM3s, { safe = { top: 0, bottom: 1 } } = {}) {
  if (!Array.isArray(course) || course.length === 0) return WORLD_VIEW;
  const [mx, my] = course[course.length - 1];
  const q = Number.isFinite(dischargeM3s) && dischargeM3s > 0 ? dischargeM3s : 100;
  let cx0 = mx; let cx1 = mx; let cy0 = my; let cy1 = my;
  for (const [lon, lat] of course) {
    cx0 = Math.min(cx0, lon); cx1 = Math.max(cx1, lon);
    cy0 = Math.min(cy0, lat); cy1 = Math.max(cy1, lat);
  }
  // A short river (Blue Eye, ~25 km) gets a closer floor and a plume margin
  // no wider than its own extent, so its course fills the frame.
  const extent = Math.max(cx1 - cx0, cy1 - cy0);
  const floor = clamp(extent * SHORT_FLOOR_PER_DEG, SHORT_SPAN_DEG, MIN_SPAN_DEG);
  const pad = Math.min(PLUME_PAD_DEG + PLUME_PAD_PER_DECADE * Math.max(0, Math.log10(q / 100)), Math.max(0.5, extent));
  const x0 = Math.min(cx0, mx - pad); const x1 = Math.max(cx1, mx + pad);
  const y0 = Math.min(cy0, my - pad); const y1 = Math.max(cy1, my + pad);
  const w = (x1 - x0) * (1 + 2 * FRAME_MARGIN);
  const h = (y1 - y0) * (1 + 2 * FRAME_MARGIN);
  const band = clamp(safe.bottom - safe.top, 0.25, 1);
  // The box's height must fit the band: band × span / 2 ≥ h.
  const span = clamp(Math.max(w, (h * ASPECT) / band), floor, 360);
  // Centre the box in the band: the band's middle sits (0.5 − mid) of the
  // view's height above the view's centre.
  const mid = (safe.top + safe.bottom) / 2;
  const cy = (y0 + y1) / 2 - (0.5 - mid) * (span / ASPECT);
  return clampView({ cx: (x0 + x1) / 2, cy, span }, floor);
}

/** Ease in-out (cubic), t in [0, 1]. */
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** The view at t ∈ [0, 1] between a and b: span in log space, so a zoom reads at an even pace. */
export function lerpView(a, b, t) {
  const k = clamp(t, 0, 1);
  if (k === 0) return { ...a };
  if (k === 1 || (a.cx === b.cx && a.cy === b.cy && a.span === b.span)) return { ...b };
  const span = Math.exp(Math.log(a.span) + (Math.log(b.span) - Math.log(a.span)) * k);
  return { cx: a.cx + (b.cx - a.cx) * k, cy: a.cy + (b.cy - a.cy) * k, span };
}

export const sameView = (a, b) => a.cx === b.cx && a.cy === b.cy && a.span === b.span;
export const isWorld = (v) => sameView(v, WORLD_VIEW);

/** lon/lat → css px in a w × h hero under view v. */
export function project(lon, lat, v, w, h) {
  return { x: ((lon - v.cx) / v.span + 0.5) * w, y: (0.5 - (lat - v.cy) / spanLat(v)) * h };
}

/** css px → lon/lat under view v. */
export function unproject(x, y, v, w, h) {
  return { lon: v.cx + (x / w - 0.5) * v.span, lat: v.cy + (0.5 - y / h) * spanLat(v) };
}

/** lon/lat → { left, top } percentages of the hero under view v. */
export function toPct(lon, lat, v) {
  return { left: ((lon - v.cx) / v.span + 0.5) * 100, top: (0.5 - (lat - v.cy) / spanLat(v)) * 100 };
}

/** The composite / particle uniform: centre and spans, degrees. */
export const viewVec4 = (v) => [v.cx, v.cy, v.span, spanLat(v)];

/** The svg viewBox (0..360 × 0..180 world units) that shows view v. */
export function viewBox(v) {
  return `${v.cx - v.span / 2 + 180} ${90 - v.cy - spanLat(v) / 2} ${v.span} ${spanLat(v)}`;
}
