// useSealRefresh.js — tells a host the moment the altar seals a kernel, so the compiled block prints at once
// instead of waiting for the host's next unrelated re-render.
import { useEffect } from 'react';
import { subscribe } from '../../observatory/observatoryBus';

export function useSealRefresh(onSeal) {
  // Deferred like ReliquaryView: a bus event may fire during another component's render.
  useEffect(() => subscribe((evt) => {
    if (evt.category === 'edge' && evt.kind === 'kernel_sealed') queueMicrotask(onSeal);
  }), [onSeal]);
}
