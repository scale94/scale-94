// Export never breaks on fonts (spec §9; P4 ruling 9).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { loadDossierFonts, _resetDossierFontsForTests, FONT_URLS } from '../dossierFonts.js';

const WOFF2 = (tag) => Uint8Array.from([0x77, 0x4f, 0x46, 0x32, ...new TextEncoder().encode(tag)]);
const ok = (bytes) => ({ ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
const b64 = (u8) => Buffer.from(u8).toString('base64');

beforeEach(() => _resetDossierFontsForTests());

describe('loadDossierFonts', () => {
  it('fetches both faces from /fonts/ and returns them as base64', async () => {
    const fetch = vi.fn(async (url) => ok(WOFF2(url.includes('Mono') ? 'mono' : 'sans')));
    const f = await loadDossierFonts({ fetch });
    expect(FONT_URLS).toEqual({ sans: '/fonts/Geist-Variable.woff2', mono: '/fonts/GeistMono-Variable.woff2' });
    expect(fetch.mock.calls.map((c) => c[0]).sort()).toEqual([FONT_URLS.sans, FONT_URLS.mono]);
    expect(f).toEqual({ sans: b64(WOFF2('sans')), mono: b64(WOFF2('mono')) });
  });

  it('a 404, a thrown fetch and a body that is not woff2 each leave that face null', async () => {
    expect(await loadDossierFonts({ fetch: async () => ({ ok: false, status: 404 }) })).toEqual({ sans: null, mono: null });
    _resetDossierFontsForTests();
    expect(await loadDossierFonts({ fetch: async () => { throw new TypeError('offline'); } })).toEqual({ sans: null, mono: null });
    _resetDossierFontsForTests();
    const html = new TextEncoder().encode('<!doctype html>');
    const r = await loadDossierFonts({ fetch: async (url) => (url.includes('Mono') ? ok(html) : ok(WOFF2('sans'))) });
    expect(r).toEqual({ sans: b64(WOFF2('sans')), mono: null });
  });

  it('is memoised: the second call fetches nothing', async () => {
    const fetch = vi.fn(async () => ok(WOFF2('x')));
    await loadDossierFonts({ fetch });
    await loadDossierFonts({ fetch });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('a failed load is not memoised: the next export tries again', async () => {
    await loadDossierFonts({ fetch: async () => { throw new TypeError('offline'); } });
    const fetch = vi.fn(async () => ok(WOFF2('x')));
    const f = await loadDossierFonts({ fetch });
    expect(f.sans).not.toBeNull();
  });
});
