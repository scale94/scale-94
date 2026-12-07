// src/terminal/quintessence/__tests__/quintessenceAltar.test.jsx — the living altar (spec §5–6).
// Smoke-level: wet/dry from the witness, click always navigates, the armed
// prompt names the gesture. No compile-flow simulation (timers + wasm not worth mocking).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import QuintessenceAltar from '../../mercury/QuintessenceAltar';
import { setTrend, setCouncil, setPhase, reconcileScent, markScentBroken, _resetSpineForTests, getSpine } from '../spineStore';
import { sealScentForTests, FX_ENVELOPE } from './scentFixture';
import { emit, subscribe, _resetForTests as resetBus } from '../../../observatory/observatoryBus';
import { compileKernel } from '../compileKernel';
import { launchCloud, _resetCloudsForTests } from '../../sol/cloudStore';
import { openAccordForAltar, ALTAR_LINES } from '../../lib/openAccordForAltar';
import { signDossier } from '../../lib/signDossier';
import { STORAGE_KEY } from '../sealedArtifact';

// Ignition doubles: the real engine is wasm, the real compile is crypto.subtle.
vi.mock('../engineWitness', async (orig) => ({ ...(await orig()), witnessEngine: vi.fn(async () => ({ stub: true })) }));
vi.mock('../compileKernel', async (orig) => ({
  ...(await orig()),
  compileKernel: vi.fn(async () => ({ hash: 'abc123def456', meta: { element: 'FIRE' }, text: 'k' })),
}));

// The accord opens through the P3 bridge (real crypto pinned in openAccordForAltar.test.js).
const OPENED_SALT = { current: null };
vi.mock('../../lib/openAccordForAltar', async (orig) => {
  // Imported here, at factory time: a dynamic import inside the mock would
  // resolve on real I/O while the fake timers race ahead.
  const { REAL_ACCORD, ENVELOPE_META } = await import('../../scent/__tests__/accordFixture');
  return {
    ...(await orig()),
    openAccordForAltar: vi.fn(async () => {
      OPENED_SALT.current = Uint8Array.from({ length: 32 }, (_, i) => i + 1);
      return { state: 'ok', baseAccord: REAL_ACCORD, salt: OPENED_SALT.current, envelopeMeta: ENVELOPE_META };
    }),
  };
});

// Signing is pinned with real WASM in signDossier.test.js; here a stub (P4 Task 2).
const SIGNED = { state: 'signed', alg: 'ML-DSA-65', sig: 'c2ln', sigBytes: 3309, pkBytes: 1952, fp: '0123456789abcdef0123456789abcdef' };
vi.mock('../../lib/signDossier', async (orig) => ({
  ...(await orig()),
  signDossier: vi.fn(async () => ({ dossierPayload: '{"signed":"payload"}', signature: SIGNED })),
}));

// The reveal no longer prints at the altar: it is handed to the host (onReveal) and pinned in reliquaryView.test.jsx.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ELEMENT_IDS = ['FIRE', 'AIR', 'EARTH', 'WATER'];

let container = null;
let root = null;
let onNavigate = null;
let onReveal = null;

function sealButtons() {
  return [...container.querySelectorAll('button')]
    .filter(b => ELEMENT_IDS.some(id => b.textContent.includes(id)));
}
function sealFor(id) {
  return sealButtons().find(b => b.textContent.includes(id));
}
function mirrorRows() {
  return [...container.querySelectorAll('[data-testid="spine-mirror"] button')];
}
function mirrorRowFor(field) {
  return mirrorRows().find(b => b.textContent.includes(field));
}
function completeSpine() {
  act(() => {
    setTrend({ label: 'degrowth', velocity: 0.9 });
    setCouncil({ pair: ['OSTROM', 'WIENER'], directive: 'test directive', trajectory: 'FOUNDATION', paradoxCount: 2 });
    setPhase('SMOKE DISSOLUTION');
    sealScentForTests();
  });
}

beforeEach(() => {
  _resetSpineForTests();
  resetBus();
  localStorage.clear();
  onNavigate = vi.fn();
  onReveal = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(<QuintessenceAltar onNavigate={onNavigate} onReveal={onReveal} />); });
});

afterEach(() => {
  act(() => { root.unmount(); });
  container.remove();
  _resetSpineForTests();
  resetBus();
});

describe('QuintessenceAltar — the living altar', () => {
  it('empty spine: four None rows name their houses — and the seals are NEVER disabled', () => {
    const text = container.textContent;
    expect(text).not.toContain('SPINE INCOMPLETE');
    expect(mirrorRows()).toHaveLength(4);
    expect(text).toContain('sealed accord');
    expect(text).toContain('→ the scent house holds it');
    expect(text).toContain('narcos payload');
    expect(text).toContain('friction pair');
    expect(text).toContain('dryness');
    expect(text).toContain('→ the bsky house holds it');
    expect(text).toContain('→ the accretion house holds it');
    expect(text).toContain('→ the lunar house holds it');
    const seals = sealButtons();
    expect(seals).toHaveLength(4);
    for (const b of seals) expect(b.disabled).toBe(false);
  });

  it('an unmarked vertebra is an invitation, not an error — nothing renders red', () => {
    expect(container.querySelector('[class*="red-"]')).toBeNull();
  });

  it('no progress counter — the shape is the count (spec §2)', () => {
    act(() => { setTrend({ label: 'degrowth', velocity: 0.9 }); });
    expect(container.textContent).not.toMatch(/\d\s*(of|\/)\s*\d/);
  });

  it('partial spine: Some carries the value and its provenance, the gaps name their house', () => {
    act(() => { setTrend({ label: 'gaza ceasefire', velocity: 0.4 }); });
    const text = container.textContent;
    expect(text).toContain('Some("gaza ceasefire")');
    expect(text).toContain('✦ marked at /BSKY');
    expect(text).toContain('→ the accretion house holds it');
    expect(text).toContain('→ the lunar house holds it');
  });

  it('a council pair reads unquoted — a pair is not a string literal', () => {
    act(() => {
      setCouncil({ pair: ['hunger', 'mercy'], directive: 'd', trajectory: 'FOUNDATION', paradoxCount: 0 });
    });
    expect(container.textContent).toContain('Some(hunger × mercy)');
  });

  it('clicking an unmarked row walks to the house that fills it', () => {
    act(() => { mirrorRowFor('dryness').click(); });
    expect(onNavigate).toHaveBeenCalledWith('lunar');
  });

  it('clicking a marked row walks back to re-mark it', () => {
    act(() => { setTrend({ label: 'degrowth', velocity: 0.9 }); });
    act(() => { mirrorRowFor('narcos payload').click(); });
    expect(onNavigate).toHaveBeenCalledWith('bsky');
  });

  it('three marks without a sealed accord do not arm the altar; the scent row names its house', () => {
    act(() => {
      setTrend({ label: 'degrowth', velocity: 0.9 });
      setCouncil({ pair: ['OSTROM', 'WIENER'], directive: 'd', trajectory: 'FOUNDATION', paradoxCount: 2 });
      setPhase('SMOKE DISSOLUTION');
    });
    expect(container.textContent).not.toContain('ALTAR ARMED');
    act(() => { mirrorRowFor('sealed accord').click(); });
    expect(onNavigate).toHaveBeenCalledWith('scaling');
  });

  it('an orphaned seal reads absent and names why — the altar disarms', () => {
    completeSpine();
    expect(container.textContent).toContain('ALTAR ARMED');
    act(() => { reconcileScent(null); });
    expect(container.textContent).not.toContain('ALTAR ARMED');
    expect(container.textContent).toContain('SEAL ORPHANED — the key evaporated');
    expect(mirrorRowFor('sealed accord').getAttribute('aria-label')).toContain('SEAL ORPHANED — the key evaporated');
  });

  it('a broken seal reads absent and names why — the altar disarms (P3)', () => {
    completeSpine();
    act(() => { markScentBroken(); });
    expect(container.textContent).not.toContain('ALTAR ARMED');
    expect(container.textContent).toContain('SEAL BROKEN — the accord would not open');
    expect(mirrorRowFor('sealed accord').getAttribute('aria-label')).toContain('SEAL BROKEN — the accord would not open');
  });

  it('a long trend label is truncated — the mirror is a row, not a paragraph', () => {
    act(() => { setTrend({ label: 'x'.repeat(60), velocity: 0.5 }); });
    expect(container.textContent).toContain('…');
    expect(container.textContent).not.toContain('x'.repeat(60));
  });

  it('every row carries an aria-label — the hue is decoration, the label is the fact', () => {
    const labels = mirrorRows().map(b => b.getAttribute('aria-label'));
    expect(labels).toHaveLength(4);
    for (const l of labels) expect(l).toBeTruthy();
    expect(labels.some(l => l.includes('unmarked') && l.includes('the lunar house'))).toBe(true);
  });

  it('click always navigates to the element house — never ignites', () => {
    act(() => { sealFor('FIRE').click(); });
    expect(onNavigate).toHaveBeenCalledWith('art');
    act(() => { sealFor('WATER').click(); });
    expect(onNavigate).toHaveBeenCalledWith('ledger');
    act(() => { sealFor('AIR').click(); });
    expect(onNavigate).toHaveBeenCalledWith('transmission');
    act(() => { sealFor('EARTH').click(); });
    expect(onNavigate).toHaveBeenCalledWith('ecocide');
  });

  it('seals are dry until their house is visited, then wet (live via the bus)', () => {
    expect(sealFor('FIRE').getAttribute('data-wet')).toBe('false');
    act(() => { emit('gaze', 'tab_navigated', { tab: 'art' }); });
    expect(sealFor('FIRE').getAttribute('data-wet')).toBe('true');
    expect(sealFor('WATER').getAttribute('data-wet')).toBe('false');
  });

  it('armed altar: the mirror STAYS lit (the payoff), the prompt names the gesture, click still navigates', () => {
    completeSpine();
    expect(container.textContent).toContain('ALTAR ARMED · HOLD AN ELEMENT TO SEAL THE KERNEL');
    expect(container.querySelector('[data-testid="spine-mirror"]')).not.toBeNull();
    expect(container.textContent).not.toContain('None');
    expect(mirrorRows()).toHaveLength(4);
    act(() => { sealFor('EARTH').click(); });
    expect(onNavigate).toHaveBeenCalledWith('ecocide');
  });

  it('compiling: the mirror yields the frame to the stages', async () => {
    vi.useFakeTimers();
    completeSpine();
    const seal = sealFor('FIRE');
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    act(() => { vi.advanceTimersByTime(1200); });
    // P3: the accord opens (async) before the first stage.
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(container.textContent).toContain('SPINE READ');
    expect(container.querySelector('[data-testid="spine-mirror"]')).toBeNull();
    vi.useRealTimers();
  });

  it('armed: holding a seal for 1200ms starts the ignition (spine element written)', async () => {
    vi.useFakeTimers();
    completeSpine();
    const seal = sealFor('FIRE');
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    act(() => { vi.advanceTimersByTime(1200); });
    // P3: the accord opens (async) before the first stage.
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    // ignite() ran: the compile staging begins (grid unmounts into the stage list)
    expect(container.textContent).toContain('SPINE READ');
    vi.useRealTimers();
  });

  it('armed: releasing early cancels — grid intact, nothing ignites, click still walks', () => {
    vi.useFakeTimers();
    completeSpine();
    const seal = sealFor('AIR');
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    act(() => { vi.advanceTimersByTime(600); });
    act(() => { seal.dispatchEvent(new Event('pointerup', { bubbles: true })); });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(container.textContent).not.toContain('SPINE READ');
    act(() => { seal.click(); });
    expect(onNavigate).toHaveBeenCalledWith('transmission');
    vi.useRealTimers();
  });

  // Hue spec §2 — hue = provenance, gold = committed. These pin the exact
  // failure the rule exists to prevent: a marked row whose provenance tail
  // renders in a grey that is indistinguishable from the field comment.
  describe('hue = provenance, gold = committed', () => {
    const tailFor = field => mirrorRowFor(field).querySelector('.ml-auto');
    const ruleOf = field => mirrorRowFor(field).style.borderLeftColor;
    const GOLD = 'rgb(251, 191, 36)';

    it('a marked tail wears its house hue, not grey — /BSKY reads sky', () => {
      act(() => { setTrend({ label: 'degrowth', velocity: 0.9 }); });
      expect(tailFor('narcos payload').textContent).toContain('marked at /BSKY');
      expect(tailFor('narcos payload').style.color).toBe('rgb(56, 189, 248)');
    });

    it('an unmarked row wears the same house hue — absence points home too', () => {
      expect(tailFor('dryness').style.color).toBe('rgb(167, 139, 250)');
      expect(ruleOf('dryness')).toBe('rgb(167, 139, 250)');
    });

    it('every row carries a left rule in its house hue while assembling', () => {
      act(() => { setTrend({ label: 'degrowth', velocity: 0.9 }); });
      expect(ruleOf('narcos payload')).toBe('rgb(56, 189, 248)');
      expect(ruleOf('friction pair')).toBe('rgb(167, 139, 250)');
    });

    it('armed: all four houses resolve to one gold — rule and tail together', () => {
      completeSpine();
      for (const field of ['narcos payload', 'friction pair', 'dryness', 'sealed accord']) {
        expect(ruleOf(field), field).toBe(GOLD);
        expect(tailFor(field).style.color, field).toBe(GOLD);
      }
    });

    it('the resolution is staggered — three rows sweep, they do not blink', () => {
      completeSpine();
      const delays = ['narcos payload', 'friction pair', 'dryness']
        .map(f => mirrorRowFor(f).style.transitionDelay);
      expect(new Set(delays).size).toBe(3);
      expect(delays[0]).toBe('0ms');
    });

    it('a dry seal still names its house — the keystone is visible before the walk', () => {
      const rim = sealFor('EARTH').querySelector('[aria-hidden="true"]');
      expect(rim.style.borderColor).toBe('rgba(122, 184, 0, 0.25)');
    });
  });

  it('keyboard: Enter opens the confirm; "walk the house" navigates', () => {
    completeSpine();
    const seal = sealFor('WATER');
    act(() => { seal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    const walk = [...container.querySelectorAll('button')].find(b => b.textContent.includes('walk the house'));
    expect(walk).toBeTruthy();
    act(() => { walk.click(); });
    expect(onNavigate).toHaveBeenCalledWith('ledger');
  });
});

// /SOL witnessed at the Altar (sol spec §11): one compact line per cloud in flight.
describe('QuintessenceAltar — the sun', () => {
  const H = 3600e3;
  const solLines = () => [...container.querySelectorAll('[data-testid="altar-sol-line"]')].map(n => n.textContent);

  afterEach(() => _resetCloudsForTests());

  it('no clouds: no sol line', () => {
    expect(solLines()).toEqual([]);
  });

  it('a cloud in flight shows its time to arrival', () => {
    act(() => { launchCloud({ energyErg: 5e32, handedness: 'cw', origin: 'hand' }, Date.now()); });
    const lines = solLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/arrives in 17 h 3[56] min/);
    expect(lines[0]).not.toContain("crossed Mercury's orbit");
    expect(lines[0]).not.toMatch(/southward|northward/);
  });

  it("past Mercury's orbit the line says so", () => {
    act(() => { launchCloud({ energyErg: 5e32, handedness: 'cw', origin: 'hand' }, Date.now() - 10 * H); });
    expect(solLines()[0]).toContain("crossed Mercury's orbit");
    expect(solLines()[0]).toMatch(/arrives in 7 h 3[56] min/);
  });

  it('a landed cloud is not in flight', () => {
    act(() => { launchCloud({ energyErg: 5e32, handedness: 'ccw', origin: 'hand' }, Date.now() - 100 * H); });
    expect(solLines()).toEqual([]);
  });
});

// The deliberate act, announced on the bus (observer quest): ignition, seal, and the unsealed end.
describe('QuintessenceAltar — bus emits', () => {
  let events;
  let offBus;
  const edge = () => events.filter(e => e.category === 'edge').map(e => `${e.kind}`);
  async function holdSeal(id) {
    const seal = sealFor(id);
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    act(() => { vi.advanceTimersByTime(1200); });
  }
  const flush = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

  beforeEach(() => {
    vi.useFakeTimers();
    events = [];
    offBus = subscribe(e => events.push(e));
    vi.mocked(compileKernel).mockClear();
    completeSpine();
  });
  afterEach(() => { offBus(); vi.useRealTimers(); });

  it('emits_kernel_sealed_same_tick_as_stage6', async () => {
    await holdSeal('FIRE');
    expect(edge()).toEqual(['kernel_ignited']);
    expect(events.find(e => e.kind === 'kernel_ignited').payload).toEqual({ element: 'FIRE' });
    await flush(650 * 6 + 50);
    expect(container.textContent).toContain('KERNEL SEALED'); // stage 6 rendered
    expect(edge()).toEqual(['kernel_ignited', 'kernel_sealed']);
    expect(events.find(e => e.kind === 'kernel_sealed').payload).toEqual({ hash: 'abc123def456' });
  });

  it('emits_ignite_ended_on_unmount_midway', async () => {
    await holdSeal('FIRE');
    act(() => { root.unmount(); });
    root = createRoot(container); // afterEach unmounts a live root
    await flush(650 * 7);
    expect(edge()).toEqual(['kernel_ignited', 'kernel_ignite_ended']);
    expect(events.find(e => e.kind === 'kernel_ignite_ended').payload).toEqual({ sealed: false });
  });

  it('emits_ignite_ended_on_compile_throw', async () => {
    vi.mocked(compileKernel).mockRejectedValueOnce(new Error('no crypto'));
    await holdSeal('FIRE');
    await flush(650 * 6 + 50);
    expect(edge()).toEqual(['kernel_ignited', 'kernel_ignite_ended']);
  });
});

// scent-aether P3: ignite opens the sealed accord before the stages (rulings 1–2).
describe('QuintessenceAltar — the accord opens at ignite', () => {
  let events;
  let offBus;
  const edge = () => events.filter(e => e.category === 'edge').map(e => e.kind);
  const flush = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  async function holdSeal(id) {
    const seal = sealFor(id);
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    await flush(1200);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    events = [];
    offBus = subscribe(e => events.push(e));
    vi.mocked(compileKernel).mockClear();
    vi.mocked(openAccordForAltar).mockClear();
    completeSpine();
  });
  afterEach(() => { offBus(); vi.useRealTimers(); });

  it.each(['orphaned', 'tampered', 'malformed', 'no-webcrypto', 'wasm-unavailable', 'error'])(
    '%s: the line is named, no stage runs, nothing compiles, the ignition ends unsealed',
    async (state) => {
      vi.mocked(openAccordForAltar).mockResolvedValueOnce({ state, line: ALTAR_LINES[state] });
      await holdSeal('FIRE');
      await flush(650 * 6 + 50);
      expect(container.querySelector('[role="status"]')?.textContent).toContain(ALTAR_LINES[state]);
      expect(container.textContent).not.toContain('SPINE READ');
      expect(compileKernel).not.toHaveBeenCalled();
      expect(edge()).toEqual(['kernel_ignited', 'kernel_ignite_ended']);
      expect(events.find(e => e.kind === 'kernel_ignite_ended').payload).toEqual({ sealed: false });
      // the grid is back: the altar cooled, it did not brick
      expect(sealFor('FIRE')).toBeTruthy();
    },
  );

  it('ok: compileKernel receives the opened accord, and the salt is zeroed afterwards', async () => {
    await holdSeal('EARTH');
    await flush(650 * 6 + 50);
    expect(openAccordForAltar).toHaveBeenCalledTimes(1);
    const opts = vi.mocked(compileKernel).mock.calls[0][3];
    expect(opts.accord.baseAccord.rows.length).toBeGreaterThan(0);
    expect(opts.accord.envelopeMeta.ctBytes).toBe(1088);
    expect(opts.accord.salt).toBe(OPENED_SALT.current);
    expect([...OPENED_SALT.current].every(b => b === 0)).toBe(true);
    expect(edge()).toContain('kernel_sealed');
  });

  // Review Focus 6: the real compile, end to end through storage.
  it('the stored artifact holds the formula and no trace of the salt', async () => {
    const real = (await vi.importActual('../compileKernel')).compileKernel;
    vi.mocked(compileKernel).mockImplementationOnce(real);
    await holdSeal('WATER');
    const salt = OPENED_SALT.current.slice();
    await flush(650 * 6 + 50);
    const raw = localStorage.getItem(STORAGE_KEY);
    expect(raw).toBeTruthy();
    const stored = JSON.parse(raw);
    expect(stored.formula.state).toBe('ok');
    expect(stored.formula.modulators.element).toBe('WATER');
    expect(raw).not.toContain(Buffer.from(salt).toString('base64'));
    expect(raw).not.toContain(Buffer.from(salt).toString('hex'));
  });

  // P4 Task 2: signing at ignite (rulings 2, 4, 5).
  it('the stored artifact carries the exact signed payload and its signature; the hash is the compile hash', async () => {
    const real = (await vi.importActual('../compileKernel')).compileKernel;
    vi.mocked(compileKernel).mockImplementationOnce(real);
    vi.mocked(signDossier).mockClear();
    await holdSeal('EARTH');
    await flush(650 * 6 + 50);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(signDossier).toHaveBeenCalledTimes(1);
    const [artifactArg, cardName] = vi.mocked(signDossier).mock.calls[0];
    expect(cardName).toBe(getSpine().scent.cardName);
    expect(artifactArg.formula.state).toBe('ok');
    expect(stored.dossierPayload).toBe('{"signed":"payload"}');
    expect(stored.signature).toEqual(SIGNED);
    expect(stored.hash).toBe(artifactArg.hash);
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(onReveal.mock.calls[0][0].signature).toEqual(SIGNED);
  });

  it('a signature that cannot be made never blocks the compile: the formula seals, unsigned', async () => {
    const real = (await vi.importActual('../compileKernel')).compileKernel;
    vi.mocked(compileKernel).mockImplementationOnce(real);
    vi.mocked(signDossier).mockResolvedValueOnce({ dossierPayload: null, signature: { state: 'unsigned', reason: 'no-identity' } });
    await holdSeal('FIRE');
    await flush(650 * 6 + 50);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(stored.formula.state).toBe('ok');
    expect(stored.signature).toEqual({ state: 'unsigned', reason: 'no-identity' });
    expect(stored.dossierPayload ?? null).toBeNull();
    expect(edge()).toContain('kernel_sealed');
  });

  it('a signer that throws (it never should) still seals the formula, unsigned', async () => {
    const real = (await vi.importActual('../compileKernel')).compileKernel;
    vi.mocked(compileKernel).mockImplementationOnce(real);
    vi.mocked(signDossier).mockRejectedValueOnce(new Error('boom'));
    await holdSeal('AIR');
    await flush(650 * 6 + 50);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    expect(stored.formula.state).toBe('ok');
    expect(stored.signature).toEqual({ state: 'unsigned', reason: 'error' });
    expect(edge()).toContain('kernel_sealed');
  });

  it('a fresh crystallize clears a stale failure line and the altar reads ARMED again (final review)', async () => {
    vi.mocked(openAccordForAltar).mockResolvedValueOnce({ state: 'tampered', line: ALTAR_LINES.tampered });
    await holdSeal('FIRE');
    expect(container.textContent).toContain(ALTAR_LINES.tampered);
    act(() => { sealScentForTests({ envelope: { ...FX_ENVELOPE, ct: 'BBBB' } }); });
    expect(container.textContent).not.toContain(ALTAR_LINES.tampered);
    expect(container.textContent).toContain('ALTAR ARMED');
  });

  it('a failed open, then a retry that opens, compiles and clears the line', async () => {
    vi.mocked(openAccordForAltar).mockResolvedValueOnce({ state: 'no-webcrypto', line: ALTAR_LINES['no-webcrypto'] });
    await holdSeal('FIRE');
    expect(container.textContent).toContain(ALTAR_LINES['no-webcrypto']);
    await holdSeal('FIRE');
    await flush(650 * 6 + 50);
    expect(container.textContent).not.toContain(ALTAR_LINES['no-webcrypto']);
    expect(compileKernel).toHaveBeenCalledTimes(1);
  });
});

describe('QuintessenceAltar — the reveal (scent-aether P3 Task 5)', () => {
  const flush = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  beforeEach(() => { vi.useFakeTimers(); vi.mocked(compileKernel).mockClear(); completeSpine(); });
  afterEach(() => { vi.useRealTimers(); });

  it('a formula artifact: Phase 2 is handed to the host in the tick that seals, and the altar is sealed at once', async () => {
    const order = [];
    const handoff = vi.fn((r) => order.push(['reveal', r]));
    act(() => { root.render(<QuintessenceAltar onNavigate={onNavigate} onReveal={handoff} />); });
    const off = subscribe((e) => { if (e.kind === 'kernel_sealed') order.push(['sealed', e.payload.hash]); });
    const real = (await vi.importActual('../compileKernel')).compileKernel;
    vi.mocked(compileKernel).mockImplementationOnce(real);
    const seal = sealFor('EARTH');
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    await flush(1200 + 650 * 6 + 50);
    off();
    // the hand-off precedes kernel_sealed (the Eye's unlock spin), for the same seal
    expect(order.map(([k]) => k)).toEqual(['reveal', 'sealed']);
    const r = order[0][1];
    expect(r.hash).toBe(order[1][1]);
    // the fixture envelope's aead_ct is 'AAAA' → 3 bytes, decoded from the spine
    expect(r.aeadBytes.length).toBe(3);
    // the altar prints no reveal of its own: no ENVELOPE / ACCORD UNSEALED text here
    expect(container.querySelector('[data-testid="accord-reveal-stub"]')).toBeNull();
    expect(container.textContent).not.toMatch(/ACCORD UNSEALED|ENVELOPE/);
    const sealed = container.querySelector('[data-testid="altar-sealed"]');
    expect(sealed).toBeTruthy();
    const tiles = [...sealed.querySelectorAll('[data-element]')];
    expect(tiles.map(t => t.dataset.element)).toEqual(['FIRE', 'AIR', 'EARTH', 'WATER']);
    expect(tiles.filter(t => t.dataset.sealed === 'true').map(t => t.dataset.element)).toEqual(['EARTH']);
    const strip = container.querySelector('[data-testid="altar-sealed-strip"]').textContent;
    expect(strip).toMatch(/BUILD 0x[0-9A-F]{8}/);
    expect(strip).toContain('ACCORD · Fixture Accord');
    expect(strip).toMatch(/VERDICT (PLATA|PLOMO)/);
    expect(container.querySelector('[data-testid="formula-bench"]')).toBeNull();
    const labels = [...container.querySelectorAll('button')].map(b => b.textContent);
    expect(labels.some(t => t.includes('view the seal'))).toBe(true);
    expect(labels.some(t => t.includes('re-seal / purge'))).toBe(true);
  });

  it('the status line says unsealing while the host streams, then sealed', async () => {
    const real = (await vi.importActual('../compileKernel')).compileKernel;
    vi.mocked(compileKernel).mockImplementationOnce(real);
    const seal = sealFor('EARTH');
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    await flush(1200 + 650 * 6 + 50);
    act(() => { root.render(<QuintessenceAltar onNavigate={onNavigate} onReveal={onReveal} unsealing />); });
    expect(container.textContent).toContain('UNSEALING INTO RELIQUARY');
    expect(container.textContent).not.toContain('KERNEL SEALED');
    act(() => { root.render(<QuintessenceAltar onNavigate={onNavigate} onReveal={onReveal} />); });
    expect(container.textContent).toContain('KERNEL SEALED · EARTH LOCKED');
  });

  it('an artifact without a formula hands nothing over (no reveal) and is sealed', async () => {
    const seal = sealFor('FIRE');
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    await flush(1200 + 650 * 6 + 50);
    expect(onReveal).not.toHaveBeenCalled();
    expect(container.textContent).toContain('KERNEL SEALED');
  });

  const button = (label) => [...container.querySelectorAll('button')].find(b => b.textContent.includes(label));

  it('re-seal opens the altar again and keeps the held kernel', async () => {
    const seal = sealFor('FIRE');
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    await flush(1200 + 650 * 6 + 50);
    act(() => { button('re-seal / purge').click(); });
    expect(container.querySelector('[data-testid="altar-reseal"]')).toBeTruthy();
    act(() => { button('re-seal · open the altar').click(); });
    expect(container.querySelector('[data-testid="altar-sealed"]')).toBeNull();
    expect(container.textContent).toContain('ALTAR ARMED');
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('purge destroys the held kernel, tells the host, and opens the altar', async () => {
    const onPurged = vi.fn();
    act(() => { root.render(<QuintessenceAltar onNavigate={onNavigate} onPurged={onPurged} />); });
    const seal = sealFor('FIRE');
    act(() => { seal.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
    await flush(1200 + 650 * 6 + 50);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    act(() => { button('re-seal / purge').click(); });
    act(() => { button('purge the kernel').click(); });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(onPurged).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="altar-sealed"]')).toBeNull();
    expect(container.textContent).toContain('ALTAR ARMED');
  });
});

// Bug (author, live mouse test): with a kernel already in the reliquary, a held
// element did not ignite. The overwrite question went to window.confirm, which
// the built-in browser pane answers `false` at once with no dialog. The
// question is now asked inline, by the altar itself.
describe('QuintessenceAltar — mouse hold with a kernel already sealed', () => {
  const flush = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  const opt = { bubbles: true, button: 0, pointerType: 'mouse', isPrimary: true };
  let confirmSpy;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(compileKernel).mockClear();
    onNavigate.mockClear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ hash: 'f'.repeat(64), source: 's', meta: { element: 'FIRE' } }));
    confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => false); // what the pane does
    completeSpine();
  });
  afterEach(() => { confirmSpy.mockRestore(); vi.useRealTimers(); });

  async function pressHoldRelease(id, holdMs = 1300) {
    const seal = sealFor(id);
    act(() => { seal.dispatchEvent(new PointerEvent('pointerdown', opt)); });
    await flush(holdMs);
    act(() => { seal.dispatchEvent(new PointerEvent('pointerup', opt)); seal.click(); });
    await flush(50);
  }
  const overwriteDialog = () => container.querySelector('[role="dialog"][data-testid="altar-overwrite"]');

  it('a completed hold never asks window.confirm and never navigates; the altar asks inline', async () => {
    await pressHoldRelease('EARTH');
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(overwriteDialog()).toBeTruthy();
    expect(overwriteDialog().textContent).toContain('the reliquary holds one kernel');
    expect(compileKernel).not.toHaveBeenCalled();
  });

  it('"seal over it" ignites: the accord opens, the stages run, the compile happens', async () => {
    await pressHoldRelease('EARTH');
    const go = [...overwriteDialog().querySelectorAll('button')].find(b => b.textContent.includes('seal over it'));
    act(() => { go.click(); });
    await flush(650 * 6 + 50);
    expect(compileKernel).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('KERNEL SEALED');
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('"keep the old seal" closes the question; nothing compiles, nothing navigates', async () => {
    await pressHoldRelease('EARTH');
    const keep = [...overwriteDialog().querySelectorAll('button')].find(b => b.textContent.includes('keep the old seal'));
    act(() => { keep.click(); });
    expect(overwriteDialog()).toBeNull();
    expect(compileKernel).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(container.textContent).toContain('ALTAR ARMED');
  });

  it('no kernel sealed: a hold ignites straight away, and the release click does not walk', async () => {
    localStorage.removeItem(STORAGE_KEY);
    await pressHoldRelease('FIRE');
    expect(overwriteDialog()).toBeNull();
    await flush(650 * 6 + 50);
    expect(compileKernel).toHaveBeenCalledTimes(1);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('keyboard: the confirm names the overwrite and seals over it in one step', async () => {
    const seal = sealFor('WATER');
    act(() => { seal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    const go = [...container.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.includes('seal over the old kernel'));
    expect(go).toBeTruthy();
    act(() => { go.click(); });
    await flush(650 * 6 + 50);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(compileKernel).toHaveBeenCalledTimes(1);
  });
});

// Pre-merge fix: the hold on a phone (Android Chrome / iOS Safari).
describe('QuintessenceAltar — the hold under a finger', () => {
  let events;
  let offBus;
  const ignited = () => events.filter(e => e.kind === 'kernel_ignited').length;
  const flush = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  // jsdom has no PointerEvent: a MouseEvent wearing pointerType.
  const pointer = (el, type, { pointerType = 'touch', x = 100, y = 100 } = {}) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
    Object.defineProperty(ev, 'pointerType', { value: pointerType });
    act(() => { el.dispatchEvent(ev); });
    return ev;
  };
  // React derives onPointerLeave from pointerout.
  const leave = (el, opts) => pointer(el, 'pointerout', opts);
  const touch = (el, type) => act(() => { el.dispatchEvent(new Event(type, { bubbles: true })); });
  const tick = (ms) => act(() => { vi.advanceTimersByTime(ms); });
  const barOf = (el) => el.querySelector('div[class*="h-[3px]"]');

  beforeEach(() => {
    vi.useFakeTimers();
    events = [];
    offBus = subscribe(e => events.push(e));
    completeSpine();
  });
  afterEach(() => { offBus(); vi.useRealTimers(); });

  const zoneOf = (el) => el.querySelector('[data-seal-zone]');

  it('an armed seal keeps every browser gesture off its seal zone, and lets the card around it scroll', () => {
    const seal = sealFor('FIRE');
    expect(zoneOf(seal).style.touchAction).toBe('none');
    expect(seal.style.touchAction).toBe('pan-y');
    expect(seal.style.userSelect).toBe('none');
  });

  it('an unarmed seal still lets the page scroll under a finger', () => {
    _resetSpineForTests();
    act(() => { root.render(<QuintessenceAltar key="unarmed" onNavigate={onNavigate} />); });
    expect(sealFor('FIRE').style.touchAction).not.toBe('none');
  });

  it('a touch hold progresses and ignites', async () => {
    const seal = sealFor('FIRE');
    pointer(seal, 'pointerdown');
    tick(600);
    expect(barOf(seal).style.width).toBe('50%');
    tick(600);
    await flush(0);
    expect(ignited()).toBe(1);
  });

  it('on the seal zone, finger drift, a stray pointercancel and a pointerleave do not abort a touch hold', async () => {
    const seal = sealFor('FIRE');
    pointer(zoneOf(seal), 'pointerdown');
    tick(400);
    pointer(seal, 'pointermove', { x: 109, y: 114 });
    pointer(seal, 'pointercancel');
    leave(seal);
    tick(800);
    await flush(0);
    expect(ignited()).toBe(1);
  });

  it.each(['pointerup', 'touchend', 'touchcancel'])('%s ends a touch hold before it ignites', async (type) => {
    const seal = sealFor('FIRE');
    pointer(seal, 'pointerdown');
    tick(600);
    if (type === 'pointerup') pointer(seal, type); else touch(seal, type);
    tick(1200);
    await flush(0);
    expect(ignited()).toBe(0);
    expect(barOf(seal)).toBeNull();
  });

  it('off the seal zone, a pointercancel is the page scrolling: the hold ends', async () => {
    const seal = sealFor('FIRE');
    pointer(seal, 'pointerdown');
    tick(400);
    pointer(seal, 'pointercancel');
    tick(1200);
    await flush(0);
    expect(ignited()).toBe(0);
    expect(barOf(seal)).toBeNull();
  });

  it('a finger that swipes well away aborts the hold', async () => {
    const seal = sealFor('FIRE');
    pointer(seal, 'pointerdown');
    tick(400);
    pointer(seal, 'pointermove', { x: 100, y: 160 });
    tick(1200);
    await flush(0);
    expect(ignited()).toBe(0);
  });

  it('the long-press context menu is swallowed and does not abort a touch hold', async () => {
    const seal = sealFor('FIRE');
    pointer(seal, 'pointerdown');
    tick(600);
    const menu = pointer(seal, 'contextmenu');
    expect(menu.defaultPrevented).toBe(true);
    tick(600);
    await flush(0);
    expect(ignited()).toBe(1);
  });

  it.each(['pointercancel', 'pointerout'])('mouse: %s still aborts', async (type) => {
    const seal = sealFor('FIRE');
    pointer(seal, 'pointerdown', { pointerType: 'mouse' });
    tick(600);
    pointer(seal, type, { pointerType: 'mouse' });
    tick(1200);
    await flush(0);
    expect(ignited()).toBe(0);
  });
});

// The artifact names its collision, fixed at ignite.
describe('QuintessenceAltar — the collision is stored at ignite', () => {
  const PAIR = 'Mercury Messenger Precession × Mycelial Network Topology';
  const flush = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  beforeEach(() => { vi.useFakeTimers(); completeSpine(); });
  afterEach(() => { vi.useRealTimers(); });

  it.each([[PAIR, { cardName: '☿×MYCEL', pair: PAIR }], [undefined, { cardName: '☿×MYCEL', pair: null }]])(
    'pair %s is stored on the artifact', async (pair, expected) => {
      act(() => { sealScentForTests({ cardName: '☿×MYCEL', pair }); });
      const real = (await vi.importActual('../compileKernel')).compileKernel;
      vi.mocked(compileKernel).mockImplementationOnce(real);
      vi.mocked(signDossier).mockClear();
      act(() => { sealFor('FIRE').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })); });
      await flush(1200);
      await flush(650 * 6 + 50);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)).collision).toEqual(expected);
      // the signer sees it, so the signed payload can name the pair
      expect(vi.mocked(signDossier).mock.calls[0][0].collision).toEqual(expected);
    });
});
