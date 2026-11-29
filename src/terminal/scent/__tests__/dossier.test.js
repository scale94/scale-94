// The dossier (spec §9; P4 Task 3). Parsed with jsdom's DOMParser.
import { describe, it, expect, beforeAll } from 'vitest';
import { renderDossier, jsonForScript, SAFETY_FACTS, SAFETY_PROSE, formatShare } from '../dossier.js';
import { escapeHtml } from '../escapeHtml.js';
import { buildDossierPayload } from '../dossierPayload.js';
import { canonicalJson } from '../../lib/canonicalJson.js';
import { compileFixtureArtifact, FIXTURE_SIGNER, REAL_CARD, violetLeafArtifact } from './accordFixture.js';
import { expectEveryNumberFromFormula } from './formulaNumbers.js';

const FP = FIXTURE_SIGNER.fp;
const SIG = { state: 'signed', alg: 'ML-DSA-65', sig: 'c2lnbmF0dXJl', sigBytes: 3309, pkBytes: 1952, fp: FP };
const FONTS = { sans: 'U0FOUw==', mono: 'TU9OTw==' };

let artifact, payloadString, html, doc;
const parse = (h) => new DOMParser().parseFromString(h, 'text/html');
const screenCss = (d) => [...d.querySelectorAll('style')].map((s) => s.textContent).join('\n').replace(/@media print\s*\{[\s\S]*$/m, '');
const printCss = (d) => {
  const css = [...d.querySelectorAll('style')].map((s) => s.textContent).join('\n');
  const i = css.indexOf('@media print');
  return i < 0 ? '' : css.slice(i);
};

beforeAll(async () => {
  artifact = await compileFixtureArtifact();
  payloadString = buildDossierPayload(artifact, REAL_CARD.name, FIXTURE_SIGNER);
  html = renderDossier({ payloadString, signature: SIG, batchKey: 'small', fonts: FONTS });
  doc = parse(html);
});

describe('escapeHtml / jsonForScript', () => {
  it('escapes the five HTML characters', () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  });
  it('can never close a script block, and stays valid JSON', () => {
    const s = canonicalJson({ n: '</script><script>alert(1)</script>  ' });
    const out = jsonForScript(s);
    expect(out).not.toMatch(new RegExp('[<\u2028\u2029]'));
    expect(canonicalJson(JSON.parse(out))).toBe(s);
  });
});

describe('renderDossier — bench sheet, then archive', () => {
  it('a CSP that forbids everything but inline style and data: fonts sits first in <head>', () => {
    const first = doc.head.firstElementChild;
    expect(first.tagName).toBe('META');
    expect(first.getAttribute('http-equiv')).toBe('Content-Security-Policy');
    expect(first.getAttribute('content')).toBe("default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:");
  });

  it('no executable JavaScript: exactly two scripts, both application/json; no handlers, no javascript:', () => {
    const scripts = [...doc.querySelectorAll('script')];
    expect(scripts.map((s) => [s.id, s.type])).toEqual([['dossier-payload', 'application/json'], ['dossier-signature', 'application/json']]);
    for (const el of doc.querySelectorAll('*')) {
      for (const a of el.attributes) expect(a.name.startsWith('on'), `${el.tagName} ${a.name}`).toBe(false);
    }
    expect(html).not.toMatch(/javascript:/i);
  });

  it('the payload block round-trips to the exact signed string; the signature block is the signature', () => {
    const p = doc.getElementById('dossier-payload').textContent;
    expect(canonicalJson(JSON.parse(p))).toBe(payloadString);
    expect(JSON.parse(doc.getElementById('dossier-signature').textContent)).toEqual(SIG);
  });

  it('Review Focus 1: a hostile card name cannot break out', () => {
    const evil = '</script><script>alert(1)</script><img src=x onerror=alert(2)> ';
    const ps = buildDossierPayload(artifact, evil, FIXTURE_SIGNER);
    const h = renderDossier({ payloadString: ps, signature: SIG, batchKey: 'small', fonts: FONTS });
    const d = parse(h);
    expect(d.querySelectorAll('script')).toHaveLength(2);
    expect(d.querySelectorAll('img')).toHaveLength(0);
    expect(canonicalJson(JSON.parse(d.getElementById('dossier-payload').textContent))).toBe(ps);
    expect(d.querySelector('h1').textContent).toBe(evil);
  });

  it('sections in §9 order: header, accord, formula, what shaped it, safety, provenance, kernel source', () => {
    const ids = [...doc.querySelectorAll('[data-section]')].filter((e) => !e.closest('.print-only')).map((e) => e.getAttribute('data-section'));
    expect(ids).toEqual(['header', 'accord', 'formula', 'shaped', 'safety', 'provenance', 'source']);
    expect(doc.querySelector('[data-section="provenance"]').tagName).toBe('DETAILS');
    expect(doc.querySelector('[data-section="source"]').tagName).toBe('DETAILS');
  });

  it('the header names the build, verdict, element and strength', () => {
    const h = doc.querySelector('[data-section="header"]').textContent;
    expect(h).toContain(REAL_CARD.name);
    expect(h).toContain(`◈ BUILD 0x${artifact.hash.slice(0, 8).toUpperCase()}`);
    expect(h).toContain(artifact.meta.verdict);
    expect(h).toContain('EARTH');
    expect(h).toContain('Eau de Parfum');
    expect(h).toContain(`${artifact.formula.batches.small.actualPct.toFixed(2)}%`);
  });

  it('every row carries its layer colour; grams never wrap; the name truncates first', () => {
    const rows = [...doc.querySelectorAll('[data-section="formula"] .row')];
    expect(rows.length).toBe(artifact.formula.batches.small.rows.length);
    const css = screenCss(doc);
    expect(css).toMatch(/\.row\.top[^{]*\{[^}]*#6cc6d4/);
    expect(css).toMatch(/\.row\.heart[^{]*\{[^}]*#d98a46/);
    expect(css).toMatch(/\.row\.base[^{]*\{[^}]*#c8a556/);
    expect(css).toMatch(/\.grams\s*\{[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/\.name\s*\{[^}]*text-overflow:\s*ellipsis/);
    for (const r of rows) expect(['top', 'heart', 'base'].some((l) => r.classList.contains(l))).toBe(true);
  });

  it('Review Focus 4: every number in the formula section is in the signed formula', () => {
    expectEveryNumberFromFormula(doc.querySelector('[data-section="formula"]').textContent, artifact.formula);
  });

  it('the large batch shows when asked for, and names itself', () => {
    const d = parse(renderDossier({ payloadString, signature: SIG, batchKey: 'large', fonts: FONTS }));
    const f = d.querySelector('[data-section="formula"]').textContent;
    expect(f).toContain('10.00 g');
    expect(f).toContain('15 ml');
    expect(f).toContain('the other batch is in the signed payload');
  });

  it('screen colours: no white anywhere; gold only on the build line', () => {
    const css = screenCss(doc);
    expect(css.toLowerCase()).not.toMatch(/#fff\b|#ffffff|\bwhite\b(?!-space)|255,\s*255,\s*255/);
    expect(css).toMatch(/background:\s*#0b0b0f/);
    const goldRules = css.match(/[^}]*#fcd34d[^}]*\}/g) ?? [];
    expect(goldRules).toHaveLength(1);
    expect(goldRules[0]).toMatch(/^\s*\.build\s*\{/);
    expect(doc.querySelectorAll('.build')).toHaveLength(1);
  });

  it('the safety block is plain, outside any <details>, with every fact and the author\'s prose verbatim', () => {
    const s = doc.querySelector('[data-section="safety"]');
    expect(s.closest('details')).toBeNull();
    for (const f of SAFETY_FACTS) expect(s.textContent).toContain(f);
    expect(s.textContent).toContain(SAFETY_PROSE);
    expect(SAFETY_PROSE).toContain('flash point 13 °C closed cup, PubChem CID 702');
    expect(s.textContent).toMatch(/highly flammable/i);
  });

  it('print: black on white, details hidden for print-only copies, rows unbroken, bench tick-boxes', () => {
    const p = printCss(doc);
    expect(p).toMatch(/background:\s*#fff/);
    expect(p).toMatch(/color:\s*#000/);
    expect(p).toMatch(/details\s*\{[^}]*display:\s*none/);
    expect(p).toMatch(/\.print-only\s*\{[^}]*display:\s*block/);
    expect(p).toMatch(/\.row\s*\{[^}]*break-inside:\s*avoid/);
    expect(screenCss(doc)).toMatch(/\.print-only\s*\{[^}]*display:\s*none/);
    const copies = [...doc.querySelectorAll('.print-only [data-section]')].map((e) => e.getAttribute('data-section'));
    expect(copies).toEqual(['provenance', 'source']);
    expect(doc.querySelector('.print-only [data-section="source"]').textContent).toContain(artifact.source.slice(0, 200));
    const ticks = doc.querySelector('.bench-ticks').textContent;
    for (const t of ['weighed', 'topped up', 'resting until']) expect(ticks).toContain(t);
  });

  it('fonts: Geist embedded as data: woff2; a missing face falls back without breaking', () => {
    expect(html).toContain("font-family: 'Geist'");
    expect(html).toContain('data:font/woff2;base64,U0FOUw==');
    expect(html).toContain('data:font/woff2;base64,TU9OTw==');
    const d = renderDossier({ payloadString, signature: SIG, batchKey: 'small', fonts: { sans: null, mono: 'TU9OTw==' } });
    expect(d).not.toContain('U0FOUw==');
    expect(d.match(/@font-face/g)).toHaveLength(1);
    expect(d).toContain('system-ui, -apple-system, sans-serif');
    expect(d).toContain('ui-monospace, Menlo, Consolas, monospace');
    expect(d).not.toMatch(/(?<!sans-)serif\b|Georgia|Times/);
  });

  it('provenance names the primitives that ran, the envelope, the signer and the signature', () => {
    const p = doc.querySelector('[data-section="provenance"]').textContent;
    for (const t of ['ML-KEM-768', 'BLAKE3-derive_key', 'AES-256-GCM', 'ML-DSA-65', '3309 B', '1952 B', FP, FIXTURE_SIGNER.pk.slice(0, 40), 'c2lnbmF0dXJl']) {
      expect(p).toContain(t);
    }
  });

  it('unsigned: names why — a reason, or compiled before signing (ruling 6)', () => {
    const a = parse(renderDossier({ payloadString, signature: { state: 'unsigned', reason: 'no-identity' }, batchKey: 'small', fonts: FONTS }));
    expect(a.querySelector('[data-section="provenance"]').textContent).toContain('UNSIGNED — no identity is held in this browser');
    const legacy = buildDossierPayload(artifact, REAL_CARD.name, null);
    const b = parse(renderDossier({ payloadString: legacy, signature: null, batchKey: 'small', fonts: FONTS }));
    expect(b.querySelector('[data-section="provenance"]').textContent).toContain('UNSIGNED — compiled before the dossier was signed');
    expect(b.querySelector('[data-section="header"]').textContent).toContain('UNSIGNED');
    expect(JSON.parse(b.getElementById('dossier-signature').textContent)).toEqual({ state: 'unsigned', reason: 'legacy' });
    // final review M3: an unsigned dossier never calls its payload signed
    expect(b.body.textContent).not.toContain('signed payload');
    expect(b.querySelector('[data-section="formula"]').textContent).toContain('the other batch is in the payload');
  });
});

describe('the collided pair under the title', () => {
  const PAIR = 'Mercury Messenger Precession × Mycelial Network Topology';
  const withPair = (collision) => parse(renderDossier({ payloadString: buildDossierPayload({ ...artifact, collision }, '☿×MYCEL', FIXTURE_SIGNER), signature: SIG }));

  it('sits directly below the <h1>, and is part of the signed payload', () => {
    const d = withPair({ cardName: '☿×MYCEL', pair: PAIR });
    expect(d.querySelector('h1').nextElementSibling.textContent).toBe(PAIR);
    expect(JSON.parse(d.getElementById('dossier-payload').textContent).pair).toBe(PAIR);
  });

  it('is escaped', () => {
    const d = withPair({ pair: '<img src=x>' });
    expect(d.querySelector('img')).toBeNull();
    expect(d.querySelector('h1').nextElementSibling.textContent).toBe('<img src=x>');
  });

  it('an artifact without one adds no line and no payload key (legacy bytes unchanged)', () => {
    expect(withPair(undefined).querySelector('[data-part="pair"]')).toBeNull();
    expect(JSON.parse(buildDossierPayload(artifact, 'X', null))).not.toHaveProperty('pair');
    expect(buildDossierPayload({ ...artifact, collision: { cardName: 'X', pair: null } }, 'X', null)).toBe(buildDossierPayload(artifact, 'X', null));
  });
});

describe('formatShare — trace materials print their share, never 0%', () => {
  it('whole, one-decimal, two-decimal and <0.01% bands', () => {
    expect(formatShare(0.003736)).toBe('0.37%');
    expect(formatShare(0.042)).toBe('4.2%');
    expect(formatShare(0.4)).toBe('40%');
    expect(formatShare(0.00001)).toBe('<0.01%');
  });

  it('a Violet Leaf dossier prints its trace share, never " 0%"', () => {
    const va = violetLeafArtifact(artifact);
    const trace = va.formula.notes[0].materials.find((m) => m.materialId === 'methyl_octine_carbonate');
    expect(trace.parts).toBeLessThan(0.05);
    const p = buildDossierPayload(va, REAL_CARD.name, FIXTURE_SIGNER);
    const h = renderDossier({ payloadString: p, signature: SIG, batchKey: 'small', fonts: FONTS });
    const accord = parse(h).querySelector('[data-section="accord"]').textContent;
    expect(accord).toContain(formatShare(trace.parts));
    expect(accord).not.toMatch(/ 0%/);
  });
});
