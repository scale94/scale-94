// Load-path timing marks for /MERCURY (branch perf/mercury-mobile-load: the "unshaded sphere on phones" investigation).
// Off unless the page is dev or opened with ?mercuryPerf, so production pays one boolean check per call. With it on, the
// numbers land ~1.5 s after the planet shows (6 s if the maps never bind): one tagged console line
// (MERCURY_PERF_REPORT:) and a small on-screen box (tap = copy, double-tap = dismiss), also window.__mercuryLoad.report().
// All times are performance.now() (ms since navigation start), so they line up with a DevTools trace.
//
// What the phone traces found (OnePlus 9 Pro, 2026-12): the map fetch, decode, upload, shader builds and first draws are all
// cheap; the remaining 0.55 s / ~2.2 s wait is the first blocking GL call in the Mercury context, cause unknown.

const ON = typeof window !== 'undefined'
  && (import.meta.env.DEV || /[?&]mercuryPerf\b/.test(window.location.search));

const SETTLE_MS = 1500;
const FALLBACK_MS = 20000; // the planet never showed: report what exists
const TAG = 'MERCURY_PERF_REPORT:';

const marks = new Map();
const longTasks = [];
let emitted = false;

export function loadMarksOn() { return ON; }

export function loadMark(name, detail) {
  if (!ON || marks.has(name)) return;
  marks.set(name, { t: performance.now(), detail });
  performance.mark(`mercury:${name}`);
  if (name === 'planet-mount') setTimeout(emitReport, FALLBACK_MS);
  if (name === 'planet-shown') setTimeout(emitReport, SETTLE_MS);
}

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

function buildReport() {
  const t0 = marks.get('planet-mount')?.t ?? 0;
  const rows = [...marks].map(([name, { t, detail }]) => ({ mark: name, atMs: Math.round(t), sincePlanetMountMs: Math.round(t - t0), detail: detail ?? '' }));
  return { rows, resources: resourceRows(), longTasks: [...longTasks], nowMs: Math.round(performance.now()), ua: navigator.userAgent };
}

if (ON) {
  // Main-thread tasks over 50 ms (Chrome incl. Android): where the stalls sit, whoever caused them.
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (longTasks.length < 40) longTasks.push({ at: Math.round(e.startTime), ms: Math.round(e.duration) });
    }).observe({ type: 'longtask', buffered: true });
  } catch { /* longtask unsupported: the marks still report */ }
  performance.setResourceTimingBufferSize?.(2000); // the default 150 fills with dev modules and the map rows vanish
  window.__mercuryLoad = {
    marks,
    report() {
      const r = buildReport();
      console.table(r.rows);
      console.table(r.resources);
      return r;
    },
  };
}

// Once per page.
function emitReport() {
  if (emitted) return;
  emitted = true;
  const json = JSON.stringify(buildReport());
  console.log(`${TAG} ${json}`);
  const pre = document.createElement('pre');
  pre.textContent = json;
  pre.setAttribute('data-mercury-perf', '');
  pre.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:2147483647;max-width:92vw;max-height:40vh;overflow:auto;'
    + 'margin:0;padding:6px;font:10px/1.3 monospace;color:#9f9;background:rgba(0,0,0,.85);border:1px solid #373;'
    + 'white-space:pre-wrap;word-break:break-all;user-select:text;';
  pre.addEventListener('click', () => { navigator.clipboard?.writeText(json).catch(() => {}); });
  pre.addEventListener('dblclick', () => pre.remove());
  document.body.appendChild(pre);
}
