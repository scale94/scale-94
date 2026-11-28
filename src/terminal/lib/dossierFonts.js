// dossierFonts.js — Geist for the dossier, fetched at export time (spec §9; P4 ruling 9).
// The .woff2 files are fetched from /fonts/ so the JS bundle never grows. Never
// rejects: a face that will not load is null and the dossier falls back to the
// system stack. A complete load is memoised for the session; a failed one is
// retried on the next export.
import { toB64 } from './bytes.js';

export const FONT_URLS = Object.freeze({ sans: '/fonts/Geist-Variable.woff2', mono: '/fonts/GeistMono-Variable.woff2' });
const WOFF2_MAGIC = [0x77, 0x4f, 0x46, 0x32]; // 'wOF2'

let memo = null;
export function _resetDossierFontsForTests() { memo = null; }

async function loadFace(url, fetchFn) {
  try {
    const res = await fetchFn(url);
    if (!res?.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length < 4 || WOFF2_MAGIC.some((b, i) => bytes[i] !== b)) return null;
    return toB64(bytes);
  } catch (_) {
    return null;
  }
}

export async function loadDossierFonts({ fetch: fetchFn = globalThis.fetch?.bind(globalThis) } = {}) {
  if (memo) return memo;
  if (typeof fetchFn !== 'function') return { sans: null, mono: null };
  const [sans, mono] = await Promise.all([loadFace(FONT_URLS.sans, fetchFn), loadFace(FONT_URLS.mono, fetchFn)]);
  const out = { sans, mono };
  if (sans && mono) memo = out;
  return out;
}
