// Test helper (chess board spec §2): every card the collider can reach.
//
// All ordered pairs of ALL_DOMAINS (a ≠ b) × dominant ∈ the 8 families ×
// novelty {0.3, 0.7} × animalicIntensity {0.2, 0.6} × polarity {0.4, 0.8},
// built through the real buildPerfumeCard and deduped by note list
// (1,584 cards when this was written). Shared by the coverage sweeps.
import { buildPerfumeCard, PERF_NOTES } from '../../collider/perfumeCard';
import { ALL_DOMAINS } from '../../collider/domains';

const FAMILIES = Object.keys(PERF_NOTES.top);

let cache = null;

export function reachableCards() {
  if (cache) return cache;
  const seen = new Map();
  for (const a of ALL_DOMAINS) for (const b of ALL_DOMAINS) {
    if (a.id === b.id) continue;
    for (const dominant of FAMILIES) for (const novelty of [0.3, 0.7])
      for (const animalicIntensity of [0.2, 0.6]) for (const polarity of [0.4, 0.8]) {
        const card = buildPerfumeCard(a.id, b.id, {
          novelty, accord: { dominant: { id: dominant }, animalicIntensity, polarity },
        });
        const key = [card.topNotes, card.heartNotes, card.baseNotes].map((l) => l.join('+')).join(' | ');
        if (!seen.has(key)) seen.set(key, [`${key} (${a.id}×${b.id} ${dominant})`, card]);
      }
  }
  cache = [...seen.values()];
  return cache;
}
