// mercuryTabReliquary.test.jsx — the Kernel of Quintessence as /MERCURY actually mounts it: MercuryTab →
// Unfold → ReliquaryView → FormulaBench, through a Phase 2 hand-off. Only the GL stage and the panels around
// it are stubbed; the reliquary, its header and the dossier wiring are the real ones.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { stub, HANDOFF, saved } = vi.hoisted(() => ({
  stub: (name) => ({ default: () => null, name }),
  HANDOFF: { current: null },
  saved: [],
}));
vi.mock('../../mercury/MercuryCanvas', () => stub('canvas'));
vi.mock('../../mercury/MercuryControls', () => stub('controls'));
vi.mock('../../mercury/InstrumentsPanel', () => stub('instruments'));
vi.mock('../../mercury/SlowNoonDial', () => stub('dial'));
vi.mock('../../mercury/CastleGrid', () => stub('castles'));
vi.mock('../../mercury/CosmosRegistry', () => stub('registry'));
vi.mock('../../mercury/ObservationMatrix', () => stub('matrix'));
vi.mock('../../mercury/CompiledMercuryKernel', () => stub('bypass'));
vi.mock('../../mercury/useMercuryState', () => ({ useMercuryState: () => null }));

// The altar: a button that hands Phase 2 over exactly as the real one does at stage 6.
vi.mock('../../mercury/QuintessenceAltar', () => ({
  default: function AltarStub({ onReveal }) {
    // Stage 6: the kernel is stored, then Phase 2 is handed over in the same tick.
    const seal = () => { localStorage.setItem(HANDOFF.key, HANDOFF.json); onReveal(HANDOFF.current); };
    return <button type="button" data-testid="altar-seal" onClick={seal}>seal</button>;
  },
}));
// The reveal's timeline is pinned in accordReveal.test.jsx; here it ends when told to.
vi.mock('../../mercury/AccordReveal', async (orig) => ({
  ...(await orig()),
  default: function RevealStub({ onDone }) {
    return <button type="button" data-testid="reveal-finish" onClick={() => onDone()}>finish</button>;
  },
}));
// The download itself: the real builder runs, only the browser save is caught.
vi.mock('../../lib/dossierExport', async (orig) => ({ ...(await orig()), saveFile: (f) => saved.push(f) }));

import MercuryTab from '../MercuryTab';
import { STORAGE_KEY } from '../../quintessence/sealedArtifact';
import { compileFixtureArtifact } from '../../scent/__tests__/accordFixture';
import tabSrc from '../MercuryTab.jsx?raw';
import reliquarySrc from '../../quintessence/ReliquaryView.jsx?raw';

let container, root;
beforeEach(() => {
  localStorage.clear();
  saved.length = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });

async function sealThroughTheTab() {
  const artifact = await compileFixtureArtifact();
  HANDOFF.key = STORAGE_KEY;
  HANDOFF.json = JSON.stringify(artifact);
  HANDOFF.current = { hash: artifact.hash, aeadBytes: new Uint8Array([1, 2, 3]), signature: null };
  vi.useFakeTimers();
  act(() => { root.render(<MercuryTab onNavigateTab={() => {}} />); });
  act(() => { container.querySelector('[data-testid="altar-seal"]').click(); });
  expect(container.querySelector('[data-testid="kernel-scroll"]').dataset.phase).toBe('reveal');
  act(() => { container.querySelector('[data-testid="reveal-finish"]').click(); });
  act(() => { vi.advanceTimersByTime(800); }); // the reveal's fade out, then the unfold's clip
  return artifact;
}
const header = () => container.querySelector('#kernel-of-quintessence > div');
const buttonsIn = (el) => [...el.querySelectorAll('button')];

describe('/MERCURY — the settled Kernel of Quintessence header', () => {
  it('carries ↓ dossier .html and ↓ .md beside the batch buttons, shown, once Phase 2 settles', async () => {
    await sealThroughTheTab();
    expect(container.querySelector('[data-testid="kernel-scroll"]').dataset.phase).toBe('done');
    const toolbar = container.querySelector('[data-testid="bench-toolbar"]');
    expect(header().contains(toolbar)).toBe(true);
    const labels = buttonsIn(toolbar).map((b) => b.textContent.trim());
    expect(labels).toEqual(['7.00 g / 10 ml', '10.00 g / 15 ml', '↓ dossier .html', '↓ .md']);
    // beside them, not pushed to the far edge
    for (const b of buttonsIn(toolbar)) expect(b.className).not.toContain('ml-auto');
    // revealed: the header controls are no longer held hidden
    expect(toolbar.parentElement.style.visibility).toBe('visible');
    expect(toolbar.parentElement.style.opacity).toBe('1');
  });

  it('both export buttons write a dossier through the real builder', async () => {
    const artifact = await sealThroughTheTab();
    vi.useRealTimers();
    const [html, md] = buttonsIn(container.querySelector('[data-testid="bench-toolbar"]')).slice(2);
    await act(async () => { html.click(); });
    await act(async () => { md.click(); });
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[0].filename).toMatch(/\.html$/);
    expect(saved[1].filename).toMatch(/\.md$/);
    expect(saved[0].filename).toContain(artifact.hash.slice(0, 8));
    expect(container.textContent).not.toContain('THE DOSSIER COULD NOT BE WRITTEN');
  });
});

describe('/MERCURY — the reliquary never outgrows the page, never traps the wheel', () => {
  it('the unfold grid pins its one column to the page width (a phone saw the block widen past the screen)', () => {
    expect(tabSrc).toContain("gridTemplateColumns: 'minmax(0, 1fr)'");
    expect(tabSrc).toContain('minHeight: 0, minWidth: 0');
  });

  it('the Rust source scrolls only sideways and hands vertical wheels on; nothing in the block contains overscroll', async () => {
    await sealThroughTheTab();
    const pre = container.querySelector('[data-testid="kernel-source"]');
    expect(pre.className).toContain('kq-code');
    expect(pre.className).not.toMatch(/kq-scroll|overflow-y-auto|overflow-auto/);
    expect(reliquarySrc).toMatch(/\.kq-code \{ overflow-x: auto; overflow-y: hidden; \}/);
    expect(reliquarySrc).not.toMatch(/overscroll-behavior:\s*contain/);
  });
});
