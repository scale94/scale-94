// A per-renderer "the planet is on screen" signal, so boot-time program warm-ups that the planet does not need can wait
// behind it. Keyed by renderer: a remounted canvas is a new context and starts unshown.
const state = new WeakMap(); // gl -> { shown, cbs: Set }
const of = (gl) => { let s = state.get(gl); if (!s) { s = { shown: false, cbs: new Set() }; state.set(gl, s); } return s; };

export function notifyPlanetShown(gl) {
  const s = of(gl);
  s.shown = true;
  const cbs = [...s.cbs];
  s.cbs.clear();
  cbs.forEach((cb) => cb());
}

// Runs cb once the planet has shown (now, if it already has). Returns an unsubscribe.
export function onPlanetShown(gl, cb) {
  const s = of(gl);
  if (s.shown) { cb(); return () => {}; }
  s.cbs.add(cb);
  return () => s.cbs.delete(cb);
}
