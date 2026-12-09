// veinGeometry.js — every river course as a screen-space ribbon (river veins
// spec §2.1). Pure: the CPU builds a triangle strip per river on resize or a
// state change; veinLayer only rasterises it. The map is the full
// equirectangular world (clip = lon/180, lat/90), so lon/lat are linear in px.
//
// States: rest = a neutral 1 px hairline (the map stays clean and surgical);
// hover = the kinetics colour, faint; active = the kinetics colour, core width
// from discharge plus a halo, and the carrier (veinShaders) on top.
// Colour at each sample is the exact kinetics at that point's travel time.

import { riverState } from './kinetics';
import { particleColor } from './riverStage';
import { wavelengthPx } from './veinPulse';

export const FLOATS_PER_VEIN_VERTEX = 9; // clip x, clip y, r, g, b, a, sPx, side, lambdaPx
export const NEUTRAL_RGB = [0.36, 0.42, 0.45];
export const VEIN_STATE = Object.freeze({
  rest: { corePx: 1, haloPx: 0, alpha: 0.35, dimAlpha: 0.12 }, // dimAlpha: while another river is lit
  hover: { corePx: 1.5, haloPx: 3, alpha: 0.55 },
  active: { corePx: null, haloPx: null, alpha: 1 },
});
const STEP_PX = 3;
const DEFAULT_DISCHARGE = 1000;

export function activeCorePx(dischargeM3s) {
  const q = Number.isFinite(dischargeM3s) && dischargeM3s > 0 ? dischargeM3s : DEFAULT_DISCHARGE;
  return Math.min(5, Math.max(2.5, 2.5 + 0.75 * Math.log10(q / 100)));
}

function widths(state, discharge) {
  if (state === 'active') { const core = activeCorePx(discharge); return { core, halo: 3 * core }; }
  const s = VEIN_STATE[state] ?? VEIN_STATE.rest;
  return { core: s.corePx, halo: s.haloPx };
}

const crossesDateLine = (course) => {
  for (let p = 1; p < course.length; p++) if (Math.abs(course[p][0] - course[p - 1][0]) > 180) return true;
  return false;
};

// Course → device px points with their km arc length, under the camera view
// ({ cx, cy, span } degrees, 2:1; the full world by default).
const WORLD = { cx: 0, cy: 0, span: 360 };
function project(river, W, H, view = WORLD) {
  return river.course.map(([lon, lat], p) => ({
    x: ((lon - view.cx) / view.span + 0.5) * W, y: (0.5 - (lat - view.cy) / (view.span / 2)) * H, km: river.cum[p],
  }));
}

// Evenly spaced samples along the projected polyline, ≥ 2, ≤ STEP_PX apart.
function resample(pts) {
  const seg = [0];
  for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = seg[seg.length - 1];
  const n = Math.max(2, Math.ceil(total / STEP_PX) + 1);
  const out = [];
  let k = 1;
  for (let i = 0; i < n; i++) {
    const s = (total * i) / (n - 1);
    while (k < pts.length - 1 && seg[k] < s) k++;
    const a = pts[Math.max(0, k - 1)]; const b = pts[Math.min(pts.length - 1, k)];
    const len = seg[k] - seg[k - 1];
    const f = len > 0 ? (s - seg[k - 1]) / len : 0;
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, km: a.km + (b.km - a.km) * f, s });
  }
  return { samples: out, total };
}

function normalAt(samples, i) {
  const a = samples[Math.max(0, i - 1)]; const b = samples[Math.min(samples.length - 1, i + 1)];
  const dx = b.x - a.x; const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  return len > 0 ? [-dy / len, dx / len] : [0, -1];
}

/**
 * rivers: prepareRiver outputs. Returns { data, ranges } — one triangle strip
 * per river (pairs of vertices, side −1 then +1), and per range the draw
 * window, state, on-screen length, wavelength, core fraction and mouth px.
 */
export function buildVeins(rivers, { width, height, dpr = 1, states = new Map(), dischargeOf = () => DEFAULT_DISCHARGE, view = WORLD }) {
  const W = width * dpr; const H = height * dpr;
  const built = [];
  let floats = 0;
  for (const r of rivers) {
    if (!r || r.course.length < 2 || crossesDateLine(r.course)) continue;
    const { samples, total } = resample(project(r, W, H, view));
    built.push({ r, samples, total });
    floats += samples.length * 2 * FLOATS_PER_VEIN_VERTEX;
  }
  const data = new Float32Array(floats);
  const ranges = [];
  const col = new Float32Array(4);
  const restAlpha = [...states.values()].includes('active') ? VEIN_STATE.rest.dimAlpha : VEIN_STATE.rest.alpha;
  let v = 0;
  for (const { r, samples, total } of built) {
    const state = states.get(r.id) ?? 'rest';
    const { core, halo } = widths(state, dischargeOf(r.id));
    const half = (core + halo) * dpr / 2;
    const lambda = wavelengthPx(total);
    const alphaScale = r.alpha ?? 1;
    const first = v;
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      if (state === 'rest') {
        col.set([...NEUTRAL_RGB, restAlpha * alphaScale]);
      } else {
        const t = r.courseKm > 0 ? (p.km / r.courseKm) * r.travelDays : 0;
        particleColor(riverState(r.kernel, t, r.hyd), r.sat, alphaScale * VEIN_STATE[state].alpha, col, 0);
      }
      const [nx, ny] = normalAt(samples, i);
      for (const side of [-1, 1]) {
        const o = v * FLOATS_PER_VEIN_VERTEX;
        const x = p.x + nx * half * side; const y = p.y + ny * half * side;
        data[o] = (x / W) * 2 - 1;
        data[o + 1] = 1 - (y / H) * 2;
        data[o + 2] = col[0]; data[o + 3] = col[1]; data[o + 4] = col[2]; data[o + 5] = col[3];
        data[o + 6] = p.s;
        data[o + 7] = side;
        data[o + 8] = lambda;
        v++;
      }
    }
    const last = samples[samples.length - 1];
    ranges.push({
      id: r.id, first, count: v - first, state, coursePx: total, lambdaPx: lambda,
      coreFrac: core / (core + halo), mouthPx: [last.x, last.y],
      arcKm: Float64Array.from(samples, (p) => p.km), arcS: Float64Array.from(samples, (p) => p.s),
    });
  }
  return { data, ranges, W, H };
}

// Centre of the vertex pair at strip index i (device px).
function centre(data, i, W, H) {
  const o = i * FLOATS_PER_VEIN_VERTEX; const q = o + FLOATS_PER_VEIN_VERTEX;
  const cx = (data[o] + data[q]) / 2; const cy = (data[o + 1] + data[q + 1]) / 2;
  return [((cx + 1) / 2) * W, ((1 - cy) / 2) * H, data[o + 6]];
}

/** The vein nearest (xPx, yPx) within maxPx, with its arc fraction; null if none. Device px; `built` is buildVeins' result. */
export function nearestVein({ ranges, data, W, H }, xPx, yPx, maxPx = 6) {
  let best = null;
  for (const rg of ranges) {
    let prev = null;
    for (let i = rg.first; i < rg.first + rg.count; i += 2) {
      const c = centre(data, i, W, H);
      if (prev) {
        const dx = c[0] - prev[0]; const dy = c[1] - prev[1];
        const len2 = dx * dx + dy * dy;
        const f = len2 > 0 ? Math.min(1, Math.max(0, ((xPx - prev[0]) * dx + (yPx - prev[1]) * dy) / len2)) : 0;
        const d = Math.hypot(xPx - (prev[0] + dx * f), yPx - (prev[1] + dy * f));
        if (d <= maxPx && (!best || d < best.d)) {
          const s = prev[2] + (c[2] - prev[2]) * f;
          best = { id: rg.id, sFrac: rg.coursePx > 0 ? s / rg.coursePx : 0, d };
        }
      }
      prev = c;
    }
  }
  return best ? { id: best.id, sFrac: best.sFrac } : null;
}

/** On-screen arc px (device) at `km` along a range's course: the samples carry both, so a parcel placed by km lands on the ribbon's own crest. */
export function arcPxAt({ arcKm, arcS }, km) {
  const n = arcKm.length;
  if (km <= arcKm[0]) return arcS[0];
  if (km >= arcKm[n - 1]) return arcS[n - 1];
  let lo = 0; let hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arcKm[mid] <= km) lo = mid; else hi = mid; }
  const d = arcKm[hi] - arcKm[lo];
  return arcS[lo] + (d > 0 ? (km - arcKm[lo]) / d : 0) * (arcS[hi] - arcS[lo]);
}
