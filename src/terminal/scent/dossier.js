// dossier.js — the take-home dossier (spec §9; scent-aether P4 Task 3).
//
// (payloadString, signature, batchKey, fonts) → one self-contained HTML file.
// Pure. Inline CSS, NO JavaScript: the only <script> elements are inert
// application/json data (the exact signed payload, the signature), and a CSP
// meta forbids everything but inline style and data: fonts. The visible page
// is rendered from the parsed payload — every string escaped — never from the
// artifact. Order (§9): header → the accord as the card dreamed it → the
// formula → what shaped it → safety → <details> provenance → <details> kernel
// source. Print: black on white, rows unbroken, bench tick-boxes, and
// print-only copies of the two <details> (a closed <details> cannot be opened
// for print by CSS alone in every browser).
import { escapeHtml as esc } from './escapeHtml.js';
import { parseDossierPayload, SIGN_LINES } from './dossierPayload.js';
import { TYPE_NAMES } from './formulaEngine.js';
import { MATERIALS } from './materials.js';

const NAME_BY_ID = new Map(MATERIALS.map((m) => [m.id, m.name]));
const LAYERS = ['top', 'heart', 'base'];
export const CSP = "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:";
const SANS = "'Geist', system-ui, -apple-system, sans-serif";
const MONO = "'Geist Mono', ui-monospace, Menlo, Consolas, monospace";

/** Plain safety facts (spec §7.4) — always shown, never inside <details>. */
export const SAFETY_FACTS = Object.freeze([
  'Highly flammable — ethanol, flash point 13 °C closed cup (PubChem CID 702; NFPA, Fire Protection Guide to Hazardous Materials, 14th ed.)',
  'Wear gloves',
  'Follow the working dilutions exactly',
  'Patch-test first',
  'Keep away from eyes and children',
  'Not a cosmetic product',
]);

/** The author's Wiener Schmäh safety prose (supplied 2026-11-28), verbatim. */
export const SAFETY_PROSE = 'You are working with high-proof ethanol (flash point 13 °C closed cup, PubChem CID 702; NFPA, Fire Protection Guide to Hazardous Materials, 14th ed.), which ignites significantly faster than creative enthusiasm. Keep it away from open flames, heat sources, eyes, and children. Wear gloves, follow the exact working dilutions above, and patch-test first – one person\'s transcendence is another\'s Victorian railway station, and occasionally a mild rash. Every CAS number and IFRA ceiling above is real; this is an experimental bench formula, not a cosmetic product.';

const LEGACY_LINE = 'UNSIGNED — compiled before the dossier was signed';

// Share of a note's total (a fraction). Trace materials never print as 0%:
// ≥ 5 % whole, ≥ 1 % one decimal, ≥ 0.01 % two decimals, anything smaller "<0.01%".
// Exactly 0 keeps the old whole-number form ("0%"); baseAccord never emits a zero part.
export function formatShare(fraction) {
  const pct = fraction * 100;
  if (fraction >= 0.05) return `${pct.toFixed(0)}%`;
  if (fraction >= 0.01) return `${pct.toFixed(1)}%`;
  if (fraction >= 0.0001) return `${pct.toFixed(2)}%`;
  if (fraction > 0) return '<0.01%';
  return `${pct.toFixed(0)}%`;
}

/** JSON text that can sit inside <script type="application/json"> and never close it. */
export function jsonForScript(jsonString) {
  // The separators are built from char codes so this source stays pure ASCII.
  return jsonString
    .replace(/</g, '\\u003c')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
}

const stockText = (stock) => (stock === 1 ? 'neat' : `${+(stock * 100).toFixed(4)}% stock`);
const fmtFp = (fp) => String(fp).match(/.{1,4}/g)?.join(' ') ?? '';

function unsignedLine(signature) {
  if (!signature || signature.reason === 'legacy') return LEGACY_LINE;
  return SIGN_LINES[signature.reason] ?? SIGN_LINES.error;
}

function css(fonts) {
  const faces = [
    fonts?.sans ? `@font-face { font-family: 'Geist'; src: url(data:font/woff2;base64,${fonts.sans}) format('woff2'); font-weight: 100 900; font-display: swap; }` : '',
    fonts?.mono ? `@font-face { font-family: 'Geist Mono'; src: url(data:font/woff2;base64,${fonts.mono}) format('woff2'); font-weight: 100 900; font-display: swap; }` : '',
  ].filter(Boolean).join('\n');
  return `${faces}
* { box-sizing: border-box; }
html { background: #0b0b0f; }
body { margin: 0; background: #0b0b0f; color: #d6d3d1; font-family: ${SANS}; font-size: 15px; line-height: 1.55; }
main { max-width: 44rem; margin: 0 auto; padding: 28px 16px 64px; }
h1 { font-size: 1.6rem; font-weight: 500; margin: 0 0 6px; color: #d6d3d1; overflow-wrap: anywhere; }
h2 { font-family: ${MONO}; font-size: 0.7rem; font-weight: 500; letter-spacing: 0.25em; text-transform: uppercase; color: #71717a; margin: 32px 0 10px; }
.mono, .meta, .grams, .log, pre, .prov, .split, .topup, .ifra, .batch { font-family: ${MONO}; }
.build { color: #fcd34d; font-family: ${MONO}; font-size: 0.75rem; letter-spacing: 0.2em; }
.sub { color: #a8a29e; font-family: ${MONO}; font-size: 0.75rem; letter-spacing: 0.12em; }
.muted { color: #71717a; }
.note { margin: 2px 0; }
.note .n { font-weight: 500; }
.note.top .n { color: #6cc6d4; } .note.heart .n { color: #d98a46; } .note.base .n { color: #c8a556; }
.note .m { color: #a8a29e; font-size: 0.85rem; }
.batch { color: #a8a29e; font-size: 0.8rem; margin-bottom: 8px; }
.layer { font-family: ${MONO}; font-size: 0.7rem; letter-spacing: 0.2em; text-transform: uppercase; color: #71717a; margin: 14px 0 4px; }
.row { margin: 0 0 6px; }
.row.top { color: #6cc6d4; } .row.heart { color: #d98a46; } .row.base { color: #c8a556; }
.line { display: flex; align-items: baseline; min-width: 0; }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.lead { flex: 1 1 auto; min-width: 1rem; border-bottom: 1px dotted #71717a; margin: 0 6px; }
.grams { white-space: nowrap; flex: 0 0 auto; }
.meta { color: #71717a; font-size: 0.7rem; }
.topup { margin-top: 12px; color: #d6d3d1; font-size: 0.85rem; }
.split, .ifra, .log { color: #a8a29e; font-size: 0.8rem; }
.ifra .bad { color: #fda4af; }
.safety { border-left: 2px solid #d98a46; padding: 4px 0 4px 14px; }
.safety ul { margin: 0 0 10px; padding-left: 1.1rem; }
.safety li { color: #d6d3d1; }
.safety p { color: #a8a29e; margin: 0; }
details { margin-top: 24px; border-top: 1px solid #27272a; padding-top: 8px; }
summary { cursor: pointer; font-family: ${MONO}; font-size: 0.7rem; letter-spacing: 0.25em; text-transform: uppercase; color: #71717a; }
.prov { color: #a8a29e; font-size: 0.72rem; overflow-wrap: anywhere; }
.prov div { margin: 3px 0; }
pre { color: #a8a29e; font-size: 0.7rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.print-only { display: none; }
.bench-ticks { display: none; }
@media print {
  html, body { background: #fff; color: #000; }
  body * { color: #000 !important; border-color: #000 !important; }
  main { max-width: none; padding: 0; }
  details { display: none; }
  .print-only { display: block; }
  .bench-ticks { display: block; margin-top: 18px; font-family: ${MONO}; font-size: 0.8rem; }
  .row { break-inside: avoid; }
  .note, .safety, .prov div { break-inside: avoid; }
}`;
}

function header(p, b, signature) {
  const el = p.build.element;
  const strength = b?.state === 'ok'
    ? `${TYPE_NAMES[b.element] ?? el} · ${b.actualPct.toFixed(2)}% concentrate`
    : 'formula infeasible';
  const signed = signature?.state === 'signed'
    ? `signed · ML-DSA-65 · fp ${fmtFp(signature.fp)}`
    : unsignedLine(signature);
  return `<header data-section="header">
<h1>${esc(p.name ?? 'an unnamed accord')}</h1>
${typeof p.pair === 'string' ? `<div class="sub" data-part="pair">${esc(p.pair)}</div>
` : ''}<div class="build">${esc(`◈ BUILD 0x${String(p.build.hash).slice(0, 8).toUpperCase()} · VERDICT ${p.build.verdict}`)}</div>
<div class="sub">${esc(`${el} · ${strength}`)}</div>
<div class="sub">${esc(signed)}</div>
</header>`;
}

function accord(f) {
  const notes = (f.notes ?? []).map((n) => {
    const ms = n.materials.map((m) => `${NAME_BY_ID.get(m.materialId) ?? m.materialId} ${formatShare(m.parts)}`).join(' · ');
    return `<div class="note ${esc(n.cardLayer)}"><span class="n">${esc(n.note)}</span> <span class="muted">→</span> <span class="m">${esc(ms)}</span></div>`;
  }).join('\n');
  return `<section data-section="accord"><h2>The accord, as the card dreamed it</h2>
${notes}
<p class="muted" style="font-size:0.8rem">Poetry on the card, chemistry in the seal: each note is answered by the kit materials beside it.</p>
</section>`;
}

function rowHtml(r) {
  return `<div class="row ${esc(r.layer)}"><div class="line"><span class="name">${esc(r.name)}</span><span class="lead" aria-hidden="true"></span><span class="grams">${esc(`${r.grams.toFixed(2)} g`)}</span></div><div class="meta">${esc(`CAS ${r.cas} · ${stockText(r.stock)}`)}</div></div>`;
}

function formulaSection(f, batchKey, signed) {
  const b = f.batches?.[batchKey];
  const other = Object.keys(f.batches ?? {}).some((k) => k !== batchKey);
  if (!b) return '<section data-section="formula"><h2>The formula</h2><p>no batch</p></section>';
  const label = `${b.batch.grams.toFixed(2)} g · ${b.batch.vialMl} ml atomiser`;
  const head = `<div class="batch">${esc(label)}${other ? ` · the other batch is in the ${signed ? 'signed ' : ''}payload` : ''}</div>`;
  if (b.state !== 'ok') {
    return `<section data-section="formula"><h2>The formula</h2>${head}<p>${esc(`FORMULA INFEASIBLE AT ${b.batch.grams.toFixed(2)} g — ${b.reason}`)}</p></section>`;
  }
  const layers = LAYERS.map((layer) => {
    const rows = b.rows.filter((r) => r.layer === layer);
    return rows.length ? `<div class="layer">${layer}</div>\n${rows.map(rowHtml).join('\n')}` : '';
  }).join('\n');
  const ifra = b.ifra.map((c) => `<div class="${c.ok ? '' : 'bad'}">${esc(`${c.ok ? '✓' : '✗'} ${c.standard ?? NAME_BY_ID.get(c.materialId) ?? c.materialId} · ${c.neatPct.toFixed(4)}% of ${c.limitPct}%`)}</div>`).join('\n');
  return `<section data-section="formula"><h2>The formula</h2>
${head}
${layers}
<div class="topup">${esc(`ethanol top-up ${b.alcoholGrams.toFixed(2)} g`)}</div>
<div class="split">${esc(`weighed split · top ${b.weighedSplit.top.toFixed(1)}% · heart ${b.weighedSplit.heart.toFixed(1)}% · base ${b.weighedSplit.base.toFixed(1)}%`)}</div>
<div class="layer">IFRA · fine fragrance</div>
<div class="ifra">${ifra}</div>
<div class="bench-ticks"><div>☐ weighed</div><div>☐ topped up</div><div>☐ resting until ____________</div></div>
</section>`;
}

function shaped(f, batchKey) {
  const b = f.batches?.[batchKey];
  const lines = (b?.log ?? []).map((l) => `<div>${esc(l)}</div>`).join('\n');
  return `<section data-section="shaped"><h2>What shaped it</h2><div class="log">${lines}</div></section>`;
}

function safety() {
  return `<section data-section="safety" class="safety"><h2>Safety &amp; handling</h2>
<ul>${SAFETY_FACTS.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
<p>${esc(SAFETY_PROSE)}</p>
</section>`;
}

function provenanceBody(p, signature) {
  const e = p.formula.envelope ?? {};
  const lines = [
    `sealed at /SCENT · ${e.kem} ct ${e.ctBytes} B · ${e.kdf} · ${e.aead} ${e.aeadBytes} B`,
    `envelope fp ${e.fp}`,
    `build ${p.build.hash} · compiled ${p.build.compiledAt}`,
  ];
  if (signature?.state === 'signed' && p.signer) {
    lines.push(`signature ${signature.alg} · ${signature.sigBytes} B · over "scale94 quintessence dossier v1" ‖ the payload`);
    lines.push(`signer fp ${p.signer.fp}`);
    lines.push(`pk ${signature.pkBytes} B · ${p.signer.pk}`);
    lines.push(`sig ${signature.sig}`);
  } else {
    lines.push(unsignedLine(signature));
  }
  return lines.map((l) => `<div>${esc(l)}</div>`).join('\n');
}

const provenance = (p, signature, tag) => (tag === 'details'
  ? `<details data-section="provenance"><summary>Provenance</summary><div class="prov">${provenanceBody(p, signature)}</div></details>`
  : `<section data-section="provenance"><h2>Provenance</h2><div class="prov">${provenanceBody(p, signature)}</div></section>`);
const source = (p, tag) => (tag === 'details'
  ? `<details data-section="source"><summary>Kernel source</summary><pre>${esc(p.source)}</pre></details>`
  : `<section data-section="source"><h2>Kernel source</h2><pre>${esc(p.source)}</pre></section>`);

/**
 * Render the dossier. `signature` is the artifact's stored signature
 * ({state:'signed',…} | {state:'unsigned',reason}) or null for a legacy artifact.
 */
export function renderDossier({ payloadString, signature = null, batchKey = 'small', fonts = {} }) {
  const parsed = parseDossierPayload(payloadString);
  if (!parsed.ok) throw new TypeError('renderDossier: not a dossier payload');
  const p = parsed.payload;
  const sigBlock = signature ?? { state: 'unsigned', reason: 'legacy' };
  const b = p.formula.batches?.[batchKey];
  const title = `${p.name ?? 'accord'} — quintessence dossier`;
  return `<!doctype html>
<html lang="en">
<head>
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>${esc(title)}</title>
<style>
${css(fonts)}
</style>
</head>
<body>
<main>
${header(p, b, signature)}
${accord(p.formula)}
${formulaSection(p.formula, batchKey, signature?.state === 'signed' && !!p.signer)}
${shaped(p.formula, batchKey)}
${safety()}
${provenance(p, signature, 'details')}
${source(p, 'details')}
<div class="print-only">
${provenance(p, signature, 'section')}
${source(p, 'section')}
</div>
</main>
<script type="application/json" id="dossier-payload">${jsonForScript(payloadString)}</script>
<script type="application/json" id="dossier-signature">${jsonForScript(JSON.stringify(sigBlock))}</script>
</body>
</html>
`;
}
