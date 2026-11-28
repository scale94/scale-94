# SOMA Kernel — v1.1.1

**Status:** ᛞ GOLD STABLE
**Deployment:** Live via Vercel
**Classification:** Browser-native post-quantum simulation OS

This release marks the successful integration of three major subsystems:

- Rust → WASM Post-Quantum Cryptography Bridge
- High-Fidelity WebGL Visualization Layer
- Explainable AI (XAI) Associative Tensor Engine

The system now operates as a self-documenting cryptographic simulation environment inside the browser sandbox.

---

## Layer 3.3.3 — Infrastructure & Post-Quantum Bridge

### Hardware Stabilization

Resolved repeated system crashes:

- `0x0000001e` — Access Violation

Root cause identified as Ryzen 5800X3D undervolt transient instability during heavy Number Theoretic Transform (NTT) workloads triggered by PQC computations.

**Resolution:** Restored stable voltage envelope. Verified system stability under sustained PQC load.

---

### FIPS 203 Implementation

Successfully compiled the ML-KEM-768 module to WebAssembly. The browser client now performs native post-quantum key generation.

```
Rust PQC module
    ↓
wasm-pack build
    ↓
WASM runtime in browser
```

---

### Binary Materialization

Verified entropy pool and payload generation via `OsRng`.

| Key Type | Size |
|---|---|
| Encapsulation Key (EK) | 1184 bytes |
| Decapsulation Key (DK) | 2400 bytes |

Full ML-KEM pipeline confirmed operational.

---

## Layer 4.4.4.4 — DOM Physics & Event Overrides

### Mobile Scroll Subjugation

Critical UX friction identified: React's `onTouchMove` failed to block native scrolling during entropy generation.

**Cause:** Modern mobile browsers default to passive event listeners, preventing `preventDefault()`.

**Resolution:** Bypassed React's synthetic event system entirely. Implemented:

```css
touch-action: none;
```

Reinforced with a native DOM listener:

```js
addEventListener("touchmove", handler, { passive: false })
```

**Effect:** Full scroll suppression, stable entropy capture surface, mobile interaction restored.

---

## Layer 5.5.5.5.5 — XAI Tensor Engine

### "Fade Doctrine" Interface

Replaced unstable graph visualizers with a deterministic canvas orbital sphere.

- Stable frame timing
- Reduced cognitive noise
- Clearer relational visualization

---

### Explainable Reasoning Layer

Integrated a large context window LLM to power the `<TerminalReadout />` component. This module exposes internal reasoning from the Rust engine in real time.

---

### Vector Calculus Transparency

Associative node linking now displays its full mathematical basis.

**Example connection:** `Ecology ↔ Macro-Health`

Displayed computation — cosine similarity:

```
A · B = Σ (Aᵢ * Bᵢ)
```

Where A and B are 16-dimensional feature vectors. The dot product explains the associative tensor relationship.

This converts the system from a black-box model into an Explainable AI interface.

---

## Layer 6.6.6 — SCENT: The Shop Is Retired

### Shop and Living Accord Removed

The /SCENT perfume shop is retired. The order flow, the production threshold, redemption, the Discord order buttons and the Living Accord redeem bot are gone, along with `/api/transmute/*`, `/api/discord/interactions` and `bot/`. The collision chamber, the perfume card and the sovereign view are unchanged, and the manifest download remains.

---

## Layer 7.7.7 — SCENT: Honest Chemistry

### The Kit, the Engine, the Vault Payload Removed

Anything on /SCENT that read like a lab measurement is now calculated from cited data or cut. The invented concentration, wear time, evaporation timings, flash point, density, maceration and the fake encrypted formula (with its CAS registry) are gone from the card, the manifest and the view. The vault payload stays removed until P2 brings a real ML-KEM-768 / ML-DSA-65 seal, and the Tesseract badge reads UNSEALED until then.

`src/terminal/scent/` is a pure formula engine. It takes a card's notes through the note interpretation into a cited 38-material kit (57 bottles: neat, 10%, 1% and 0.1% stocks, crystals for solids). It weighs a 7.00 g or 10.00 g batch on a 0.01 g scale: element strength ±0.5 pt, layer bands, the /SOL tilt, the /CHAOS drift, and IFRA Category 4 limits checked after all modulation and rounding, summed by standard across every row that carries a substance. A tiny dose of a solid with only a 1% stock that would overfill the bottle is weighed as 0.05 g of crystals instead, and logged. Nothing in it runs at the altar yet (P3).

---

## Layer 8.8.8 — SCENT: The Identity and the Seal

### One Post-Quantum Identity, a Real Seal, the Fourth Vertebra

Crystallize now seals for real. Each visitor holds one identity: an ML-KEM-768 keypair (FIPS 203) that seals, and an ML-DSA-65 keypair (FIPS 204) kept for the dossier signature. The secret halves are wrapped with AES-256-GCM under a non-extractable key in IndexedDB, or held in memory and labelled VOLATILE when storage is unavailable.

At crystallize, the card's base accord and a fresh 32-byte chaos salt are sealed under that identity: ML-KEM-768 encapsulation, a BLAKE3 `derive_key` ("scale94 scent accord seal v1"), then AES-256-GCM. Only the ciphertext envelope reaches the spine. /SCENT is the fourth vertebra: only a real envelope marks it, and a seal whose key has gone from this device reads `SEAL ORPHANED — the key evaporated`. The Tesseract badge names the seal that ran, or why none did.

/CRYPTOGRAPHY gains an identity panel: the fingerprint (SHA-256(ek‖pk), first 16 bytes), an Argon2id backup (m = 64 MiB, t = 3, p = 4, RFC 9106 §4 option 2), restore and rotate. Its keygen demo calls the structured `mlkem768_keygen` export instead of reading keys out of a log.

The primitives are new structured Rust/WASM exports. They are checked against the NIST ACVP known-answer vectors (ML-KEM-768 and ML-DSA-65; `ml-kem =0.2.3`, `ml-dsa =0.1.0-rc.7`, both pinned exactly), and the secret buffers Rust owns are zeroized on drop; the JS side wipes the key and secret byte arrays it holds once they are used (JavaScript strings, including a backup file's base64 text, cannot be wiped). The altar arms only with a sealed accord; P3 is what makes ignite read it.

---

## Layer 9.9.9 — SCENT: The Altar Opens the Accord

### The Compile Is the Unsealing

Igniting the Quintessence Altar now opens the sealed accord before the first stage: ML-KEM-768 decapsulation, BLAKE3 `derive_key`, then AES-256-GCM. A seal that will not open is named and the altar cools; no stage runs and nothing compiles. `SEAL ORPHANED — the key evaporated` means the key is not on this device. `SEAL BROKEN — the accord would not open` means the envelope failed authentication or would not parse, and the visitor crystallizes again. An origin without WebCrypto, or a kernel that did not load, is named too, and the seal is left alone.

The opened accord is weighed inside the pure compile, after the hash: the build's hash covers the spine, which carries the ciphertext, never the plaintext. Four readings shape it, each named in the formula's log: the altar element sets the strength, the /LUNAR phase sets the rest window (two to eight weeks, from the phase's dryness), the last /SOL release tilts weight between top and base on the store's own log-energy scale, and the /CHAOS sphere's Lyapunov exponent sets how far the sealed salt's drift reaches. An absent reading is named, never guessed. Both batches (7.00 g / 10 ml and 10.00 g / 15 ml) are stored on the compiled kernel as plain text, never re-sealed; the chaos salt is not kept. The kernel source gains a `THE FIFTH` block with the small batch's rows.

The reveal paints the formula over the ciphertext that held it. Under a header naming the real byte counts, each poetic note condenses into its material rows, and each row resolves left to right out of its own slice of the AES-256-GCM ciphertext. A note's grams land together with an 80 ms white flash, at most three per second; reduced motion shows the end state at once, and a held press or Esc skips to it. Layers wear muted cyan, orange and amber; gold is kept for the FORMULA and BUILD lines. The reliquary shows the opened vial as a bench sheet: batch toggle, rows by layer, the ethanol top-up, the weighed split, IFRA results, every note → material mapping and the modulation log. A kernel compiled before this reads `// sealed before the aether`.

---

## Layer 9.9.9 — SCENT: The Dossier Leaves the Altar

### Crystallize Condenses out of the Crosshair

When a collision settles into RESULT, `◈ CRYSTALLIZE` now appears at the chamber's centre crosshair. Four 1 px corner brackets open out from the crosshair's own reach over 300 ms, and the label resolves along the horizontal hairline. The reticle is fuchsia, the crosshair's colour, and never gold; on hover the corners pull 2 px inward. Clicking it shows `SEALING…`, then `✓ SEALED · FP xxxx xxxx`, in the same fingerprint format as the card. The bottom button shares the same state, and re-crystallizing happens only from there. The reticle is an overlay, so nothing on the page moves. A seal that finishes after RESET no longer reaches the screen, and seals run in click order, so the spine always ends on the newest accord. With reduced motion, everything appears at once.

### Signed at Ignite

When the compile opens the accord, the altar now also signs it. ML-DSA-65 (FIPS 204), the visitor's own key, signs a canonical payload: the formula with both batches and every note → material mapping, the envelope it came from, the modulation log, the build, and the kernel source. The signature is computed over `"scale94 quintessence dossier v1\n"` followed by the payload. The bridge checks its own signature before keeping it, then wipes the secret key. The reveal gains a `✓ SIGNED · ML-DSA-65 · 3309 B · FP …` line, sized from the bytes that were actually produced. A signature that cannot be made is named (`UNSIGNED — …`) and never stops the formula from sealing. The exact signed text is stored with the kernel, so exporting it later never needs the secret key, and a rotation leaves past dossiers verifiable.

### The Dossier

The reliquary exports the opened vial as one self-contained `.html` file. It has no JavaScript: the only scripts are the signed payload and the signature as inert JSON, behind a CSP that allows nothing but inline style and data: fonts. Geist Sans and Geist Mono are embedded from /fonts/ at export time; if they can't be fetched, the dossier falls back to the system stack and still exports. It reads in this order: header, the accord as the card dreamed it, the formula for the chosen batch, what shaped it, safety, then provenance and kernel source behind `<details>`. The screen colours are obsidian and warm ash with the three layer accents, and gold is used only on the build line. The print version is black on white, keeps material rows whole, prints provenance and source in full, and adds bench tick-boxes (weighed / topped up / resting until). The safety block states the facts plainly: highly flammable, with ethanol's flash point of 13 °C closed cup (PubChem CID 702; NFPA), gloves, the working dilutions, patch-test first, keep away from eyes and children, not a cosmetic product. The author's Wiener Schmäh prose then frames them. A `.md` export carries the same sections and the same payload. Kernels compiled before signing still export, labelled `UNSIGNED — compiled before the dossier was signed`, and name no signer.

### /CRYPTOGRAPHY → Verify a Dossier

Drop or pick a dossier (.html or .md) to check it. The verifier extracts the payload, recomputes the signer's fingerprint from the keys inside it, and checks the ML-DSA-65 signature. It then renders the verified payload as plain text, never the file's own page. It says what a signature proves: *unchanged since this key signed it · a signature names a key, not a person*. It also says whether that key is the identity held in this browser. If the payload has been edited, or the key has been swapped while keeping someone else's fingerprint, the dossier reads FORGED. Edits to the visible page change nothing, because the verifier never reads it.

Still open: the pre-P3 altar stage lines still wear gold; a reveal of 18 notes takes about 8 s; and the finished-bottle solubility of ambroxide at a 1% stock is unresolved.

---

## Deployment Metrics

**Platform:** Vercel
**Pipeline:** `git push origin main`

Build system reused cache layers for Rust + React compilation.
**Deployment time:** 18 seconds

---

## System Classification

SOMA v1.1.1 is no longer a conventional web application. It functions as a browser-native post-quantum enclave combining:

- PQC cryptographic primitives
- Deterministic visualization
- Explainable tensor reasoning
- Semantic terminal interface

The platform operates as a mathematical oracle for conceptual simulation — a system where cryptographic operations become legible events, and associative reasoning is shown, not hidden.

---

**SYSTEM STATE: GOLD STABLE**
**ARS ELECTRONICA PATHWAY: OPEN**
