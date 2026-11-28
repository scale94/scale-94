// dossierExport.js — the reliquary's export (P4 Task 4, rulings 6 and 8–10).
// Embeds the payload stored at ignite byte for byte; never needs the secret key.
// A legacy artifact (formula, no stored payload) is exported unsigned with a
// payload built here that names no signer. Fonts never break the export.
import { buildDossierPayload, parseDossierPayload } from '../scent/dossierPayload.js';
import { renderDossier } from '../scent/dossier.js';
import { dossierMarkdown, dossierFilename } from '../scent/dossierMarkdown.js';
import { loadDossierFonts } from './dossierFonts.js';

export async function buildDossierExport(artifact, batchKey, ext, { loadFonts = loadDossierFonts } = {}) {
  const payloadString = artifact.dossierPayload
    ?? buildDossierPayload(artifact, artifact.collision?.cardName ?? null, null);
  const signature = artifact.signature ?? null;
  const parsed = parseDossierPayload(payloadString);
  const filename = dossierFilename(artifact, batchKey, ext, parsed.ok ? parsed.payload.name : null);
  if (ext === 'md') {
    return { filename, mime: 'text/markdown', text: dossierMarkdown(payloadString, signature, batchKey) };
  }
  let fonts = { sans: null, mono: null };
  try { fonts = await loadFonts(); } catch (_) { /* the fallback stack applies */ }
  return { filename, mime: 'text/html', text: renderDossier({ payloadString, signature, batchKey, fonts }) };
}

/** Hand the visitor a file. */
export function saveFile({ filename, mime, text }) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  // Attached while clicked, and the URL outlives the click: some Safari and older
  // Firefox builds abort a download from a detached anchor or a revoked URL.
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.style.display = 'none';
  document.body.appendChild(a);
  try { a.click(); } finally { a.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
