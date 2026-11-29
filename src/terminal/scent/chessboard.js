// /SCENT chess board (spec 2026-11-29 §5.2): stages that turn the sealed
// collision geometry into a composition: resolveArchitecture picks the
// regime, scaffoldLayers makes sure every layer can hold its share.
// Pure: no React, DOM, GL, WASM or WebCrypto.
import { REGIME_COS, CARRIERS } from './compoundingProfile';

const MIDDLEGAME = (reason) => ({ regime: 'MIDDLEGAME', cosTheta: null, reason });

// geometry: the sealed { cosTheta, ... } or nothing for an old / unsealed accord.
// Never throws; anything that is not a real cosine falls to MIDDLEGAME.
export function resolveArchitecture(geometry) {
  if (geometry === undefined || geometry === null) return MIDDLEGAME('unsealed');
  const cos = typeof geometry === 'object' ? geometry.cosTheta : undefined;
  if (typeof cos !== 'number' || !Number.isFinite(cos) || Math.abs(cos) > 1) return MIDDLEGAME('malformed');
  if (cos < REGIME_COS.avantBelow) return { regime: 'AVANT_GARDE', cosTheta: cos, reason: 'geometry' };
  if (cos < REGIME_COS.grandmasterBelow) return { regime: 'GRANDMASTER', cosTheta: cos, reason: 'geometry' };
  return { regime: 'MIDDLEGAME', cosTheta: cos, reason: 'geometry' };
}

// ── scaffolding (spec §5.4 fillEmptyLayers + base diversity) ────────────────

const SCAFFOLD_LAYERS = ['top', 'heart', 'base'];

// A row in the shape joinAccord gives (stocks strongest first).
const kitRow = (material, parts) => ({
  materialId: material.id, parts, material, layer: material.layer,
  stocks: [...material.stocks].sort((a, b) => b - a), scaffold: true,
});

// rows: joined rows ({ materialId, parts, material, layer, stocks }); kit: the
// material table. Returns new rows (the input rows first, unchanged and in
// order, so they keep their /CHAOS salt index; added rows after) and one
// SCAFFOLD line per added row.
//   · an empty layer gets its first carrier present in the kit at parts = 1
//     (the card's layer is not the row's layer: a top note made of heart and
//     base materials leaves the top empty, spec §2 root cause 2);
//   · a base with fewer than two materials gets iso_e_super (cedarwood_atlas_oil
//     when iso is the one present) at half the present base row's parts.
// Only CARRIERS are ever added. A layer whose carriers are all missing from
// the kit (test fixtures) is left empty, and the engine reports it.
export function scaffoldLayers(rows, kit) {
  const byId = new Map(kit.map((m) => [m.id, m]));
  const out = rows.slice();
  const lines = [];
  for (const layer of SCAFFOLD_LAYERS) {
    if (out.some((r) => r.layer === layer)) continue;
    const material = CARRIERS[layer].map((id) => byId.get(id)).find((m) => m && m.layer === layer);
    if (!material) continue;
    out.push(kitRow(material, 1));
    lines.push(`SCAFFOLD ${material.name} carries the ${layer} — the card held no ${layer} material`);
  }
  const base = out.filter((r) => r.layer === 'base');
  if (base.length === 1) {
    const id = base[0].materialId === 'iso_e_super' ? 'cedarwood_atlas_oil' : 'iso_e_super';
    const material = byId.get(id);
    if (material && material.layer === 'base') {
      out.push(kitRow(material, base[0].parts / 2));
      lines.push(`SCAFFOLD ${material.name} joins the base — one material alone cannot hold it`);
    }
  }
  return { rows: out, lines };
}
