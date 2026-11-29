// src/terminal/quintessence/__tests__/formulaBench.test.jsx — the bench's note line
// prints trace shares as formatShare does, never as "0%" (Task 6 fix round 1).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import FormulaBench from '../FormulaBench';
import { formatShare } from '../../scent/dossier';
import { compileFixtureArtifact, violetLeafArtifact } from '../../scent/__tests__/accordFixture.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container = null;
let root = null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  container = null;
});

describe('FormulaBench — the card dreamed · the kit answered', () => {
  it('prints a Violet Leaf trace share, never 0%', async () => {
    const va = violetLeafArtifact(await compileFixtureArtifact());
    const trace = va.formula.notes[0].materials.find((m) => m.materialId === 'methyl_octine_carbonate');
    act(() => { root.render(<FormulaBench formula={va.formula} />); });
    const text = container.textContent;
    expect(text).toContain(formatShare(trace.parts));
    expect(text).not.toMatch(/ 0%/);
  });
});
