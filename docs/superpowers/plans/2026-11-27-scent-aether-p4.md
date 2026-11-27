# Scent as Aether — P4 (The Dossier) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The compiled formula leaves the site as a signed, self-contained `.html` dossier, and `/CRYPTOGRAPHY` can prove a dossier is unchanged since it was signed. Task 0 first moves `/SCENT`'s crystallize trigger into the collider's crosshair.
- Task 0: `◈ CRYSTALLIZE` condenses out of the chamber crosshair at `RESULT` and morphs in place through `SEALING…` → `✓ SEALED · FP xxxx xxxx`.
- ML-DSA-65 signs the canonical dossier payload **at ignite** (the reveal's `SIGNED` line). The artifact stores the exact signed string and the signature.
- `dossier.js` renders that payload to one HTML file: inline CSS, no JavaScript, embedded Geist, a print stylesheet. A `.md` export carries the same payload.
- `/CRYPTOGRAPHY → verify a dossier` checks the signature and renders the verified payload, never the file's HTML.

**Architecture:**
- Pure modules (no React, DOM, GL, WASM or WebCrypto): `collider/crystallizeState.js`, `scent/dossierPayload.js`, `scent/dossier.js`, `scent/dossierMarkdown.js`, `scent/dossierExtract.js`.
- Thin bridges (injected deps, never throw): `lib/signDossier.js`, `lib/dossierFonts.js`, `lib/verifyDossier.js`.
- Thin hosts: `collider/CrystallizeReticle.jsx`, `LatentCollider.jsx` (state only), `QuintessenceAltar.jsx`, `AccordReveal.jsx`, `ReliquaryView.jsx`, `views/cryptography/DossierVerifier.jsx`.
- `compileKernel` is untouched: signing happens in the altar host, after the pure compile.

**Tech Stack:** React 18 + Vite; Vitest (jsdom, fake timers); ESLint. Real WASM in Node via `tests/helpers/loadWasmNode.js` (P2). ML-DSA-65 exports `mldsa65_keygen/sign/verify` already ship (P2 gate passed).

**Spec:** `docs/superpowers/specs/2026-11-27-scent-aether-design.md` (P4 = §12 fifth bullet; §2; §3 decisions 15–18; §5.2 identity; §5.5; §6.2, §6.3, §6.8; §7.4; §8 `SIGNED`; §9; §13).

**Builds on:** the P3 ledger `.superpowers/sdd/2026-11-27-scent-aether-p3/progress.md`. The author approved the Task 4 amendment (one flash per note group) on 2026-11-27. The flash pacing ruling is closed.

## Global Constraints

- Spec §2: *Real cryptography only. Every label in every artifact names the primitive that actually ran.* Byte counts (signature, `pk`, envelope) are measured from the bytes, never constants.
- Spec decision 13: anything that reads like a lab measurement is calculated from cited data or cut. The dossier renders from the payload and never computes or invents a number.
- The dossier contains **no executable JavaScript**. The only `<script>` elements are `type="application/json"`. A `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">` sits first in `<head>`.
- Screen colours: background `#0b0b0f`; text `#d6d3d1` / `#a8a29e` / `#71717a`; layers top `#6cc6d4`, heart `#d98a46`, base `#c8a556`; gold `#fcd34d` only on the build line. **No `#fff`/`#ffffff`/`white` in the screen stylesheet.** Print is black on white.
- Fonts: Geist Sans + Geist Mono from `/fonts/Geist-Variable.woff2` and `/fonts/GeistMono-Variable.woff2`. They are fetched at export time and never imported into the bundle. Fallbacks: `system-ui, -apple-system, sans-serif` and `ui-monospace, Menlo, Consolas, monospace`. No serif.
- Safety block (§7.4): highly flammable + ethanol flash point **13 °C closed cup, PubChem CID 702 (NFPA, *Fire Protection Guide to Hazardous Materials*, 14th ed.)**, gloves, follow the working dilutions, patch-test first, keep away from eyes and children, not a cosmetic product. All of it is plain text, outside any `<details>`, and present in print.
- Export never needs the secret key, and never breaks on fonts.
- Bridges never throw to the UI. Each failure is a named state.
- Task 0 moves nothing in the page flow: the reticle is absolutely positioned inside the chamber wrapper. No GL, shader or `ColliderChamber` change, so the chamber parity snapshots stay untouched.
- Lint gate: `npm run lint` (`--max-warnings 143`) passes.
- Snapshots: never `vitest -u` except where a task names the file and the allowed-change list.
- Branch `feature/scent-aether-p4`, cut from `feature/scent-aether-p3` at `4577df8e`. Commit per task. **Never push.** The author pushes.
- Leave `.import-cache.json`, `baseline/` and `docs/superpowers/research/` untracked.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Rulings in this plan (for the author's review before execution)

**Task 0, the crosshair reticle**

0a. **The DOM draws the reticle; the GL crosshair is untouched.** A new `CrystallizeReticle.jsx` is absolutely centred in `LatentCollider`'s existing `relative` chamber wrapper, beside the idle and loading overlays. This is the crosshair's centre `c` (the canvas centre, not the mass locus). Its brackets start at the shader crosshair's reach (40 × 40 px; the arms are ±19 px) and breathe out to 184 × 36 px in 300 ms (`cubic-bezier(0.16,1,0.3,1)`). The label then unclips from the centre outward along the horizontal hairline: `clip-path: inset(0 50% 0 50%)` → `inset(0)`, 220 ms, starting 120 ms in. It mounts when `phase === 'result'`, after the third ring's emission has ended (`EMISSION_END_MS 2400` < `COLLIDE_MS 2500`), so nothing needs to be synchronised with GL. *Cost if wrong:* the hand-off from the shader crosshair is a match of position and size, not a literal morph of the same pixels.
0b. **Geometry is clear of the readouts.** The chamber is 220 px tall. The reticle spans y 92–128. NOVELTY sits at y≈40–54 and `cos(θ)` sits at the bottom 6–30 px. At 375 px the chamber is ~343 px wide, so 184 px fits with margin.
0c. **Look.** Four 1 px corner brackets, 8 px arms, no edges between them, background `rgba(6, 9, 13, 0.45)`. The colour is the scent house's fuchsia, the crosshair's own `rgb(217, 70, 239)`: brackets at 0.35 alpha and the label at 0.55 when resting. On hover and `:focus-visible`, each corner moves 2 px inward (120 ms) and the `◈` and label lift to `#f5d0fe` at 0.9. That is a pale fuchsia, never white. **Not gold:** spec §8 keeps `#fcd34d` for the compile moment, and the `◈ CRYSTALLIZE` glyph would otherwise borrow the altar's `◈ BUILD`. *Cost if wrong:* one colour token.
0d. **One state machine, two triggers.** Pure `crystallizeState.js` holds `{ status: 'ready' | 'sealing' | 'sealed' | 'unsealed', fp?, reason? }`, and `crystallizeLabel(state)` returns the label. The reticle and the bottom button render from the same state and call the same `handleCrystallize`. The labels are:
   - `ready` → `◈ CRYSTALLIZE`
   - `sealing` → `SEALING…`
   - `sealed` → `✓ SEALED · FP 63ad 5b41`, which is `formatFingerprint(fp).slice(0, 9)`, the exact format of today's `sealBadge`
   - `unsealed` → `UNSEALED — no WebCrypto` / `— kernel did not load` / `— seal failed` / `— storage unavailable`. These are short forms. The full `UNSEALED_BADGE` sentence stays on the card.
0e. **Re-crystallize lives only on the bottom button.** Once sealed or unsealed, the reticle becomes a status: `aria-disabled`, not clickable, no hover pull. The bottom button shows the shared status line, with `◈ RE-CRYSTALLIZE` beside it. Clicking `✓ SEALED` should never silently replace a real seal (spec §6.4: one accord at a time). Its glyph changes from `⚗` to `◈`, and its gold becomes the same fuchsia as 0c. *Cost if wrong:* the author wanted the reticle clickable again after sealing. That is one condition.
0f. **No double seals, no ghost cards.** Both triggers are disabled while `sealing`. Every `handleCrystallize` call takes a generation number. `handleReset` and a new pair selection bump it, and a seal that resolves for an old generation updates nothing on screen. The seal itself still completes and fills the spine: it really happened, and half-undoing it would be worse. *Cost if wrong:* a reset mid-seal still marks the spine with that accord. That is honest, but it may surprise the visitor.
0g. **Dissolve.** When `phase` leaves `result` (RESET, or a new first selection), the reticle plays its entry in reverse: the brackets close to 40 × 40 and fade to opacity 0 over 180 ms with `pointer-events: none`, then it unmounts. Under `prefers-reduced-motion` every transition is instant: the brackets appear at full size and the label shows whole. This is one `matchMedia` read, mirroring `AccordReveal`.
0h. **Accessibility.** It is a real `<button>` with `aria-label` = the label. The label span is `aria-live="polite"`, so `SEALING…` → `✓ SEALED` is announced once. The bottom button carries no live region, so nothing is announced twice.

**P4**

1. **What is signed.** `dossierPayload` is the canonical JSON (`lib/canonicalJson.js`, P2) of:
   `{ v:1, kind:'scale94.quintessence.dossier', name, build:{ hash, compiledAt, verdict, element, daemon, atom }, formula, source, signer:{ alg:'ML-DSA-65', pk, ek, fp } }`
   - `name` is the sealed card's name.
   - `formula` is the whole P3 object: both batches, notes and mappings, envelope meta and modulator sources. The modulation log is inside it.
   - `source` is the kernel source. Spec §5.5 doesn't list it, but the dossier shows it (§9 item 7), and the verifier must render only signed bytes. *Cost:* a few KB on the artifact.
2. **The signed string is stored, not rebuilt.** At ignite the altar stores `artifact.dossierPayload` (the exact canonical string) and `artifact.signature = { state:'signed', alg:'ML-DSA-65', sig, sigBytes, pkBytes }`. Export embeds the stored string byte for byte, so a later change to `buildDossierPayload` can never break an old dossier's signature.
3. **The signed message is domain-separated:** `utf8('scale94 quintessence dossier v1\n') ‖ utf8(dossierPayload)`. The WASM export takes no FIPS 204 context string, so the prefix does that job. Constant: `DOSSIER_SIGN_PREFIX`.
4. **Signing at ignite, after `compileKernel` and before the artifact is stored** (spec §5.5). The altar calls `signDossier(artifact, { getVault, loadWasm })`. The bridge unwraps `sk`, signs, **verifies its own signature** before returning, and zeroes `sk`. It never throws:
   - success → `{ state:'signed', … }`
   - failure → `{ state:'unsigned', reason: 'wasm-unavailable' | 'no-identity' | 'self-verify-failed' | 'error' }`
   A failed signature never blocks the compile: the formula still seals, and the artifact records `signature.state = 'unsigned'`.
5. **The `SIGNED` line.** It is placed in the reveal after `FORMULA MODULATED` and before `◈ BUILD`, in warm ash `#a8a29e`, with no flash:
   - signed → `✓ SIGNED · ML-DSA-65 · {sigBytes} B · FP 63ad 5b41`
   - unsigned → `UNSIGNED — {reason line}`
   It adds one 300 ms beat and no flash onset, so the flash limit is unchanged. `notifyAltarStage` stays 0–5 (P3 ruling 10).
6. **Legacy artifacts.** A P3 artifact has `formula` but no `signature`. It still exports. Its provenance reads `UNSIGNED — compiled before the dossier was signed`, and its payload is built at export, unsigned. The verifier reports it as `UNSIGNED — this dossier carries no signature`. Signing at export would need `sk`, which ruling 4 forbids. An artifact with no `formula` offers no dossier, and the reliquary keeps `// sealed before the aether`.
7. **Embedding.** The payload goes in `<script type="application/json" id="dossier-payload">` and the signature in `<script type="application/json" id="dossier-signature">`. Inside both, every `<` becomes `<` and U+2028/U+2029 are escaped, so `</script>` can never close the block. Every visible string passes through `escapeHtml`. The visible page renders from the parsed payload object, never from the artifact.
8. **Which batch is shown.** Both batches are signed. The dossier's bench sheet shows the batch selected in the reliquary when the visitor exports. It names it (`7.00 g · 10 ml atomiser`) and gives a one-line note that the other batch is in the signed payload. The filename is `quintessence-{hash 8 hex}-{7g|10g}.html` / `.md`.
9. **Fonts.** `loadDossierFonts({ fetch })` fetches both `.woff2` files once per session (memoised) and returns `{ sans: b64 | null, mono: b64 | null }`. Any failure gives `null` for that face, and `dossier.js` leaves out that `@font-face`. The two files total 140 440 B, about 187 KB in base64, so the dossier lands near the spec's ~200 KB.
10. **`.md` secondary.** `dossierMarkdown(payloadString, signature, batchKey)` produces the same sections as plain Markdown and adds two fenced blocks, ```` ```json dossier-payload ```` and ```` ```json dossier-signature ````, so the verifier accepts `.md` too. The honesty rules apply unchanged.
11. **The verifier proves integrity, not identity.** `verifyDossier(text, { loadWasm, getVault, subtle })` runs these steps:
    - extracts both blocks from `.html` or `.md`
    - rejects a file over 4 MB unread
    - parses the payload
    - recomputes `fingerprint(ek, pk)` and requires it to equal `signer.fp`
    - verifies the signature over `DOSSIER_SIGN_PREFIX ‖ payload`
    - compares `fp` with the identity held here
    The states are `verified` (with `yours: true | false`), `forged`, `unsigned`, `no-payload`, `malformed`, `too-large` and `wasm-unavailable`. The copy says what a signature can and can't prove: *"unchanged since the key FP 63ad 5b41 signed it — a signature names a key, not a person"*. `yours: false` reads *"not the identity held in this browser"*. An earlier identity of yours can't be recognised after a rotation, because no history is kept.
12. **The verifier renders with React only** (auto-escaped text). It never uses `dangerouslySetInnerHTML`, an iframe or a blob URL of the file. `DossierVerifier.jsx` mounts under `IdentityPanel` in `ClassifiedTab`, with a file picker and a drop zone, and the file is read with `File.text()`.
13. **Safety copy needs the author's drafts A and B.** Spec §7.4 names them as the starting point, but they aren't in the repo. Task 3 is **blocked until the author pastes them.** The plain facts in Global Constraints ship regardless. Draft B's line "every CAS number and IFRA ceiling above is real" may ship, because the P1 `materials.js` tests make it true.
14. **Not in P4:** the pre-P3 altar stage lines' gold (deferred minor), the 18-note reveal length, and the open ambroxide 1% / solubility question. They are named in the P4 changelog as still open.

## Review Focus

1. **A payload string that tries to break out.** A card name or note containing `</script><script>alert(1)</script>` or U+2028 → the dossier has exactly two `<script>` elements, both `application/json`, and the parsed payload round-trips byte for byte. Pinned in Task 3.
2. **A one-character edit to a saved dossier** (a gram in the visible HTML, or a gram in the payload JSON) → the verifier says `forged` for the payload edit. The visible-HTML edit can't matter because the verifier never reads it, and it renders the original value. Pinned in Task 5 with real WASM.
3. **A swapped `pk`** (an attacker re-signs with their own key but keeps the victim's `fp`) → `forged` through the fingerprint recomputation. Pinned in Task 5.
4. **Export offline / fonts 404** → the dossier still downloads, without that `@font-face` and with the fallback stack. Pinned in Task 4.
5. **Reset or a new pair while `SEALING…`** → no ghost card, no reticle on the idle chamber, and the next collision starts at `◈ CRYSTALLIZE`. Pinned in Task 0.

---

### Task 0: Crosshair reticle `◈ CRYSTALLIZE`

**Files:**
- Create: `src/terminal/collider/crystallizeState.js`, `src/terminal/collider/CrystallizeReticle.jsx`
- Modify: `src/terminal/views/LatentCollider.jsx`: the crystallize handler (≈555–607), the chamber wrapper (≈940–975), the bottom trigger (≈2250–2266), `handleSelect`/`handleReset` (generation bump)
- Test: `src/terminal/collider/__tests__/crystallizeState.test.js`, `src/terminal/collider/__tests__/crystallizeReticle.test.jsx`, `src/terminal/collider/__tests__/crystallizeRace.test.jsx`

**Interfaces:**
- Produces: `crystallizeLabel(state) → string`; `sealToCrystallize(seal) → state` (maps `sealAccordForSpine`'s result, using the existing `UNSEALED_BADGE` reasons); `CRYSTALLIZE_READY = { status:'ready' }`.
- Produces: `<CrystallizeReticle phase state onCrystallize />`.

- [ ] **Step 1: Failing tests**
  - `crystallizeState.test.js` checks:
    - each of the four statuses gives the exact label in ruling 0d
    - `sealed` with fp `'63ad5b41' + 24 hex` → `'✓ SEALED · FP 63ad 5b41'`
    - every `UNSEALED_BADGE` reason has a short form, and an unknown reason → `'UNSEALED — seal failed'`
  - `crystallizeReticle.test.jsx` checks:
    - nothing renders for `idle`/`selecting`/`accelerating`/`colliding`
    - it renders for `result`
    - a click calls `onCrystallize` once in `ready` and never in `sealing`/`sealed`/`unsealed`
    - `aria-disabled="true"` outside `ready`
    - the label span has `aria-live="polite"`
    - reduced motion (`matchMedia` stub) → `data-motion="instant"`, and the open state is present on first render
    - `phase` `result` → `idle` → it stays mounted with `data-leaving` and is gone after 180 ms of fake timers, at once under reduced motion
    - no inline style or class contains `#fff`, `white` or `fcd34d`
  - `crystallizeRace.test.jsx` (LatentCollider with `sealAccordForSpine` mocked to a deferred promise) checks:
    - clicking `◈ CRYSTALLIZE` makes both triggers read `SEALING…`
    - RESET, then resolving the seal → no card, no reticle, `getAllByText('SEALING…')` empty
    - a fresh collision then shows `◈ CRYSTALLIZE`
    - a second click while sealing does not call the mock again
- [ ] **Step 2:** `npx vitest run src/terminal/collider/__tests__/crystallize*` fails (modules missing).
- [ ] **Step 3:** Implement `crystallizeState.js`, `CrystallizeReticle.jsx` (rulings 0a–0c, 0g, 0h; corner offsets and the 2 px pull through CSS custom properties, the hover via `:hover`/`:focus-visible` in a scoped `<style>`) and the `LatentCollider` wiring (0d–0f). `handleCrystallize` sets `sealing`, awaits, and applies the result only if its generation is still current.
- [ ] **Step 4:** The three test files pass. `npx vitest run src/terminal/collider` is green, with the parity snapshots unchanged.
- [ ] **Step 5:** Browser check on the dev server (built-in pane **visible**, so rAF isn't throttled):
  - after a collision, the reticle condenses at the crosshair
  - hover pulls the corners in
  - click → `SEALING…` → `✓ SEALED · FP …`, and the bottom button mirrors it
  - RESET dissolves it
  - the 7-block grid's `getBoundingClientRect().top` is identical before and after crystallize
  - at 375 px the reticle doesn't overlap NOVELTY or `cos(θ)`
  Screenshot for the author.
- [ ] **Step 6:** Commit `feat(collider): crystallize condenses out of the crosshair`.

### Task 1: The dossier payload

**Files:**
- Create: `src/terminal/scent/dossierPayload.js`
- Test: `src/terminal/scent/__tests__/dossierPayload.test.js` (uses P3's `accordFixture.js`)

**Interfaces:**
- Produces: `DOSSIER_SIGN_PREFIX = 'scale94 quintessence dossier v1\n'`; `buildDossierPayload(artifact, cardName, signer:{pk,ek,fp}) → string` (canonical JSON, ruling 1); `signedMessage(payloadString) → Uint8Array`; `parseDossierPayload(string) → { ok:true, payload } | { ok:false, reason:'malformed' }`. The parser checks `v === 1`, `kind`, `signer` with base64 `pk`/`ek` and a 32-hex `fp`, a `formula` object and a `source` string.

- [ ] **Step 1: Failing tests:**
  - building from the fixture artifact twice gives identical strings
  - the keys are sorted at every depth
  - it contains `formula.batches.small.rows` and `source`
  - it contains no `salt` key
  - `signedMessage` starts with the prefix bytes
  - parse round-trips the output
  - parse rejects `v:2`, a missing `signer`, a non-hex `fp` and non-JSON
- [ ] **Step 2:** The run fails. **Step 3:** Implement. **Step 4:** The run passes.
- [ ] **Step 5:** Commit `feat(scent): the canonical dossier payload`.

### Task 2: Signing at ignite and the `SIGNED` line

**Files:**
- Create: `src/terminal/lib/signDossier.js`
- Modify: `src/terminal/mercury/QuintessenceAltar.jsx` (after `compileKernel`, before `localStorage.setItem`); `src/terminal/mercury/AccordReveal.jsx` + `revealSchedule.js` (one `signed` line, ruling 5)
- Test: `tests/signDossier.test.js` (real WASM, `tests/` because `src/wasm/__tests__` is git-ignored); extend `quintessenceAltar.test.jsx`, `revealSchedule.test.js`, `accordReveal.test.jsx`

**Interfaces:**
- Consumes: `buildDossierPayload`, `signedMessage` (Task 1); `vault.getIdentityIfExists()`, `vault.unwrapSecrets(identity)` (P2).
- Produces: `signDossier(artifact, cardName, { loadWasm, getVault }) → { dossierPayload, signature }`. On success `signature` is `{ state:'signed', alg:'ML-DSA-65', sig:b64, sigBytes, pkBytes }`. On failure it is `{ state:'unsigned', reason }` and `dossierPayload` is still built when a signer is known, otherwise `null`. `SIGN_LINES[reason]` holds the copy.

- [ ] **Step 1: Failing tests:**
  - with real WASM and an in-memory vault, `mldsa65_verify(pk, signedMessage(dossierPayload), sig)` is true
  - `sigBytes === fromB64(sig).length`
  - `sk` is zeroed after the call (spy on the unwrapped buffer)
  - the reasons are `no-identity` for an empty vault, `wasm-unavailable` when `loadWasm` rejects, and `self-verify-failed` when `mldsa65_sign` is stubbed to return garbage
  - it never throws
  - the altar test: the stored artifact has `dossierPayload` and `signature.state === 'signed'`, and `hash` equals the unsigned compile's hash
  - a signing failure still stores the formula with `signature.state === 'unsigned'`
  - the reveal test: the `SIGNED` line appears after `FORMULA MODULATED` and before `◈ BUILD`, and the flash-onset limit test still holds with the line added
- [ ] **Step 2:** The run fails. **Step 3:** Implement (rulings 2–5). **Step 4:** `npx vitest run` is fully green.
- [ ] **Step 5:** Commit `feat(altar): the formula is signed at ignite (ML-DSA-65)`.

### Task 3: `dossier.js`, the bench sheet

**Precondition:** the author has pasted safety drafts A and B (ruling 13). If they're missing, stop and report BLOCKED on the safety prose only. Everything else in this task can be built against the plain facts.

**Files:**
- Create: `src/terminal/scent/dossier.js`, `src/terminal/scent/escapeHtml.js`
- Test: `src/terminal/scent/__tests__/dossier.test.js`

**Interfaces:**
- Consumes: `parseDossierPayload` (Task 1); `TYPE_NAMES` (P3 `formulaEngine.js`).
- Produces: `renderDossier({ payloadString, signature, batchKey:'small'|'large', fonts:{sans,mono} }) → string`; `jsonForScript(string) → string`; `escapeHtml(s)`.

- [ ] **Step 1: Failing tests** (parse the output with `DOMParser`):
  - the sections appear in §9 order: header → accord → formula → what shaped it → safety → `<details>` provenance → `<details>` kernel source
  - the CSP meta is the first child of `<head>`
  - every `<script>` is `application/json`, and there are exactly two
  - there are no `on*` attributes and no `javascript:` anywhere
  - ruling 7's break-out name round-trips through `#dossier-payload`
  - the screen CSS (everything outside `@media print`) has no `#fff`, `#ffffff` or `white`
  - `#fcd34d` appears only on the build line
  - each layer row carries its layer colour
  - every rendered number in the formula section is in the payload (reuse P3's `formulaNumbers.js` helper)
  - all the safety facts are present outside `<details>`
  - the `@media print` block forces `details` open (`details > *` shown and `summary` hidden, plus the `open` attribute set on both), sets `break-inside: avoid` on rows, and has the three tick boxes (weighed / topped up / resting until ___)
  - `fonts.sans = null` → no Geist Sans `@font-face`, and the fallback stack is present
  - signed vs `unsigned` provenance copy (ruling 6)
  - the narrow-screen row is `name … grams` with `white-space: nowrap` on grams and `text-overflow: ellipsis` on the name (§8)
- [ ] **Step 2:** The run fails. **Step 3:** Implement. **Step 4:** The run passes.
- [ ] **Step 5:** Commit `feat(scent): the dossier — bench sheet, then archive`.

### Task 4: Fonts, export from the reliquary, `.md`

**Files:**
- Create: `src/terminal/lib/dossierFonts.js`, `src/terminal/scent/dossierMarkdown.js`
- Modify: `src/terminal/quintessence/ReliquaryView.jsx` / `FormulaBench.jsx` (two buttons beside the batch toggle: `↓ dossier .html`, `↓ .md`)
- Test: `src/terminal/lib/__tests__/dossierFonts.test.js`, `src/terminal/scent/__tests__/dossierMarkdown.test.js`, extend `reliquaryView.test.jsx`

**Interfaces:**
- Produces: `loadDossierFonts({ fetch }) → Promise<{ sans, mono }>` (never rejects, memoised); `dossierMarkdown(payloadString, signature, batchKey) → string`; `dossierFilename(artifact, batchKey, ext)`.

- [ ] **Step 1: Failing tests:**
  - fonts: a 404, a thrown fetch and a non-woff2 body each give `null` for that face
  - fonts: the second call doesn't fetch again
  - `.md`: both fenced blocks are present, and the payload block equals `payloadString` byte for byte
  - `.md`: the safety facts are present
  - reliquary: the export buttons show only when `artifact.formula` exists
  - reliquary: clicking the `.html` button produces a Blob whose text contains `id="dossier-payload"` and the selected batch's grams
  - reliquary: a legacy unsigned artifact exports with the ruling 6 provenance line
  - reliquary: a fonts failure still downloads
- [ ] **Step 2:** The run fails. **Step 3:** Implement (rulings 6, 8–10). **Step 4:** The run passes.
- [ ] **Step 5:** Commit `feat(reliquary): take the dossier home (.html, .md)`.

### Task 5: `/CRYPTOGRAPHY → verify a dossier`

**Files:**
- Create: `src/terminal/scent/dossierExtract.js`, `src/terminal/lib/verifyDossier.js`, `src/terminal/views/cryptography/DossierVerifier.jsx`
- Modify: `src/terminal/views/ClassifiedTab.jsx` (mount under `<IdentityPanel />`, ≈1429)
- Test: `tests/verifyDossier.test.js` (real WASM), `src/terminal/views/cryptography/__tests__/dossierVerifier.test.jsx`

**Interfaces:**
- Produces: `extractDossierBlocks(text) → { payloadString, signatureJson } | null`, which handles the `.html` scripts and the `.md` fences. `verifyDossier(text, deps) → { state, payload?, fp?, yours? }` (ruling 11). `VERIFY_LINES[state]`.

- [ ] **Step 1: Failing tests** (real WASM, a dossier produced by Tasks 2–4 from the fixture):
  - an untouched `.html` and `.md` → `verified`, with `yours: true` against the signing vault and `yours: false` against a fresh vault
  - a payload gram edited → `forged`
  - a visible-HTML gram edited → `verified`, and the rendered value is the payload's
  - `pk` swapped for another key's, re-signed by that key, keeping the original `fp` → `forged`
  - an unsigned legacy dossier → `unsigned`
  - a random `.html` → `no-payload`
  - truncated JSON → `malformed`
  - 4 MB + 1 byte → `too-large`, and the content is not parsed
  - `loadWasm` rejecting → `wasm-unavailable`
  - the component: a file with `</script><img src=x onerror=…>` in the name renders it as text (no `img` in the DOM)
  - the component: no `dangerouslySetInnerHTML` in the source (a grep assertion)
  - the component: shows the signer FP and the integrity-not-identity line
- [ ] **Step 2:** The run fails. **Step 3:** Implement (rulings 11–12). **Step 4:** The run passes.
- [ ] **Step 5:** Commit `feat(cryptography): verify a dossier — integrity, named key`.

### Task 6: Gate, browser check, handover

**Files:**
- Modify: `CHANGELOG.md` (P4 entry, as P3's `bd6079d9`; name ruling 14's still-open items)
- Append: `.superpowers/sdd/2026-11-27-scent-aether-p4/progress.md` (ledger)

- [ ] **Step 1:** `npx vitest run` green; `npm run lint` 0 errors, warnings ≤ 143; `npm run build` ok.
- [ ] **Step 2:** Browser check (dev server, pane visible, the author's existing identity, so `IndexedDB` is never deleted):
  - crystallize from the reticle
  - ignite → `✓ SIGNED · ML-DSA-65 · 3309 B · FP …`
  - export `.html`, open the file offline (`file://`): renders with Geist, 0 white-at-rest elements, 0 console errors, CSP holds
  - print preview: black on white, details open
  - 375 px: grams never wrap
  - drop the file in `/CRYPTOGRAPHY` → verified, yours; edit one payload char → forged
  - `.md` → verified
  The expected size `3309 B` is FIPS 204's ML-DSA-65 signature length. If the measured size differs, stop: the label must report what was measured.
- [ ] **Step 3:** Name in the ledger anything not verified (e.g. iPhone Files preview, which needs the author's phone).
- [ ] **Step 4:** Commit `docs(scent): P4 changelog — the dossier leaves the altar`.
