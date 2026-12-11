// Load-path timestamps for the "unshaded sphere on phones" investigation (branch perf/mercury-mobile-load).
// Off unless the page is dev or opened with ?mercuryPerf — production pays one boolean check per call.
// Read the result in the console (window.__mercuryLoad.report()) or remote-debug the phone and run it there.
// All times are performance.now() (ms since navigation start), so they line up with a DevTools trace.

const ON = typeof window !== 'undefined'
  && (import.meta.env.DEV || /[?&]mercuryPerf\b/.test(window.location.search));

const marks = new Map();
const frames = [];          // first frame deltas (ms), the compile / upload hitches live here
const FRAME_CAP = 12;
const SETTLE_MS = 1500;
const FALLBACK_MS = 20000;
const TAG = 'MERCURY_PERF_REPORT:';
let emitted = false;

export function loadMark(name, detail) {
  if (!ON || marks.has(name)) return;
  const t = performance.now();
  marks.set(name, { t, detail });
  performance.mark(`mercury:${name}`);
  if (name === 'planet-mount') setTimeout(emitReport, FALLBACK_MS);                 // maps never bound: report what exists
  if (name === 'first-frame-maps-bound') setTimeout(emitReport, SETTLE_MS);         // let the upload frame and program link land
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
      const r = buildReport();
      console.table(r.rows);
      console.table(r.resources);
      console.log('first frame deltas (ms):', r.frames.join(', '));
      return r;
    },
  };
}

function buildReport() {
  const t0 = marks.get('planet-mount')?.t ?? 0;
  const rows = [...marks].map(([name, { t, detail }]) => ({ mark: name, atMs: Math.round(t), sincePlanetMountMs: Math.round(t - t0), detail: detail ?? '' }));
  return { rows, resources: resourceRows(), frames: [...frames], ua: navigator.userAgent };
}

// Once per page: a tagged console line (adb logcat / remote DevTools) and an on-screen box to read or copy off the phone.
function emitReport() {
  if (emitted) return;
  emitted = true;
  const json = JSON.stringify(buildReport());
  console.log(`${TAG} ${json}`);
  showOverlay(json);
}

function showOverlay(json) {
  const pre = document.createElement('pre');
  pre.textContent = json;
  pre.setAttribute('data-mercury-perf', '');
  pre.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:2147483647;max-width:92vw;max-height:40vh;overflow:auto;'
    + 'margin:0;padding:6px;font:10px/1.3 monospace;color:#9f9;background:rgba(0,0,0,.85);border:1px solid #373;'
    + 'white-space:pre-wrap;word-break:break-all;user-select:text;';
  // Tap: copy to clipboard where allowed. Long-press still selects text. Double-tap dismisses.
  pre.addEventListener('click', () => { navigator.clipboard?.writeText(json).catch(() => {}); });
  pre.addEventListener('dblclick', () => pre.remove());
  document.body.appendChild(pre);
}
