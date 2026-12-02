// domainHueWheel.js — where each collider domain sits on the colour wheel.
//
// Hue is the ANGLE of the domain's unit feature vector in the plane of the
// first two principal components of all 81 domains (spec 2026-12-02, hue
// provenance). Pairs far apart in hue are then, on average, far apart in
// geometry, so the OKLab cross-bond blend (hueMix.js) desaturates exactly the
// near-orthogonal pairs. It is a rough cue, not a map: two components carry
// only ~37% of the variance.
//
// Pure and deterministic: no RNG, no Date, fixed iteration counts, a fixed
// sign convention for each component. The OFFLINE generator
// (scripts/gen-domain-hues.mjs) runs it once and freezes the result in
// domainHues.generated.js; nothing here runs in the browser.

const TAU = 360;
const wrap = (d) => ((d % TAU) + TAU) % TAU;

const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};

function unit(v) {
  const n = Math.sqrt(dot(v, v));
  return n > 0 ? v.map((x) => x / n) : v.slice();
}

// Leading principal direction of the rows of X by power iteration on XᵀX.
// Fixed start vector and fixed iteration count; sign fixed so the component
// sum is non-negative (ties: the first non-zero entry positive).
function leadingComponent(X, iters = 400) {
  const d = X[0].length;
  let b = unit(Array.from({ length: d }, (_, j) => 1 + ((j * 7) % 5) * 0.1));
  for (let it = 0; it < iters; it++) {
    const t = X.map((r) => dot(r, b));
    const nb = new Array(d).fill(0);
    for (let i = 0; i < X.length; i++) for (let j = 0; j < d; j++) nb[j] += X[i][j] * t[i];
    b = unit(nb);
  }
  const sum = b.reduce((s, x) => s + x, 0);
  const flip = sum < 0 || (sum === 0 && (b.find((x) => x !== 0) ?? 1) < 0);
  return flip ? b.map((x) => -x) : b;
}

// vectors: one feature vector per domain, index = domain id.
// Returns the raw (un-relaxed) angle in degrees [0,360) per domain.
export function pcaAngles(vectors) {
  const V = vectors.map(unit);
  const n = V.length;
  const d = V[0].length;
  const mean = new Array(d).fill(0);
  for (const v of V) for (let j = 0; j < d; j++) mean[j] += v[j] / n;
  const X = V.map((v) => v.map((x, j) => x - mean[j]));
  const p1 = leadingComponent(X);
  const X2 = X.map((r) => {
    const t = dot(r, p1);
    return r.map((x, j) => x - t * p1[j]);
  });
  const p2 = leadingComponent(X2);
  return X.map((r) => wrap((Math.atan2(dot(r, p2), dot(r, p1)) * 180) / Math.PI));
}

// Push neighbours apart on the circle until every adjacent gap is >= guardDeg.
// Order is the angle order, ties broken by domain id, so shared-node domains
// (identical vectors, identical angle) stay together, in id order. The
// relaxation moves each side of a too-small gap by half the deficit; it is
// deterministic and converges because n * guardDeg < 360.
export function relaxGuard(angles, guardDeg) {
  const n = angles.length;
  if (n * guardDeg >= TAU) throw new RangeError('guard band does not fit on the wheel');
  const order = angles.map((a, id) => ({ a, id })).sort((p, q) => p.a - q.a || p.id - q.id);
  const pos = order.map((o) => o.a);
  for (let pass = 0; pass < 20000; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      let gap = pos[j] - pos[i];
      if (j === 0) gap += TAU;
      if (gap < guardDeg - 1e-9) {
        const push = (guardDeg - gap) / 2;
        pos[i] -= push;
        pos[j] += push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const out = new Array(n);
  order.forEach((o, k) => { out[o.id] = wrap(pos[k]); });
  return out;
}

export function buildDomainHues(vectors, { guardDeg = 2.5, decimals = 4 } = {}) {
  const k = 10 ** decimals;
  return relaxGuard(pcaAngles(vectors), guardDeg).map((a) => Math.round(wrap(a) * k) / k);
}
