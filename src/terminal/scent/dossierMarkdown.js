// dossierMarkdown.js — the raw secondary export (spec §5.5; P4 ruling 10). Pure.
// The same sections as the HTML dossier, plus the exact signed payload and the
// signature in fenced blocks, so /CRYPTOGRAPHY verifies a .md as it does a .html.
// The payload is one line of canonical JSON, so it can never close its fence.
import { parseDossierPayload, SIGN_LINES } from './dossierPayload.js';
import { SAFETY_FACTS, SAFETY_PROSE, formatShare } from './dossier.js';
import { TYPE_NAMES } from './formulaEngine.js';
import { MATERIALS } from './materials.js';

const NAME_BY_ID = new Map(MATERIALS.map((m) => [m.id, m.name]));
const LAYERS = ['top', 'heart', 'base'];
const LEGACY_LINE = 'UNSIGNED — compiled before the dossier was signed';
const FENCE = '```';
const stockText = (stock) => (stock === 1 ? 'neat' : `${+(stock * 100).toFixed(4)}% stock`);

/** A card name as a filename part: glyphs stay; spaces and reserved characters become '-'. */
const fileSlug = (name) => String(name ?? '')
  .replace(/[\s<>:"/\\|?*]+/g, '-')
  .replace(/^[-.]+|[-.]+$/g, '');

export function dossierFilename(artifact, batchKey, ext, cardName = artifact.collision?.cardName) {
  const grams = artifact.formula?.batches?.[batchKey]?.batch?.grams;
  const slug = fileSlug(cardName);
  return `quintessence-${slug ? `${slug}-` : ''}${String(artifact.hash).slice(0, 8)}-${Math.round(grams ?? 0)}g.${ext}`;
}

const unsignedLine = (signature) => (!signature || signature.reason === 'legacy'
  ? LEGACY_LINE
  : (SIGN_LINES[signature.reason] ?? SIGN_LINES.error));

const materialName = (id) => NAME_BY_ID.get(id) ?? id;

export function dossierMarkdown(payloadString, signature, batchKey = 'small') {
  const parsed = parseDossierPayload(payloadString);
  if (!parsed.ok) throw new TypeError('dossierMarkdown: not a dossier payload');
  const p = parsed.payload;
  const f = p.formula;
  const b = f.batches?.[batchKey];
  const sigBlock = signature ?? { state: 'unsigned', reason: 'legacy' };
  const strength = b?.state === 'ok'
    ? `${TYPE_NAMES[b.element] ?? p.build.element} · ${b.actualPct.toFixed(2)}% concentrate`
    : 'formula infeasible';
  const out = [];
  out.push(`# ${p.name ?? 'an unnamed accord'}`, '');
  if (typeof p.pair === 'string') out.push(`${p.pair}  `);
  out.push(`◈ BUILD 0x${String(p.build.hash).slice(0, 8).toUpperCase()} · VERDICT ${p.build.verdict}  `);
  out.push(`${p.build.element} · ${strength}  `);
  out.push(signature?.state === 'signed' ? `signed · ML-DSA-65 · fp ${signature.fp}` : unsignedLine(signature), '');

  out.push('## The accord, as the card dreamed it', '');
  for (const n of f.notes ?? []) {
    const ms = n.materials.map((m) => `${materialName(m.materialId)} ${formatShare(m.parts)}`).join(' · ');
    out.push(`- **${n.note}** (${n.cardLayer}) → ${ms}`);
  }
  out.push('');

  out.push('## The formula', '');
  if (b) {
    out.push(`${b.batch.grams.toFixed(2)} g · ${b.batch.vialMl} ml atomiser (the other batch is in the ${signature?.state === 'signed' && p.signer ? 'signed ' : ''}payload)`, '');
    if (b.state === 'ok') {
      for (const layer of LAYERS) {
        const rows = b.rows.filter((r) => r.layer === layer);
        if (!rows.length) continue;
        out.push(`### ${layer}`, '', '| material | grams | CAS | stock |', '|---|---:|---|---|');
        for (const r of rows) out.push(`| ${r.name} | ${r.grams.toFixed(2)} g | ${r.cas} | ${stockText(r.stock)} |`);
        out.push('');
      }
      out.push(`ethanol top-up ${b.alcoholGrams.toFixed(2)} g  `);
      out.push(`weighed split · top ${b.weighedSplit.top.toFixed(1)}% · heart ${b.weighedSplit.heart.toFixed(1)}% · base ${b.weighedSplit.base.toFixed(1)}%`, '');
      out.push('IFRA · fine fragrance', '');
      for (const c of b.ifra) {
        out.push(`- ${c.ok ? '✓' : '✗'} ${c.standard ?? materialName(c.materialId)} · ${c.neatPct.toFixed(4)}% of ${c.limitPct}%`);
      }
      out.push('', '- [ ] weighed', '- [ ] topped up', '- [ ] resting until ____________', '');
    } else {
      out.push(`FORMULA INFEASIBLE AT ${b.batch.grams.toFixed(2)} g — ${b.reason}`, '');
    }
  }

  out.push('## What shaped it', '');
  for (const l of b?.log ?? []) out.push(`- ${l}`);
  out.push('');

  out.push('## Safety & handling', '');
  for (const x of SAFETY_FACTS) out.push(`- **${x}**`);
  out.push('', SAFETY_PROSE, '');

  out.push('## Provenance', '');
  const e = f.envelope ?? {};
  out.push(`- sealed at /SCENT · ${e.kem} ct ${e.ctBytes} B · ${e.kdf} · ${e.aead} ${e.aeadBytes} B`);
  out.push(`- envelope fp ${e.fp}`);
  out.push(`- build ${p.build.hash} · compiled ${p.build.compiledAt}`);
  if (signature?.state === 'signed' && p.signer) {
    out.push(`- signature ${signature.alg} · ${signature.sigBytes} B · signer fp ${p.signer.fp} · pk ${signature.pkBytes} B`);
  } else {
    out.push(`- ${unsignedLine(signature)}`);
  }
  out.push('', `${FENCE}json dossier-payload`, payloadString, FENCE, '');
  out.push(`${FENCE}json dossier-signature`, JSON.stringify(sigBlock), FENCE, '');

  out.push('## Kernel source', '', `${FENCE}${FENCE.slice(0, 1)}rust`, p.source, `${FENCE}${FENCE.slice(0, 1)}`, '');
  return out.join('\n');
}
