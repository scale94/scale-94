// Test helper: IFRA usage by standard, recomputed from a formula's weighed rows
// and the kit table alone (decision B). usage ≤ 1 means the limit holds.
import { MATERIALS } from '../materials';

const byId = new Map(MATERIALS.map((m) => [m.id, m]));

export function standardTotals(f, batchG) {
  const totals = new Map();
  const add = (key, limit, pct) => {
    const t = totals.get(key) ?? { usage: 0 };
    t.usage += pct / limit;
    totals.set(key, t);
  };
  for (const r of f.rows) {
    const m = byId.get(r.materialId);
    const pct = (r.grams * r.stock) / batchG * 100;
    const src = m.sources.ifraSource;
    if (m.ifraCat4MaxPct != null) add(src.unrestricted ? `own:${m.id}` : src.url, m.ifraCat4MaxPct, pct);
    for (const c of m.ifraConstituents ?? []) {
      if (c.standardCat4MaxPct != null) add(c.standardUrl, c.standardCat4MaxPct, (pct * c.pctInMaterial) / 100);
    }
  }
  return totals;
}
