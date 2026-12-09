import { describe, it, expect } from 'vitest';
import { activeVeinFor, veinStates } from '../activeVein';

const PRESETS = [
  { key: 'danube', lat: 48.31, lon: 14.29 },
  { key: 'north_korea', lat: 39.9186, lon: 127.535 },
];

describe('activeVeinFor', () => {
  it('a draft on a preset site lights that preset river', () => {
    expect(activeVeinFor({ draft: { lat: 48.31, lon: 14.29 }, presets: PRESETS })).toEqual({ id: 'preset:danube', tone: 'normal' });
  });

  it('string coordinates still match the preset', () => {
    expect(activeVeinFor({ draft: { lat: '48.31', lon: '14.29' }, presets: PRESETS }).id).toBe('preset:danube');
  });

  it('any other valid draft lights the ghost', () => {
    expect(activeVeinFor({ draft: { lat: 30.59, lon: 114.3 }, presets: PRESETS })).toEqual({ id: 'ghost', tone: 'normal' });
  });

  it('a draft without finite coordinates lights nothing on its own', () => {
    expect(activeVeinFor({ draft: { lat: NaN, lon: 1 }, presets: PRESETS })).toEqual({ id: null, tone: 'normal' });
  });

  it('with no draft, the sealed verdict is lit; a veto status gives the veto tone', () => {
    expect(activeVeinFor({ draft: null, presets: PRESETS, sealedVerdict: { hash: 'h1', status: 'EMERGENCY_VETO' } }))
      .toEqual({ id: 'h1', tone: 'veto' });
    expect(activeVeinFor({ draft: null, presets: PRESETS, sealedVerdict: { hash: 'h2', status: 'REJECTED' } }).tone).toBe('veto');
    expect(activeVeinFor({ draft: null, presets: PRESETS, sealedVerdict: { hash: 'h3', status: 'APPROVED' } }))
      .toEqual({ id: 'h3', tone: 'normal' });
  });

  it('nothing drafted or sealed: nothing lit', () => {
    expect(activeVeinFor({ draft: null, presets: PRESETS })).toEqual({ id: null, tone: 'normal' });
  });
});

describe('veinStates', () => {
  it('active beats hover beats rest', () => {
    const rivers = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const s = veinStates(rivers, { activeId: 'a', hoverId: 'b' });
    expect(s.get('a')).toBe('active');
    expect(s.get('b')).toBe('hover');
    expect(s.get('c')).toBe('rest');
    expect(veinStates(rivers, { activeId: 'a', hoverId: 'a' }).get('a')).toBe('active');
  });
});

describe('activeVeinFor: a river picked on the map', () => {
  it('beats the draft and the sealed verdict', () => {
    expect(activeVeinFor({ picked: { id: 'catalog:x' }, draft: { lat: 48.31, lon: 14.29 }, presets: PRESETS, sealedVerdict: { hash: 'h', status: 'REJECTED' } }))
      .toEqual({ id: 'catalog:x', tone: 'normal' });
  });

  it('a picked verdict that was refused keeps the veto tone', () => {
    expect(activeVeinFor({ picked: { id: 'h9', status: 'EMERGENCY_VETO' } })).toEqual({ id: 'h9', tone: 'veto' });
  });
});
