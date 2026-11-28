// dossierExtract.js — find the signed payload and the signature in a dossier
// file, .html or .md (P4 ruling 11). Pure, text only: the file's HTML is never
// parsed into a document, rendered or executed.
//
// .html: <script type="application/json" id="dossier-payload|dossier-signature">.
//   Inside those blocks every `<` is escaped (<), so the first `</script>`
//   after the opening tag is the real end.
// .md:   ```json dossier-payload / ```json dossier-signature fences, one line each.
const HTML_BLOCK = (id) => new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`);
const MD_BLOCK = (id) => new RegExp('```json ' + id + '\\r?\\n(.*)\\r?\\n```');

/** text → { payloadText, signatureText } | null */
export function extractDossierBlocks(text) {
  if (typeof text !== 'string') return null;
  for (const block of [HTML_BLOCK, MD_BLOCK]) {
    const p = text.match(block('dossier-payload'));
    const s = text.match(block('dossier-signature'));
    if (p && s) return { payloadText: p[1], signatureText: s[1] };
  }
  return null;
}
