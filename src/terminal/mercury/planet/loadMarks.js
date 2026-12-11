// Load-path timestamps for the "unshaded sphere on phones" investigation (branch perf/mercury-mobile-load).
// Off unless the page is dev or opened with ?mercuryPerf — production pays one boolean check per call.
// Read the result in the console (window.__mercuryLoad.report()) or remote-debug the phone and run it there.
// All times are performance.now() (ms since navigation start), so they line up with a DevTools trace.

const ON = typeof window !== 'undefined'
  && (import.meta.env.DEV || /[?&]mercuryPerf\b/.test(window.location.search));

const marks = new Map();
const frames = [];          // first frame deltas (ms), the compile / upload hitches live here
const FRAME_CAP = 12;

export function loadMark(name, detail) {
  if (!ON || marks.has(name)) return;
  const t = performance.now();
  marks.set(name, { t, detail });
  performance.mark(`mercury:${name}`);
}

export function loadFrame(deltaS) {
  if (!ON || frames.length >= FRAME_CAP) return;
  frames.push(+(deltaS * 1000).toFixed(1));
}

export function loadMarksOn() { return ON; }

function resourceRows() {
  return performance.getEntriesByType('resource')
    .filter((e) => /\/mercury\/(albedo|dem)-/.test(e.name))
    .map((e) => ({
      file: e.name.split('/').pop(),
      startMs: Math.round(e.startTime),
      fetchMs: Math.round(e.duration),
      kB: Math.round((e.transferSize || e.encodedBodySize) / 1024),
      cached: e.transferSize === 0,
    }));
}

if (ON) {
  window.__mercuryLoad = {
    marks,
    frames,
    report() {
      const t0 = marks.get('planet-mount')?.t ?? 0;
      const rows = [...marks].map(([name, { t, detail }]) => ({ mark: name, atMs: Math.round(t), sincePlanetMountMs: Math.round(t - t0), detail: detail ?? '' }));
      console.table(rows);
      console.table(resourceRows());
      console.log('first frame deltas (ms):', frames.join(', '));
      return { rows, resources: resourceRows(), frames: [...frames] };
    },
  };
}
