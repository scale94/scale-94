# Ledger Vein Visuals (river veins · piece 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the existing rivers, an active vein shows unmistakable downstream motion that visibly reaches the sea, the map is a clean hairline network at rest, and the ocean plume shows which way its water moves.

**Architecture:** A new vein layer draws every river course as a screen-space ribbon (triangle strip built on the CPU on resize/state change), with colour = the exact kinetics at each point and a wall-clock luminance carrier in the fragment shader for the active river only. Crest arrivals at the mouth drive a screen-space bloom and a mean-preserving modulation of that river's ocean source (row-band writes, as the ghost already does). The ocean composite gains two-phase flow-texture advection through the existing velocity field. Pure modules hold every number and rule; GL modules only rasterise.

**Tech Stack:** WebGL2 (shared harness, `buildProgram`), GLSL ES 3.00, Vitest, headless Chrome via `scripts/cdp.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-08-ledger-river-veins-design.md` §2 (and the delivery order: piece 2 = "Visual proof on the existing 9 rivers … Author look gate").

## Step 0 — done before this plan (evidence)

`node scripts/ledgerTabShots.mjs` on main's code (2026-12-09):
- Hypothesis (a) CONFIRMED: the Danube renders as one continuous green line; two Mississippi frames 79 ms apart are pixel-identical. Evenly spaced parcels read as a static stroke.
- Hypothesis (b) CONFIRMED: every plume is a uniform green field (nitrate, 60-day e-fold) with no internal structure or direction; heat crimson survives only at a few mouths.

## Global Constraints

- The 2026-09-30 ruling stands: parcels move at ≥ 6 s per course (`MIN_CYCLE_S`), colour exact. The pulse is a separate display layer and the HUD legend says so.
- Colour along a vein is the exact kinetics (`riverState`) at that point; only luminance animates.
- Every animation runs on wall time (seconds from the frame's `now`), never counted frames (360 Hz panel and phone must match).
- Reduced motion: no carrier, no bloom, no flow animation, no source modulation; the static ribbon and a static flow texture remain.
- Ocean mass is not invented: the mouth modulation is mean-preserving over a pulse cycle.
- The default nitrate exposure is NOT changed in this piece (spec: only with the author). Flow texture is how the plume gains structure.
- Hidden-pane frames prove nothing about motion: visual checks use headless capture (`scripts/cdp.mjs`) or a visible pane.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push.
- After a full `npx vitest run`, restore the six line-ending-only `.snap` rewrites (`git checkout --` them); never commit them.

## Review Focus

1. **A visitor with many archived verdicts** (30+ straight-line courses): rest state must stay a quiet hairline network, frame time must not regress. → Task 2 geometry-size test; Task 7 frame-time capture.
2. **A course too short to show a pulse** (Bistricë ≈ 10 km ≈ 1 px): no NaN, no strobe; the vein stays a dot with a bloom. → Task 1 wavelength clamp test, Task 2 degenerate-course test.
3. **A course crossing the date line** (user site in the Pacific): `prepareRiver` already refuses it; the vein layer must skip it the same way. → Task 2 test.
4. **Resize / DPR change / context loss** mid-pulse: geometry rebuilds at the new size; no stale buffer. → Task 4 wiring test on the rebuild key.
5. **Reduced motion toggled while a vein is active**: the carrier stops on the next frame, nothing left modulating the source. → Task 4 and Task 6 tests.

---

### Task 1: Pulse maths (pure)

**Files:**
- Create: `src/terminal/ledger/ocean/veinPulse.js`
- Test: `src/terminal/ledger/ocean/__tests__/veinPulse.test.js`

**Interfaces — Produces:**
- `PULSE = { hz: 1.6, amp: 0.85, base: 0.35, tail: 6, lambdaFrac: 0.25, lambdaMinPx: 18, lambdaMaxPx: 48 }`, `PULSE_VETO = { hz: 2.4, amp: 1.0, base: 0.45, tint: [1, 0.09, 0.2], tintMix: 0.6 }`, `MOUTH = { envelope: 4, gainAmp: 0.6, bloomPx: [6, 22] }` (starting values, tuned at the look gate).
- `wavelengthPx(coursePx): number` = clamp(coursePx · lambdaFrac, min, max).
- `pulseAt(x, aaFrac): number` — x ∈ [0,1) distance behind the crest as a fraction of λ; `smoothstep(0, aaFrac, x) · exp(−tail·x)`; head bright, tail fading upstream.
- `crestOffset(tSec, hz): number` = fract(hz · tSec) — the carrier phase the shader uses (`x = fract(crestOffset − sPx/λ)`).
- `mouthPhase(tSec, hz, coursePx, lambdaPx): number` = fract(hz·tSec − coursePx/λ) — 0 at a crest's arrival.
- `mouthEnvelope(phase): number` = exp(−envelope · phase).
- `mouthGain(phase): number` = 1 + gainAmp · (mouthEnvelope(phase) − meanEnvelope), meanEnvelope = (1 − e^−envelope)/envelope.

- [ ] **Step 1: Write the failing tests**: `wavelengthPx(10) === 18`, `wavelengthPx(1000) === 48`, `wavelengthPx(120) === 30`; `pulseAt(0.0005, 0.05) < 0.02` (AA head), `pulseAt(0.06, 0.05) > pulseAt(0.5, 0.05)` and `pulseAt(0.99, 0.05) < 0.01` (tail); `crestOffset(10, 1.6)` ≈ 0 (within 1e-9) and `crestOffset(0.3125, 1.6)` ≈ 0.5; `mouthPhase` is 0 when `hz·t = coursePx/λ`; the mean of `mouthGain` over 1000 evenly spaced phases is 1 ± 1e-3 and its minimum is ≥ 0.
- [ ] **Step 2: Run** `npx vitest run src/terminal/ledger/ocean/__tests__/veinPulse.test.js` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ledger): vein pulse maths — wall-clock carrier, mouth envelope, mean-preserving gain`

---

### Task 2: Vein geometry and states (pure)

**Files:**
- Create: `src/terminal/ledger/ocean/veinGeometry.js`
- Test: `src/terminal/ledger/ocean/__tests__/veinGeometry.test.js`

**Interfaces:**
- Consumes: `prepareRiver` output (`{ id, course, cum, courseKm, travelDays, kernel, hyd, sat, alpha }`), `riverState`, `particleColor` (riverStage.js), `wavelengthPx` (Task 1).
- Produces:
  - `VEIN_STATE = { rest: { corePx: 1, haloPx: 0, alpha: 0.35, tint: 'neutral' }, hover: { corePx: 1.5, haloPx: 3, alpha: 0.55 }, active: { corePx: null /* from discharge */, haloPx: null, alpha: 1 } }` and `NEUTRAL_RGB = [0.36, 0.42, 0.45]`.
  - `activeCorePx(dischargeM3s)` = clamp(1.5 + 0.5·log10(Q/100), 1.5, 3.5); halo = 3 × core.
  - `FLOATS_PER_VEIN_VERTEX = 9` — clip x, clip y, r, g, b, a, sPx (arc length in device px from the course start), side (−1 | +1), lambdaPx.
  - `buildVeins(rivers, { width, height, dpr, states /* Map id → 'rest'|'hover'|'active' */, dischargeOf /* id → m³/s */ }): { data: Float32Array, ranges: [{ id, first, count, state, coursePx, lambdaPx, mouthPx: [x, y] }] }` — resample each course in screen px at ≤ 3 device px steps; colour at each sample = `particleColor(riverState(kernel, tAt(s), hyd), sat, alpha)` (rest: NEUTRAL_RGB at rest alpha); extrude ±(core+halo)/2 along the per-sample normal (average of adjacent segment normals); triangle strip per river.
  - `nearestVein(ranges, data, xPx, yPx, maxPx = 6): { id, sFrac } | null`.

- [ ] **Step 1: Write the failing tests**: a 2-point straight course 300 device px long gives ≥ 100 samples, `sPx` monotone from 0 to ~300, `side` alternates −1/+1, strip width equals core+halo for its state; rest vertices carry NEUTRAL_RGB at alpha 0.35; active vertices carry the kinetics colour of `riverState` at that point (compare first and last sample to `particleColor` directly); a date-line course (|Δlon| > 180) yields no range; a 1-px course yields one range with ≥ 2 vertices and finite values; 40 rivers × 300 px stays under 200 k floats; `nearestVein` returns the right id and `sFrac` ≈ 0.5 for a point 3 px off the midpoint, and null 10 px off; `activeCorePx(100) === 1.5`, `activeCorePx(16570)` ≈ 2.61.
- [ ] **Step 2: Run** `npx vitest run src/terminal/ledger/ocean/__tests__/veinGeometry.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ledger): vein ribbon geometry, states and hit test`

---

### Task 3: Vein GL layer

**Files:**
- Create: `src/terminal/ledger/ocean/gpu/veinShaders.js` (no imports, like particleShaders.js)
- Create: `src/terminal/ledger/ocean/gpu/veinLayer.js`
- Modify: `scripts/oceanShaders.mjs` (add `vein: [VEIN_VS, VEIN_FS]` to `programs`)

**Interfaces:**
- Consumes: `FLOATS_PER_VEIN_VERTEX`, `buildVeins` ranges (Task 2); `PULSE`, `PULSE_VETO` (Task 1).
- Produces: `createVeinLayer(gl)` → `{ upload(data), draw(range, { tSec, carrier: null | { hz, amp, base, tint, tintMix }, aaPx }), dispose() }`. Additive-over blend (`SRC_ALPHA, ONE`) for the halo; core alpha from the vertex. FS: `across = abs(side)` → core/halo falloff; when `carrier` is set, `x = fract(uCrest − sPx/lambdaPx)` with `uCrest = fract(hz·tSec)` and brightness `base + amp·pulse(x)` (the GLSL twin of `pulseAt`), tint mixed toward `tint` by `tintMix`.

- [ ] **Step 1: Run** `node scripts/oceanShaders.mjs` after adding the `vein` entry with empty shader strings — Expected: FAIL on `vein`.
- [ ] **Step 2: Implement** the shaders and layer.
- [ ] **Step 3: Run** `node scripts/oceanShaders.mjs` — Expected: every program `ok`, including `vein`.
- [ ] **Step 4: Commit** `feat(ledger): vein GL layer — ribbon, halo, wall-clock carrier`

---

### Task 4: Wire veins into the ocean; choose the active vein

**Files:**
- Create: `src/terminal/views/ledger/ocean/activeVein.js`
- Modify: `src/terminal/views/ledger/ocean/LedgerOcean.jsx` (props `activeSourceId`, `activeTone`; build veins on `[rivers, width, height, dpr, states]`; draw veins before parcels; parcels only for the active river; pointer hover → `nearestVein` → hover state)
- Modify: `src/terminal/views/LedgerTab.jsx` (compute and pass `activeSourceId`, `activeTone`)
- Modify: `src/terminal/views/ledger/ocean/hudFormat.js:38` legend line → `'RIVER PARCELS ≥ 6 S PER COURSE · SLOWED · COLOUR EXACT · PULSE SPEED DISPLAY ONLY'` (and its test)
- Test: `src/terminal/views/ledger/ocean/__tests__/activeVein.test.js`, `hudFormat.test.js`

**Interfaces:**
- Produces: `activeVeinFor({ draft, presets, sealedVerdict, latestVerdict }): { id: string|null, tone: 'normal'|'veto' }`:
  - a draft whose lat/lon equal a preset's → `preset:<key>` (its real course), tone normal;
  - another valid draft → `'ghost'`;
  - else the sealed (or latest) verdict → its `hash`, tone `veto` when status is `REJECTED` or `EMERGENCY_VETO`;
  - else `{ id: null }`.
- `veinStates(rivers, { activeId, hoverId }): Map` — active > hover > rest.

- [ ] **Step 1: Write the failing tests** for `activeVeinFor` (each branch above; a draft with string coordinates `'48.31'` still matches the Danube preset; a NaN draft → not ghost) and `veinStates`, and update the hudFormat legend test.
- [ ] **Step 2: Run** `npx vitest run src/terminal/views/ledger/ocean` — Expected: FAIL.
- [ ] **Step 3: Implement** `activeVein.js`, the legend line, and the LedgerOcean/LedgerTab wiring. Reduced motion → `carrier: null`. Geometry rebuild key includes canvas backing size, so resize/DPR/context-restore rebuild it.
- [ ] **Step 4: Run** `npx vitest run src/terminal/views/ledger src/terminal/ledger` and `node scripts/oceanShaders.mjs` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ledger): active vein pulses downstream; rest is a hairline network`

---

### Task 5: Mouth bloom

**Files:**
- Modify: `src/terminal/views/ledger/ocean/LedgerOcean.jsx` (draw one bloom point at the active range's `mouthPx` through the particle layer, size/alpha from `mouthEnvelope(mouthPhase(...))`)
- Modify: `src/terminal/ledger/ocean/veinPulse.js` (add `bloomAt(phase): { sizePx, alpha }` using `MOUTH.bloomPx`)
- Test: `veinPulse.test.js` (extend)

- [ ] **Step 1: Write the failing test**: `bloomAt(0)` = `{ sizePx: 22, alpha: 1 }`; `bloomAt(0.5).sizePx` between 6 and 22 and alpha < 0.2; monotone in phase.
- [ ] **Step 2: Run** — Expected: FAIL. **Step 3: Implement** (reduced motion: no bloom). **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(ledger): the mouth blooms as each pulse reaches the sea`

---

### Task 6: Plume breathes with the pulse (mean-preserving)

**Files:**
- Modify: `src/terminal/ledger/ocean/gpu/gpuData.js` (export `scaledSource(source, k)` — same cells, each contribution × k)
- Modify: `src/terminal/views/ledger/ocean/LedgerOcean.jsx` (every ≥ 100 ms of wall time, rewrite the active source's row bands with `extra = [ghost?, scaledSource(active, mouthGain(phase) − 1)]`; on deactivation or reduced motion, rewrite once with gain 0)
- Test: `src/terminal/ledger/ocean/__tests__/gpuData.test.js` (extend or create)

- [ ] **Step 1: Write the failing tests**: `scaledSource(src, 0.5)` halves every cell contribution and keeps cells/ids; `scaledSource(src, 0)` contributes nothing to `packSourceRows`; rows packed with `scaledSource(src, −0.2)` over a base containing `src` equal 0.8 × that source in its cells (never negative).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run src/terminal/ledger` — PASS.
- [ ] **Step 5: Commit** `feat(ledger): the active river's plume breathes with its pulse, load conserved`

---

### Task 7: Ocean flow texture

**Files:**
- Modify: `src/terminal/ledger/ocean/gpu/shaders.js` (`COMPOSITE_FS`: uniforms `uFlowPhase` (vec2: the two phases), `uFlowGain`, `uFlowScale`; value noise sampled at `p − vel_cells · phase_i · uFlowSpanDays`, two phases crossfaded by `w_i = 1 − |2·phase_i − 1|`; emission × `(1 − uFlowGain + uFlowGain · flow)` — only the biology and heat emission, never land/coast/base; add the names to `COMPOSITE_UNIFORMS`)
- Modify: `src/terminal/ledger/ocean/gpu/palette.js` (`OCEAN_FLOW = { spanDays: 12, gain: 0.55, scale: 0.35 }`)
- Create: `src/terminal/ledger/ocean/flowPhase.js` — `flowPhases(displayDays, spanDays): [a, b]` (b = a + 0.5, both fract)
- Modify: `LedgerOcean.jsx` `paint` (set the uniforms; reduced motion → phases fixed at [0, 0.5])
- Test: `src/terminal/ledger/ocean/__tests__/flowPhase.test.js`

- [ ] **Step 1: Write the failing test**: `flowPhases(0, 12)` = `[0, 0.5]`; `flowPhases(6, 12)` = `[0.5, 0]`; both always in [0, 1).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement**, then `node scripts/oceanShaders.mjs` — all `ok`. **Step 4: Run** `npx vitest run src/terminal/ledger` — PASS.
- [ ] **Step 5: Commit** `feat(ledger): plumes show their current — two-phase flow texture`

---

### Task 8: Motion capture, frame time, author look gate

**Files:**
- Create: `scripts/veinMotion.mjs` — headless (cdp.mjs), desktop 1440×1000 @1x and phone 390×844 @3x: open /LEDGER, click the DANUBE preset, capture the Danube zoom 8 times at 125 ms; click NORTH KOREA, RUN AUDIT, capture the veto vein 8 times at 125 ms; full hero once; write a contact sheet per sequence (`_png.mjs`); print mean frame time over 5 s at rest and with the active vein (`artFrameTime.mjs` method).

- [ ] **Step 1:** `node scripts/veinMotion.mjs <scratch>/after` and `node scripts/ledgerTabShots.mjs <scratch>/after-tab`. Expected: frames differ along the active vein (crest visibly advances between frames); rest rivers are hairlines; plumes show streak texture; frame time with the active vein within 10 % of rest.
- [ ] **Step 2:** Look at the sheets yourself first. Fix anything plainly broken (TDD for logic, re-capture for looks).
- [ ] **Step 3:** Full suite + lint + `node scripts/oceanShaders.mjs`. Restore the `.snap` line-ending rewrites.
- [ ] **Step 4: Author look gate.** Show the author the before/after contact sheets and the live pane (visible, not hidden). Tune `PULSE`, `PULSE_VETO`, `MOUTH`, `VEIN_STATE`, `OCEAN_FLOW` by eye with them; each ruling recorded in the ledger. Nitrate exposure is raised as a question here, not changed.
- [ ] **Step 5: Commit** `chore(ledger): vein motion capture script` and any tuned constants.
