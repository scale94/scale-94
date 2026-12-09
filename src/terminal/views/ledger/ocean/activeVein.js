// activeVein.js — which river vein is lit (river veins spec §2.1, §2.5). Pure.
// A river picked on the map that has no preset (catalog or archived verdict)
// leads; a preset river picked on the map arrives as its preset's draft. Then:
// a draft on a preset site lights that preset's real course, any other valid
// draft lights the PROVISIONAL ghost, and with no draft the verdict sealed this
// session stays lit — in the veto tone when it was refused.

const VETO = new Set(['REJECTED', 'EMERGENCY_VETO']);
const num = (v) => (typeof v === 'string' && v.trim() === '' ? NaN : Number(v));

const toneFor = (status) => (VETO.has(status) ? 'veto' : 'normal');

export function activeVeinFor({ picked = null, draft = null, presets = [], sealedVerdict = null } = {}) {
  if (picked) return { id: picked.id, tone: toneFor(picked.status) };
  if (draft) {
    const lat = num(draft.lat); const lon = num(draft.lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const p = presets.find((x) => x.lat === lat && x.lon === lon);
      return { id: p ? `preset:${p.key}` : 'ghost', tone: 'normal' };
    }
  }
  if (sealedVerdict?.hash) {
    return { id: sealedVerdict.hash, tone: toneFor(sealedVerdict.status) };
  }
  return { id: null, tone: 'normal' };
}

/** id → 'active' | 'hover' | 'rest'. */
export function veinStates(rivers, { activeId = null, hoverId = null } = {}) {
  const out = new Map();
  for (const r of rivers) out.set(r.id, r.id === activeId ? 'active' : r.id === hoverId ? 'hover' : 'rest');
  return out;
}
