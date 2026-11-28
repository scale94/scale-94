// A Block VII collision names both nodes: on the card, in the signed payload,
// and in the dossier's title.
import { describe, it, expect, beforeAll } from 'vitest';
import { PLANET_DOMAINS, domainById } from '../domains.js';
import { buildPerfumeCard, PERF_NOTES } from '../perfumeCard.js';
import { buildDossierPayload } from '../../scent/dossierPayload.js';
import { renderDossier } from '../../scent/dossier.js';
import { compileFixtureArtifact } from '../../scent/__tests__/accordFixture.js';
import { FIXTURES } from './fixtures.js';

const cardFor = (a, b, dom) => buildPerfumeCard(a, b, {
  ...FIXTURES[0].result,
  accord: { ...FIXTURES[0].result.accord, dominant: { id: dom } },
  chimeraName: `${domainById(a).short}×${domainById(b).short}`,
});
const DOMS = Object.keys(PERF_NOTES.top);

describe('Block VII collisions keep both node labels', () => {
  it('Sun × PROUST and Mercury × MYCEL', () => {
    expect(cardFor(70, 50, 'citrus').name).toBe('☉×PROUST');
    expect(cardFor(71, 4, 'citrus').name).toBe('☿×MYCEL');
  });

  it.each(PLANET_DOMAINS.map((d) => [d.short, d.id]))(
    '%s: both orders, every dominant family (interference included)',
    (short, id) => {
      for (const dom of DOMS) {
        expect(cardFor(id, 4, dom).name, dom).toBe(`${short}×MYCEL`);
        expect(cardFor(4, id, dom).name, dom).toBe(`MYCEL×${short}`);
      }
    },
  );

  it('planet × planet', () => {
    expect(cardFor(70, 71, 'floral').name).toBe('☉×☿');
  });

  it('the interference identity itself is kept on the card', () => {
    expect(cardFor(70, 50, 'floral').interference?.label).toBe('ROMANTIC');
  });

  describe('through to the dossier', () => {
    let doc;
    beforeAll(async () => {
      const payloadString = buildDossierPayload(await compileFixtureArtifact(), cardFor(70, 50, 'citrus').name, null);
      doc = new DOMParser().parseFromString(renderDossier({ payloadString }), 'text/html');
    });
    it('<title> and <h1> carry A×B', () => {
      expect(doc.title).toBe('☉×PROUST — quintessence dossier');
      expect(doc.querySelector('h1').textContent).toBe('☉×PROUST');
    });
  });
});
