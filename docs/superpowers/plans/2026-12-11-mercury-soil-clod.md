# Soil clod Implementation Plan

> **For agentic workers:** executed natively (superpowers:executing-plans); the author said "build it".

**Goal:** the earth visitor is a lumpy soil clod that sheds and bursts into simulated crumbs and dust; all visitors are 2×.

**Architecture:** `planet/clodSim.js` (pure physics, preallocated typed arrays), `planet/clodGeometry.js` + `planet/clodShader.js` (mesh and materials), `useClodField.js` (r3f wiring). The analytic rock leaves the visitor shader; `visitorSim` still decides where the clod is.

**Spec:** `docs/superpowers/specs/2026-12-11-mercury-soil-clod-design.md`

## Global Constraints

- All four visitors and their marks 2×, one knob: `VISITOR_SCALE = 2`.
- No per-frame allocation; no new dependency; reduced motion: no flying crumbs or dust.

## Review Focus

- Rapid taps: the crumb pool wraps, never grows.
- A hyper-fling changes the core radius: settled crumbs stay on the surface.
- Reduced motion switched on mid-burst: crumbs clear.
- Hard release: settled crumbs leave, none stick in the air.
- Hidden tab / long frame: no crumb tunnels through the planet.

### Task 1: 2× sizes
`visitorSim.js` (body radii, mark radii, depths, steam and plume), crater radius in `scarMap.js`. Test: `__tests__/visitorScale.test.js` pins the doubled values.

### Task 2: crumb physics
`planet/clodSim.js`: `createClod()`, `shedClod(sim, slot, pos, vel, dt, rate)`, `burstClod(sim, mode, dirWorld, vel, coreR, rate)` (`mode`: `'burst' | 'spray' | 'splash'`), `stepClod(sim, dt, ctx)` (`ctx`: `coreR, q, omega, detach`), `clearClod(sim)`. `visitorSim` impacts gain `vel`. Test: `__tests__/clodSim.test.js` covers the Review Focus and fall–bounce–settle–expire.

### Task 3: the look
`clodGeometry.js`, `clodShader.js`, `useClodField.js`; wire in `MercuryPlanet.jsx`; remove the rock from `visitorShader.js` / `visitorFrame.js` and update their tests.

### Task 4: verify
Full test run, lint, then screenshots of a burst on phone and desktop widths.
