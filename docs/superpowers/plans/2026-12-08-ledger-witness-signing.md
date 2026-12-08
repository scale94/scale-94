# Ledger Witness Signing (river veins · piece 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every new /LEDGER verdict gets a hash that actually binds its readings, and is signed by the visitor's own ML-DSA-65 key as the Witness, shown on the card with a VERIFY button and carried by every export.

**Architecture:** `hashVerdict` moves to `canonicalJson` (hashV 2). A new canonical verdict payload (modelled on `scent/dossierPayload.js`) is signed with the shared identityVault through `aetherDeps()`, using `getOrCreateIdentity()`. A pure `buildVerdictRecord` assembles `{…body, hash, hashV, payload, signature}` and `storeVerdict` persists it. `verifyVerdict` re-derives everything from the record. VerdictCard and exportFormats render from the record.

**Tech Stack:** React, Vitest (+ @testing-library/react for the card), wasm `mldsa65_sign/verify`, WebCrypto SHA-256.

**Spec:** `docs/superpowers/specs/2026-12-08-ledger-river-veins-design.md` §4 (and "Constraints found in the code": the hashVerdict bug).

## Global Constraints

- Label, exact: `Ledger fletch · TESSERACT ML-DSA-65` ("fletch" spelled exactly so — the author's wordplay on *fletschen*).
- The River Sovereign issues the ruling; the visitor's key signs as **Witness / Notary**. Card copy names the witness by fingerprint (`WITNESSED BY <fp>`) and never implies the Sovereign signed, never claims a real-world identity (a signature names a key, not a person).
- Signing algorithm ML-DSA-65 via the existing identityVault key — never `tesseract_vault.rs` (demo, fresh key per run).
- Domain-separation prefix, exact: `'scale94 ledger verdict v1\n'`. Payload kind: `'scale94.ledger.verdict'`, payload `v: 1`. Record `hashV: 2`.
- Signing never blocks or loses a verdict: failure stores it with `signature: { state: 'unsigned', reason }`.
- The store is append-only: old (v1) records are never rewritten or re-hashed.
- Nothing leaves the browser; no new network host.
- No veto ceremony in this piece (spec §2.5 belongs to piece 2).
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push.

## Review Focus

1. **A visitor's archive already holds v1 records** (no `hashV`, no `signature`): they must render and VERIFY must say LEGACY, never FORGED or crash. → Task 3 `legacy` test, Task 5 card test.
2. **Signing cannot happen** (wasm fails, vault throws, IndexedDB blocked → volatile identity): the verdict still stores and the card says why. → Task 2 `never throws` tests, Task 4 `sign rejects` test, Task 5 volatile test.
3. **A record edited in IndexedDB** (devtools changes `input.do` or `status`): VERIFY says FORGED. → Task 3 tamper tests.
4. **Form values arrive as strings or a non-finite number slips through**: hashing is deterministic and never throws. → Task 1 tests.
5. **The visitor rotates or restores their identity after signing**: old verdicts still verify (the payload carries its pk) and show as not-yours. → Task 3 `other identity` test.

---

### Task 1: Canonical hash (hashV 2)

**Files:**
- Modify: `src/terminal/ledger/verdictModel.js:154-159`
- Test: `tests/ledger/verdictModel.test.js` (extend `describe('hashVerdict')`)

**Interfaces:**
- Produces: `export const HASH_V = 2`; `export function verdictBody(record): object` (copy without `hash`, `hashV`, `payload`, `signature`, with every non-finite number at any depth replaced by `null`); `export async function hashVerdict(verdict): Promise<string>` = lower-hex SHA-256 of `canonicalJson(verdictBody(verdict))`.

- [ ] **Step 1: Write the failing tests**

```js
it('binds nested readings: changing input.do changes the hash', async () => {
  const a = { status: 'REJECTED', coordinates: { lat: 45, lon: 29 }, input: { do: 3 } };
  const b = { ...a, input: { do: 9 } };
  expect(await hashVerdict(a)).not.toBe(await hashVerdict(b));
});
it('binds coordinates', async () => {
  const a = { status: 'REJECTED', coordinates: { lat: 45, lon: 29 } };
  expect(await hashVerdict(a)).not.toBe(await hashVerdict({ ...a, coordinates: { lat: 46, lon: 29 } }));
});
it('ignores key order at every depth', async () => {
  const a = { status: 'X', input: { do: 3, bod: 5 } };
  const b = { input: { bod: 5, do: 3 }, status: 'X' };
  expect(await hashVerdict(a)).toBe(await hashVerdict(b));
});
it('ignores hash, hashV, payload and signature', async () => {
  const a = { status: 'X' };
  expect(await hashVerdict({ ...a, hash: 'h', hashV: 2, payload: '{}', signature: { state: 'signed' } }))
    .toBe(await hashVerdict(a));
});
it('never throws on a non-finite number, and treats it as null', async () => {
  const h = await hashVerdict({ input: { flow: NaN } });
  expect(h).toBe(await hashVerdict({ input: { flow: null } }));
});
it('HASH_V is 2', () => { expect(HASH_V).toBe(2); });
```

- [ ] **Step 2: Run** `npx vitest run tests/ledger/verdictModel.test.js` — Expected: the nested/coordinates/NaN tests FAIL (nested keys serialise as `{}` today; `HASH_V` undefined).
- [ ] **Step 3: Implement** `HASH_V`, `verdictBody`, `hashVerdict` in `verdictModel.js` using `canonicalJson` from `../lib/canonicalJson.js`. Keep the existing two hashVerdict tests passing.
- [ ] **Step 4: Run** `npx vitest run tests/ledger` — Expected: PASS.
- [ ] **Step 5: Commit** `fix(ledger): verdict hash binds nested readings (canonical JSON, hashV 2)`

---

### Task 2: Verdict payload and Witness signing

**Files:**
- Create: `src/terminal/ledger/verdictPayload.js`
- Create: `src/terminal/ledger/signVerdict.js`
- Test: `src/terminal/ledger/__tests__/signVerdict.test.js` (real WASM via `../../../../tests/helpers/loadWasmNode.js`, real `node:crypto` webcrypto, in-memory store — copy the harness from `src/terminal/lib/__tests__/signDossier.test.js`)

**Interfaces:**
- Consumes: `verdictBody`, `hashVerdict` (Task 1); `canonicalJson`; `utf8`, `toB64`, `fromB64` from `lib/bytes.js`; `aetherDeps()` from `lib/aetherRuntime.js`.
- Produces (verdictPayload.js):
  - `VERDICT_KIND = 'scale94.ledger.verdict'`, `VERDICT_PAYLOAD_V = 1`, `VERDICT_SIGN_PREFIX = 'scale94 ledger verdict v1\n'`, `WITNESS_LABEL = 'Ledger fletch · TESSERACT ML-DSA-65'`
  - `buildVerdictPayload(body, hash, witness|null): string` → `canonicalJson({ v, kind, label: WITNESS_LABEL, hash, verdict: body, witness: witness ? { alg: 'ML-DSA-65', pk, ek, fp } : null })` (pk/ek base64, fp hex)
  - `verdictSignedMessage(payloadString): Uint8Array` = utf8(prefix) ‖ utf8(payload)
  - `parseVerdictPayload(str): { ok: true, payload } | { ok: false, reason: 'malformed' }` — never throws; checks v, kind, hash is 64-hex, verdict is an object, witness null or `{alg:'ML-DSA-65', pk, ek: base64, fp: string}`
  - `WITNESS_SIGN_LINES` = `{ 'wasm-unavailable': 'UNSIGNED — the kernel did not load', 'no-identity': 'UNSIGNED — no witness key could be made in this browser', 'self-verify-failed': 'UNSIGNED — the signature did not verify, so it was not kept', error: 'UNSIGNED — the signing failed' }`
- Produces (signVerdict.js):
  - `signVerdict(body, hash, { loadWasm, getVault } = aetherDeps()): Promise<{ payload: string|null, signature: { state: 'signed', alg: 'ML-DSA-65', sig, fp, volatile: boolean } | { state: 'unsigned', reason } }>` — never throws. Uses `vault.getOrCreateIdentity()`; unwraps secrets, signs `verdictSignedMessage(payload)`, self-verifies, zeroes `sk`/`dk` in `finally` (same shape as `signDossier`). Unsigned results still carry `buildVerdictPayload(body, hash, null)` when it can be built.

- [ ] **Step 1: Write the failing tests**
  - `signs as the witness`: with a fresh vault, `signature.state === 'signed'`, `alg === 'ML-DSA-65'`, `fp === identity.fp`, `wasm.mldsa65_verify(identity.pk, verdictSignedMessage(payload), fromB64(sig)) === true`; `parseVerdictPayload(payload).payload` has `label === 'Ledger fletch · TESSERACT ML-DSA-65'`, `hash === hash`, `verdict` deep-equals `body`, `witness.fp === identity.fp`.
  - `creates the witness key on first use`: a vault with no identity → signed, and `vault.getIdentityIfExists()` is now non-null.
  - `never throws: wasm unavailable` → `{ state: 'unsigned', reason: 'wasm-unavailable' }` and `payload` parses with `witness === null`.
  - `never throws: vault rejects` → `reason: 'error'`.
  - `volatile identity` (vault built with `store: null`) → signed with `volatile: true`.
  - `payload is canonical`: `canonicalJson(JSON.parse(payload)) === payload`.
- [ ] **Step 2: Run** `npx vitest run src/terminal/ledger/__tests__/signVerdict.test.js` — Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4: Run** the same command — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ledger): sign verdicts with the visitor's ML-DSA-65 key as Witness`

---

### Task 3: verifyVerdict

**Files:**
- Create: `src/terminal/ledger/verifyVerdict.js`
- Test: `src/terminal/ledger/__tests__/verifyVerdict.test.js` (same real-WASM harness)

**Interfaces:**
- Consumes: Task 1, Task 2 exports; `fingerprint` from `lib/identityVault.js`.
- Produces:
  - `verifyVerdict(record, { loadWasm, getVault, subtle } = …): Promise<{ state, fp?, yours? }>` — never throws. Order:
    1. no `hashV` (or `hashV < 2`) → `'legacy'`
    2. `signature?.state !== 'signed'` → `'unsigned'`
    3. no subtle → `'no-webcrypto'`; wasm load fails → `'wasm-unavailable'`
    4. parse payload (malformed → `'forged'`); require `await hashVerdict(record) === record.hash === payload.hash` and `canonicalJson(verdictBody(record)) === canonicalJson(payload.verdict)` else `'forged'`
    5. `fingerprint(ek, pk) === witness.fp === signature.fp` else `'forged'`
    6. `mldsa65_verify(pk, verdictSignedMessage(record.payload), sig)` else `'forged'`
    7. `'verified'`, `fp`, `yours` = held identity fp equals fp (false on any vault error)
  - `VERDICT_VERIFY_LINES`: `{ verified: 'VERIFIED — unchanged since this witness key signed it · a signature names a key, not a person', forged: 'FORGED — the record does not match what its witness signed', unsigned: 'UNSIGNED — this verdict carries no witness signature', legacy: 'LEGACY — recorded before witness signing; its hash predates hashV 2', 'wasm-unavailable': 'CANNOT VERIFY HERE — the kernel did not load', 'no-webcrypto': 'CANNOT VERIFY HERE — this origin has no WebCrypto' }`

- [ ] **Step 1: Write the failing tests** (build records with a helper that runs Task 2's `signVerdict` on a fixed body and assembles `{ ...body, hash, hashV: 2, payload, signature }`):
  - `verified`, `yours: true` for the signing vault.
  - `other identity`: verify with a second vault → `verified`, `yours: false`.
  - tamper `record.input.do` → `forged`; tamper `record.status` → `forged`; edit one char of `record.payload` → `forged`; replace `witness.pk` inside payload with another identity's pk (re-canonicalised) → `forged`; flip a byte of `signature.sig` → `forged`.
  - `legacy`: `{ hash: 'a'.repeat(64), status: 'REJECTED' }` → `legacy`.
  - `unsigned`: hashV 2 record with `signature: { state: 'unsigned', reason: 'error' }` → `unsigned`.
  - `loadWasm` rejects → `wasm-unavailable`.
- [ ] **Step 2: Run** `npx vitest run src/terminal/ledger/__tests__/verifyVerdict.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ledger): verifyVerdict — re-derive hash, payload, fingerprint and signature`

---

### Task 4: Record assembly and store wiring

**Files:**
- Create: `src/terminal/ledger/verdictRecord.js`
- Modify: `src/terminal/ledger/verdictStore.js:27-37` (`storeVerdict`)
- Test: `src/terminal/ledger/__tests__/verdictRecord.test.js` (no WASM: inject `sign`)

**Interfaces:**
- Consumes: `verdictBody`, `hashVerdict`, `HASH_V` (Task 1); `signVerdict` (Task 2).
- Produces: `buildVerdictRecord(verdict, { sign = signVerdict } = {}): Promise<record>` where `record = { ...verdictBody(verdict), hash, hashV: HASH_V, payload, signature }`; if `sign` rejects, `payload: null`, `signature: { state: 'unsigned', reason: 'error' }`. `storeVerdict(verdict, opts)` = `buildVerdictRecord` then the existing `put`; callers (`LedgerTab.handleSubmit`) are unchanged.

- [ ] **Step 1: Write the failing tests**: record has `hashV === 2`, `hash === await hashVerdict(verdict)`, `sign` was called with `(verdictBody(verdict), hash)`, record carries the returned payload/signature; `sign rejects` → record still built, `signature.state === 'unsigned'`; a NaN in `input` is stored as `null` in the record body.
- [ ] **Step 2: Run** `npx vitest run src/terminal/ledger/__tests__/verdictRecord.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** `buildVerdictRecord`; make `storeVerdict` use it.
- [ ] **Step 4: Run** `npx vitest run src/terminal/ledger tests/ledger` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ledger): verdict records carry hashV 2, payload and witness signature`

---

### Task 5: VerdictCard witness line and VERIFY

**Files:**
- Modify: `src/terminal/views/ledger/VerdictCard.jsx` (under the hash line, ~:113)
- Test: `src/terminal/views/ledger/__tests__/VerdictCard.test.jsx`

**Interfaces:**
- Consumes: `WITNESS_LABEL`, `WITNESS_SIGN_LINES` (Task 2); `verifyVerdict`, `VERDICT_VERIFY_LINES` (Task 3); `formatFingerprint`, `VOLATILE_LABEL` from `lib/identityVault.js`.
- Produces: `VerdictCard({ verdict, onExport, verify = verifyVerdict })`.

Rendering rules:
- signed: `WITNESS_LABEL` on one line; `WITNESSED BY ` + first 4 groups of `formatFingerprint(fp)` + `…`; `VOLATILE_LABEL` beneath when `signature.volatile`.
- unsigned (hashV 2): `WITNESS_SIGN_LINES[reason]`.
- legacy: `VERDICT_VERIFY_LINES.legacy`, no VERIFY button.
- VERIFY button (signed or unsigned hashV 2): on click shows `VERIFYING…`, then the `VERDICT_VERIFY_LINES[state]` line, plus ` · YOURS` when `yours`.
- Styling follows the card's existing mono/teal classes.

- [ ] **Step 1: Write the failing tests** (inject `verify` as a vi.fn): signed record shows the exact label and `WITNESSED BY` with the first fp group; volatile shows `VOLATILE_LABEL`; legacy record (`hashV` absent) shows the legacy line and no VERIFY button; clicking VERIFY calls `verify(record)` once and shows the `verified` line with `YOURS`; a `forged` result shows the forged line. Existing UNLOCATED tests keep passing.
- [ ] **Step 2: Run** `npx vitest run src/terminal/views/ledger/__tests__/VerdictCard.test.jsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(ledger): VerdictCard names its witness and verifies on demand`

---

### Task 6: Exports carry the witness

**Files:**
- Modify: `src/terminal/ledger/exportFormats.js`
- Test: `tests/ledger/exportFormats.test.js`

**Interfaces:**
- Consumes: `WITNESS_LABEL`, `WITNESS_SIGN_LINES` (Task 2).

Rules:
- JSON-LD `additionalProperty` adds `hashV`, `witnessLabel`, `witnessFingerprint`, `signedPayload` (the exact payload string), `mldsa65Signature` (base64) for signed records; for unsigned/legacy adds `witness` with the UNSIGNED/LEGACY line.
- Embed HTML: one line `WITNESS_LABEL · WITNESSED BY <first 4 fp groups>…`, or the unsigned line. All interpolated values HTML-escaped.
- PDF: lines `Witness: <WITNESS_LABEL>`, `Witness key: <full formatted fp>`, `Signature: ML-DSA-65 — full signed payload and signature in the JSON-LD export`; footer becomes `…This verdict is SHA-256 hashed and witnessed by an ML-DSA-65 key.` (unsigned/legacy: the corresponding line instead). PDF stays untested (needs jsPDF), as today.

- [ ] **Step 1: Write the failing tests**: signed mock → JSON-LD has `signedPayload` equal to `record.payload` byte for byte and `witnessLabel === 'Ledger fletch · TESSERACT ML-DSA-65'`; embed contains the label and `WITNESSED BY`; legacy mock → JSON-LD `witness` is the LEGACY line, embed has no `WITNESSED BY`.
- [ ] **Step 2: Run** `npx vitest run tests/ledger/exportFormats.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` (whole suite) and `npm run lint` — Expected: PASS; lint 0 errors, warnings ≤ the ratchet.
- [ ] **Step 5: Commit** `feat(ledger): exports carry the witness signature`

---

### Task 7: Live check in the browser

- [ ] **Step 1:** `preview_start` `scale94-dev-5175` (this worktree), open `/ledger`.
- [ ] **Step 2:** Submit the DANUBE preset and the NORTH KOREA preset (a veto). After the cascade, each card shows `Ledger fletch · TESSERACT ML-DSA-65` and `WITNESSED BY …`; VERIFY → `VERIFIED … · YOURS`.
- [ ] **Step 3:** A pre-existing archived card (if the profile has any) shows the LEGACY line and no button.
- [ ] **Step 4:** Export JSON-LD from the veto card; confirm `signedPayload` and `mldsa65Signature` present. Console: no errors.
- [ ] **Step 5:** Screenshot the veto card after VERIFY for the author.
