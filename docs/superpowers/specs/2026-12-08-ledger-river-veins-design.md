# /LEDGER river veins — design

Date: 2026-12-08 · Status: APPROVED by the author 2026-12-08 · Builds on
`2026-09-29-ledger-ocean-advection-design.md` and
`2026-09-30-ledger-river-catalog-catchments-design.md`.

## Intent

Make /LEDGER read as a living planetary watershed monitor: tracing pollution
"like a doctor tracing a vein". The visitor follows a real river from headwater
to sea, watches its water degrade past cities and industry, sees that water
visibly travel downstream and feed the coastal plume, and gets a verdict the
River Sovereign signs with a real key.

## Goals

- ~40–50 major world rivers as ordered headwater→mouth polylines, lazy-loaded,
  small bundle.
- Scrubbing along a river is the hero interaction; the five readouts (DO, BOD,
  nitrate, thermal delta, flow) follow the river's modelled profile at that point.
- Downstream motion is unmistakable to the eye, and the mouth visibly feeds the
  ocean plume.
- Verdicts carry a real, verifiable post-quantum signature.

## Non-goals

- Surveyed hydrology. Courses are simplified Natural Earth centerlines; the
  profile is a model, not a measurement.
- Real-time global monitoring. Live pulls are an optional overlay.
- A new ocean simulation. The existing WebGL2 advection stays as it is.

## Anti-goals (failure even if it works)

- Hand-authored "realistic" numbers presented as data. Every value is
  MODELLED, MEASURED (with date + source) or USER, and every input to the model
  carries a source note or the literal UNVERIFIED (project rule since 2026-09-29).
- Motion that is technically present but reads as frozen.
- A signature that cannot be verified later (the `tesseract_vault.rs` demo
  regenerates its key every run, so it cannot be the signer).
- A map that is busy at rest. Idle rivers are hairlines.
- Breaking the app when USGS or EEA is down or changes its API.

## Constraints found in the code

- River machinery exists: `ocean/riverCourses.js` (9 preset courses, discharge,
  Manning), `ocean/riverCatalog.js` (13 mouth-only rivers),
  `ocean/catchments.js` (inland site → outfall), `ocean/riverStage.js` (256
  Lagrangian parcels per river, colour = exact kinetics at travel time),
  `ocean/kinetics.js` (Streeter–Phelps style decay/reaeration),
  `ocean/sources.js` (dimensioned injection into the ocean).
- `MIN_CYCLE_S = 6` (riverStage.js) is the author's 2026-09-30 ruling: parcels
  take at least 6 s per course. It stays; the new pulse is a separate,
  labelled display layer (§2).
- `hashVerdict` (verdictModel.js:154) passes `Object.keys(verdict).sort()` as
  the `JSON.stringify` replacer. A replacer array filters keys at every depth,
  so `coordinates`, `input` and `audit` serialise as `{}`: the hash does not
  bind the readings. Must be fixed before anything is signed.
- The verdict kernel's `flow` range is 0–100 m³/s and the presets are
  narrative-tuned kernel inputs. Real discharge (Mississippi 16,570 m³/s) needs
  an explicit mapping into kernel inputs (§1.4).
- Signing infrastructure exists: `lib/identityVault.js` (per-visitor ML-KEM-768
  + ML-DSA-65 identity, sk wrapped by a non-extractable key in IndexedDB),
  `lib/signDossier.js` / `lib/verifyDossier.js`, wasm `mldsa65_sign/verify`.
- New network hosts need a `vercel.json` CSP entry.
- USGS is retiring the legacy NWIS web services `fetchUSGS` calls; the builder
  checks the current status before relying on it.

## Approaches considered (profile computation)

- **A. Runtime only.** Ship rivers + point sources + anchors; the browser runs
  kinetics.js node to node on scrub. One model, instant edits, but nothing pins
  the output against silent drift.
- **B. Build-time precomputed profiles.** Frozen and reviewable, but the model
  lives twice (build script + the runtime ocean/parcel code) and will drift.
- **C. A plus a pinned snapshot test — CHOSEN by the author 2026-12-08.**
  Runtime computation; a parity test snapshots every river's profile at fixed
  km stations so any model or data change is a reviewable diff. Matches the
  project's existing `*.parity.test.js` practice.

## Author decisions

- 2026-12-08: downstream profiles are **modelled from curated point sources and
  labelled MODELLED**; measured stations are anchors on top.
- 2026-12-08: approach **C**.
- 2026-12-08: verdicts are signed with the **visitor's own key** (§4).
- 2026-12-08: visitor = Witness / Notary; label "Ledger fletch · TESSERACT ML-DSA-65"; doc APPROVED.

## 1. Data

### 1.1 Schema (new module `ledger/rivers/`)

```
River {
  id, basinId, label,
  course: [[lon, lat], …]      // headwater → mouth, simplified
  mouth: [lon, lat]            // feeds sources.js exactly like today's outfall
  dischargeM3s,                // at the mouth
  manning: { n, R, S },
  headwater: { temp, do, bod, nitrate, dt },
  sources: { <field>: note | 'UNVERIFIED' },
}
PointSource {
  id, riverId, km,             // arc length from headwater, on the course
  kind: 'city' | 'industry' | 'agriculture' | 'dam' | 'tributary' | 'mining',
  load: { bodKgD?, nitrateKgD?, heatMW?, flowM3s?, tribQuality? },
  label, sources: { … },
}
Anchor { riverId, km, measured: { do?, bod?, nitrate?, temp?, flow? },
         date, station, source }
```

Derived at load: `cumKm`, `courseKm`, per-river profile (§1.3).

### 1.2 Geometry pipeline (build-time script, committed output)

Natural Earth 1:50m `rivers_lake_centerlines` (public domain). A script under
`scripts/` stitches each river's segments into one ordered headwater→mouth
line, simplifies (Douglas–Peucker, ~60–150 points), rounds to 3 decimals and
writes `ledger/rivers/courses.json`. Budget: ≤ 30 KB gzipped for 50 rivers,
loaded with the /LEDGER chunk. The 9 preset rivers and 13 catalog rivers move
into this schema; `RIVERS`/`CATALOG` remain as adapters until callers migrate.
River selection list (which 40–50) is drafted by the builder and confirmed by
the author.

### 1.3 Profile model (runtime, `ledger/rivers/profile.js`)

Walk the course headwater→mouth. Between nodes, advance the existing kinetics
(`riverState`) over travel time `Δkm / velocity` (Manning). At each point
source, mix by mass balance: a load adds `L_kgD / (86.4 · Q)` mg/L (Q in
m³/s); a tributary mixes `C' = (C·Q + C_t·Q_t) / (Q + Q_t)` and adds its flow;
a heat source adds `ΔT = P / (ρ c_p Q)`. Flow grows linearly with km from a headwater fraction to
`dischargeM3s` unless tributaries carry it explicitly (builder's call, noted
in the legend). Output: `profileAt(riverId, km)` and a sampled array for the
vein strip. Pure, no GL, no React.

Loads:
- Cities: population × per-capita BOD and N loads (cited textbook values) ×
  country untreated-sewage fraction (cited source). Each input sourced or
  UNVERIFIED.
- Industry: E-PRTR (EU) / TRI (US) reported loads where the facility is listed;
  elsewhere the site is shown with load UNVERIFIED and contributes nothing
  numeric.
- Anchors never feed the model; they are drawn beside it.

### 1.4 Kernel mapping

The verdict kernel keeps its 7 inputs. A single documented function maps the
profile at km to kernel input: DO, BOD, nitrate, temp, dt pass through
(clamped to PARAM_RANGES); `flow` uses a stated log mapping of discharge into
0–100; `epi` keeps its current preset/default derivation. The mapping is
shown in the HUD legend. Existing presets keep their tuned values.

### 1.5 Live data

- Build-time snapshot script pulls USGS/EEA station values near each anchor
  into committed JSON with `retrievedAt`.
- Runtime "PULL LIVE" at the scrubbed point (US/EU only) calls the existing
  `fetchUSGS`/`fetchEEA` with a timeout; failure falls back to the snapshot and
  says so. Results render as MEASURED anchors, never overwrite the model.

### 1.6 Snapshot test

`rivers/__tests__/profile.parity.test.js` snapshots each river's profile at
every 25 km and at every point source. Plus invariants: course ordered
headwater→mouth (last point within snap reach of an ocean basin ≥ 40 cells),
every numeric field has a source note, point-source km within the course.

## 2. Visuals

Step 0 before any tuning: screenshot the current render in motion. The
"static green sludge" explanation below is a hypothesis.

Hypotheses: (a) evenly spaced parcels form a uniform line, so the eye sees no
motion; (b) nitrate (60-day e-fold) dominates the plume colour long after heat
and BOD decay, so the ocean reads as uniform green.

### 2.1 Vein ribbon

Replace points with a screen-space ribbon per river (triangle strip, width in
CSS px). States:
- Rest: 1 px, low alpha, neutral tint; no animation.
- Hover: 1.5 px, profile colour at low alpha.
- Selected: core + additive glow halo; width ∝ log(discharge); all other
  rivers dim further; point sources drawn as perpendicular ticks where the
  colour steps (reuse `courseTick`).

### 2.2 Downstream pulse (colour and motion separated)

Colour along the ribbon = the profile at that km (static per position, exact).
Motion = a luminance carrier travelling downstream: `I(s,t) = base + amp ·
pulse(s/λ − t·f)`, wavelength λ a fixed fraction of the on-screen course,
temporal frequency at any point 1–3 Hz. `t` is wall time from the existing
clock, never frame-counted (360 Hz panel and phone must match). Pulse speed is display-only and the
legend says so (`MIN_CYCLE_S` ruling stays for the parcels). Starting values
are tuned by eye with the author; reduced motion = no carrier, static ribbon.

### 2.3 Mouth handoff

Each crest reaching the mouth raises that river's ocean source amplitude for a
short window (the source texture is already written by row bands for the
ghost; one row per river per crest). A screen-space ring blooms at `mouth`.
The plume therefore breathes in step with the pulse.

### 2.4 Ocean direction

Advect a dye/noise texture through the existing stream-function velocity
(two-phase texture advection) and modulate the composite with it so current
direction reads even where concentration is steady. Re-tune the nitrate
channel only if step 0 confirms hypothesis (b), and only with the author.

### 2.5 Audit / veto moment

On REJECTED / EMERGENCY_VETO the selected vein's carrier switches to the veto
palette and amplitude; existing seal flare (`sealHash`) runs over the course.

## 3. UX

- River list replaces the preset row (search + basin grouping); presets
  remain as entries.
- Map: click selects a river; drag scrubs, pointer projected to nearest arc
  length on the selected course in screen space.
- Vein strip under the map: km on x, DO/BOD/nitrate/ΔT curves, point-source
  ticks, anchor diamonds. Map scrub and strip scrub are linked both ways. On
  phones the strip is the primary control.
- Readout panel: five values at the cursor, each tagged MODELLED / MEASURED
  (date) / USER.
- "AUDIT HERE" fills the existing SubmissionForm (lat/lon/7 params) from the
  kernel mapping (§1.4); the cascade, kernel and VerdictCard are unchanged.
- "Sovereign Coordinate Override" collapsible holds manual lat/lon,
  CoordinatePicker, PULL PRIOR ENTRY, PULL USGS, PULL EEA exactly as today.
  Those sites keep draining via catchments.js.

## 4. Signing

Pipeline: `createVerdict` → `canonicalVerdict` (sorted keys at every depth,
fixed number formatting) → SHA-256 → `signVerdict` (modelled on `signDossier`:
ML-DSA-65 over `'scale94 ledger verdict v1\n' ‖ payload` with the visitor's
identityVault key) → `storeVerdict` stores `{ …verdict, hash, hashV: 2,
payload, signature: { state, sig, pk, fp } }`.

- All verdicts are signed (builder/design call, see below); REJECTED and
  EMERGENCY_VETO get the visible ceremony.
- Wasm unavailable / vault failure → stored as UNSIGNED with a reason, never
  blocks the verdict (same contract as signDossier).
- Old records keep their old hash (keyPath) and show `hashV: 1 · UNSIGNED`;
  nothing is rewritten (store is append-only).
- VerdictCard: fingerprint, VERIFY button (re-hash + `mldsa65_verify`).
  Exports (JSON-LD, PDF, embed) carry payload + signature + pk.
- Label: "Ledger fletch · TESSERACT ML-DSA-65" — `tesseract_vault.rs` is
  credited, but its demo ML-DSA-87 is not the signer.

### Who holds the signing key — RULED 2026-12-08: the visitor's own key

The verdict is signed with the visitor's identityVault ML-DSA-65 key — the
same per-visitor identity /SCENT and the cryptography IdentityPanel use. No
server, no Sovereign secret, nothing leaves the browser.

Framing (author, 2026-12-08): **the River Sovereign issues the ruling; the
visitor's key signs as the Witness / Notary.** Tracing a polluted vein and
triggering a veto is a cryptographic attestation that you saw the ledger —
nobody looks away anonymously. Card and export label: **"Ledger fletch ·
TESSERACT ML-DSA-65"** (author's wordplay on *fletschen*, pollution baring its
teeth — keep the spelling). Card copy names the witness by fingerprint
(e.g. "WITNESSED BY <fingerprint>") and never implies the Sovereign signed.
Precision note: the witness is pseudonymous (a persistent fingerprint, not a
name); copy must not claim real-world identity.

Design call: signing uses `getOrCreateIdentity()` (as `sealAccordForSpine`
does), so a first-time visitor's first verdict creates their identity rather
than landing UNSIGNED. Volatile identities (no IndexedDB) sign but the card
shows VOLATILE_LABEL.

## Delivery order (separate plans, one at a time)

1. Canonical hash fix + verdict signing (small, independent).
2. Visual proof on the existing 9 rivers: step 0 screenshot, ribbon, pulse,
   mouth handoff, ocean direction. Author look gate.
3. Dataset: geometry script, schema, profile model, point sources, snapshot
   test, kernel mapping.
4. Tracing UX: river list, map scrub, vein strip, override collapsible,
   PULL LIVE.

## Calls made in this design (author to check)

- Sign every verdict, not only REJECTED / EMERGENCY_VETO, so approvals are
  verifiable too.
- Pulse speed is a labelled display layer; the 6 s parcel ruling stands.
- Vein strip is the primary scrub control on phones.
- `flow` maps discharge logarithmically into 0–100; existing presets untouched.
- Natural Earth 1:50m as the geometry source.

## Left to the builder

Exact pulse shape and starting λ/f (then tuned with the author), ribbon
shader details, the stitching algorithm, the drafted river list, per-capita
load constants with citations, the tributary vs linear flow-growth choice per
river, CSP entries for any new host.
