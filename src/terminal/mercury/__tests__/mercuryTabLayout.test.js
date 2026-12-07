import { describe, it, expect } from 'vitest';
import tabSrc from '../../views/MercuryTab.jsx?raw';

describe('MercuryTab: the compiled Kernel of Quintessence', () => {
  it('prints once, between the altar row and the observation instruments', () => {
    expect(tabSrc.match(/<ReliquaryView/g)).toHaveLength(1);
    const at = tabSrc.indexOf('<ReliquaryView');
    expect(at).toBeGreaterThan(tabSrc.indexOf('{`// OBSERVATION LOOP`}'));
    expect(at).toBeLessThan(tabSrc.indexOf('<InstrumentsPanel\n') === -1 ? tabSrc.indexOf('<InstrumentsPanel\r') : tabSrc.indexOf('<InstrumentsPanel\n'));
  });

  it('streams Phase 2 into the reliquary: the altar hands the reveal over, the block unfolds with it', () => {
    expect(tabSrc).toContain('onReveal={startReveal} unsealing={!!reveal}');
    expect(tabSrc).toContain('<ReliquaryView reveal={reveal} onRevealDone={endReveal} />');
    expect(tabSrc).toContain('<Unfold innerRef={reliquaryRef} animate={!!reveal}');
    expect(tabSrc).not.toContain('onRevealingChange');
  });
});
