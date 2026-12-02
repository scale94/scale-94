// hueMix.js — the colour a pair shares: cross-bond ribbons, the diamond shock,
// the glint, the Schlieren tint and the zone glow.
//
// The old mix averaged the two hues on the colour wheel (mixHue01). For
// near-opposite hues that is a coin flip: 0° with 179° gave green, 0° with 181°
// gave violet. Mixing the two COLOURS in OKLab instead is continuous
// everywhere, and opposite hues blend toward a desaturated neutral, which is
// what a near-orthogonal pair should look like.
//
// Pure, Node-importable. hue01ToRgb mirrors GLSL_HUE2RGB in glsl.js.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mod = (x, m) => x - m * Math.floor(x / m);

export function hue01ToRgb(h) {
  const out = [0, 0, 0];
  const base = [5, 3, 1];
  for (let i = 0; i < 3; i++) {
    const k = mod(base[i] + h * 6, 6);
    out[i] = 1 - clamp01(Math.min(k, 4 - k));
  }
  return out;
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function srgbToOklab([r, g, b]) {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function oklabToSrgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const B = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  return [toSrgb(clamp01(R)), toSrgb(clamp01(G)), toSrgb(clamp01(B))].map(clamp01);
}

// hA, hB in [0,1). Returns an sRGB triple in [0,1].
export function mixColor01(hA, hB) {
  const A = srgbToOklab(hue01ToRgb(hA));
  const B = srgbToOklab(hue01ToRgb(hB));
  return oklabToSrgb([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2]);
}

// For hsl() strings: the OKLab mix expressed as { h degrees, s 0..1 }. Callers
// keep their own lightness and scale their own saturation by s, so an
// opposite-hue pair goes muted instead of landing on an arbitrary hue (the
// (hueA + hueB) / 2 average flipped 180 degrees across the 0/360 wrap).
export function mixHsl(hDegA, hDegB) {
  const wrap = (d) => ((d % 360) + 360) % 360;
  const [r, g, b] = mixColor01(wrap(hDegA) / 360, wrap(hDegB) / 360);
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m;
  if (d < 1e-9) return { h: 0, s: 0 };
  const l = (M + m) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h6 = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: wrap(h6 * 60), s: Math.min(1, Math.max(0, s)) };
}
