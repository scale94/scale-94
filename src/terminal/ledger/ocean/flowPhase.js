// flowPhase.js — the two phases of the composite's flow texture (river veins
// spec §2.4). The texture is noise advected by the climatological current over
// at most `spanDays`; two copies half a cycle apart crossfade so it never
// stretches without bound. Driven by display days, so it moves with the sim
// clock (and holds when the clock is held).

const fract = (x) => { const f = x - Math.floor(x); return f >= 1 ? 0 : f; };

export function flowPhases(displayDays, spanDays) {
  const a = fract(displayDays / spanDays);
  return [a, fract(a + 0.5)];
}
