// Phone micro-benchmark for the albedo upload stall (?mercuryPerf&mercuryBench). It runs on a scratch WebGL2 canvas
// after the page report, freezes the page for a few seconds on purpose, and prints one tagged console line plus an
// on-screen box. Question it answers: where do the ~0.4-2.1 s of gl.initTexture(albedo) go on this GPU?
//   - texImage2D itself, or generateMipmap?  - sRGB8_ALPHA8 vs RGBA8?  - ImageBitmap vs pre-decoded <img>?
//   - would uploading the same pixels in strips (texSubImage2D, one per frame) keep every call small?
import { MAPS } from './mercuryMaps.generated';

const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
const OPTS = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const now = () => performance.now();
const ms = (fn) => { const a = now(); fn(); return Math.round(now() - a); };

export async function runUploadBench() {
  const set = isMobile ? MAPS.mobile : MAPS.desktop;
  const blob = await (await fetch(set.albedo)).blob();
  const bmp = await createImageBitmap(blob, OPTS);
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode(); // decoded up front: the <img> rows measure upload only, like the bitmap rows
  const w = bmp.width, h = bmp.height;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4;
  const gl = canvas.getContext('webgl2');
  if (!gl) return [{ error: 'no webgl2' }];
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);

  const rows = [];
  const full = (label, src, internal, mips) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    const up = ms(() => gl.texImage2D(gl.TEXTURE_2D, 0, internal, gl.RGBA, gl.UNSIGNED_BYTE, src));
    const mip = mips ? ms(() => gl.generateMipmap(gl.TEXTURE_2D)) : 0;
    const fin = ms(() => gl.finish());
    gl.deleteTexture(tex);
    rows.push({ label, upload: up, mip, finish: fin });
  };
  for (const pass of [1, 2]) { // pass 1 pays any first-use cost, pass 2 is the steady state
    full(`bitmap sRGB8_A8 +mips #${pass}`, bmp, gl.SRGB8_ALPHA8, true);
    full(`bitmap RGBA8 +mips #${pass}`, bmp, gl.RGBA8, true);
    full(`bitmap sRGB8_A8 nomips #${pass}`, bmp, gl.SRGB8_ALPHA8, false);
    full(`img sRGB8_A8 +mips #${pass}`, img, gl.SRGB8_ALPHA8, true);
    full(`img RGBA8 +mips #${pass}`, img, gl.RGBA8, true);
  }

  // Strips: same pixels, 8 texSubImage2D calls, one per frame. Timing only (the strips are not re-flipped).
  const STRIPS = 8, sh = h / STRIPS;
  const strips = await Promise.all(Array.from({ length: STRIPS }, (_, i) =>
    createImageBitmap(bmp, 0, i * sh, w, sh, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
  gl.texStorage2D(gl.TEXTURE_2D, levels, gl.SRGB8_ALPHA8, w, h);
  const per = [];
  for (let i = 0; i < STRIPS; i++) {
    per.push(ms(() => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, i * sh, gl.RGBA, gl.UNSIGNED_BYTE, strips[i])));
    await new Promise((r) => requestAnimationFrame(r));
  }
  const mip = ms(() => gl.generateMipmap(gl.TEXTURE_2D));
  const fin = ms(() => gl.finish());
  rows.push({ label: `strips x${STRIPS} sRGB8_A8`, perStrip: per, maxStrip: Math.max(...per), mip, finish: fin });
  gl.deleteTexture(tex);
  return rows;
}

export async function runAndShow() {
  let rows;
  try { rows = await runUploadBench(); } catch (e) { rows = [{ error: String(e) }]; }
  const json = JSON.stringify({ size: 'albedo', rows });
  console.log(`MERCURY_UPLOAD_BENCH: ${json}`);
  const pre = document.createElement('pre');
  pre.textContent = json;
  pre.style.cssText = 'position:fixed;left:4px;top:4px;z-index:2147483647;max-width:92vw;max-height:40vh;overflow:auto;'
    + 'margin:0;padding:6px;font:10px/1.3 monospace;color:#ff9;background:rgba(0,0,0,.85);border:1px solid #773;'
    + 'white-space:pre-wrap;word-break:break-all;user-select:text;';
  pre.addEventListener('click', () => { navigator.clipboard?.writeText(json).catch(() => {}); });
  pre.addEventListener('dblclick', () => pre.remove());
  document.body.appendChild(pre);
}
