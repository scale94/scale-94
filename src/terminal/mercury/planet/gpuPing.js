// Phone diagnostic (?mercuryPerf&mercuryPing): is the ~0.5 s / ~2.15 s blocking wait a property of the GPU PROCESS at that
// moment (another page context compiling), or of the first sync in ANY fresh context?
//   Per-material bisect (2026-12, OnePlus 9 Pro): the whole wait lands on sync[0], the first sync in the Mercury context,
//   behind a 4.6 kchar shader that cannot cost that; every later sync, beads' 23.6 kchar shader included, is ~1-20 ms.
// A scratch context created at module load pings the GPU process every 100 ms with a blocking 1-pixel readPixels.
//   * Its FIRST ping costs ~0.5 s or ~2.15 s too  -> the wait is "first sync in a new context"; creating the real context
//     earlier (during the boot) is the fix to chase.
//   * Pings spike around t = 6.4-8.6 s only       -> the GPU process is busy with something else then; the contexts log
//     says which page canvas was created when.
// Also logs every WebGL context created from now on (time, type, size) so a spike can be matched to its creator.
const log = { contexts: [], firstPingMs: null, pingCount: 0, spikes: [] };
window.__mercuryPingLog = log;

export function startGpuPing() {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function getContextLogged(type, ...rest) {
    const r = orig.call(this, type, ...rest);
    if (r && /webgl/.test(type)) log.contexts.push({ at: Math.round(performance.now()), type, w: this.width, h: this.height, cls: (this.className || this.id || '').toString().slice(0, 24) });
    return r;
  };
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const gl = canvas.getContext('webgl2');
  if (!gl) return;
  const px = new Uint8Array(4);
  const ping = () => {
    const a = performance.now();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const ms = Math.round(performance.now() - a);
    if (log.firstPingMs === null) log.firstPingMs = ms;
    log.pingCount++;
    if (ms >= 5 && log.spikes.length < 60) log.spikes.push([Math.round(a), ms]);
  };
  ping();
  const id = setInterval(ping, 100);
  setTimeout(() => { clearInterval(id); gl.getExtension('WEBGL_lose_context')?.loseContext(); }, 12000);
}
