// River-vein motion capture (river veins piece 2, Task 8). Headless Chrome
// (SwiftShader), desktop 1440×1000 @1x and phone 390×844 @3x:
//   - mean frame cost over 5 s with every vein at rest, then with the Danube lit;
//   - the Danube zoom 8× at 125 ms (DANUBE preset → its vein is lit);
//   - NORTH KOREA → RUN AUDIT, the sealed veto vein 8× at 125 ms;
//   - the full hero once per state.
// Each 8-frame sequence is also written as one contact sheet (4 × 2), and the
// mean absolute pixel change between consecutive frames is printed: a lit
// vein whose crest advances changes every frame; a frozen one does not.
//
//   node scripts/veinMotion.mjs [outDir]
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './cdp.mjs';
import { decodePng } from './_png.mjs';

const OUT = process.argv[2] || join(tmpdir(), 'ledger-vein-motion');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HERO = `document.querySelector('canvas[aria-label^="Ledger ocean"]')`;
const NAV = `[...document.querySelectorAll('button[aria-label="Ledger"]')].find((b) => b.offsetParent)`;
const VIEWS = [
  { name: 'desktop', width: 1440, height: 1000, dpr: 1, mobile: false },
  { name: 'mobile', width: 390, height: 844, dpr: 3, mobile: true },
];
const DANUBE = [[13, 49], [31, 43]];
const HAMHUNG = [[125.5, 41], [129.5, 38.5]];
const FRAMES = 8;
const STEP_MS = 125;

const PROBE = `(() => {
  window.__cost = [];
  const orig = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => orig((t) => {
    const t0 = performance.now();
    cb(t);
    window.__cost.push(performance.now() - t0);
  });
})()`;
const meanCost = async (page) => {
  await page.eval('window.__cost = []');
  await sleep(5000);
  return page.eval(`(() => { const a = window.__cost; return { n: a.length, mean: +(a.reduce((s, v) => s + v, 0) / Math.max(1, a.length)).toFixed(2) }; })()`);
};

// 4 × 2 contact sheet, composed in the page (no image library in Node).
const sheet = (page, pngs) => page.eval(`(async () => {
  const urls = ${JSON.stringify(pngs.map((b) => `data:image/png;base64,${b.toString('base64')}`))};
  const imgs = await Promise.all(urls.map((u) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = u; })));
  const w = imgs[0].width; const h = imgs[0].height; const g = 4;
  const c = document.createElement('canvas');
  c.width = w * 4 + g * 3; c.height = h * 2 + g;
  const x = c.getContext('2d');
  x.fillStyle = '#222'; x.fillRect(0, 0, c.width, c.height);
  imgs.forEach((im, k) => x.drawImage(im, (k % 4) * (w + g), Math.floor(k / 4) * (h + g)));
  return c.toDataURL('image/png').split(',')[1];
})()`, { awaitPromise: true });

const meanAbsDiff = (a, b) => {
  const A = decodePng(a); const B = decodePng(b);
  let s = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    s += Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]);
  }
  return +(s / (A.data.length / 4) / 3).toFixed(3);
};

await mkdir(OUT, { recursive: true });
const server = await createServer({ server: { port: 5197, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
try {
  for (const v of VIEWS) {
    const page = await launch({ url: base, width: v.width, height: v.height, dpr: v.dpr });
    try {
      await page.send('Emulation.setDeviceMetricsOverride', {
        width: v.width, height: v.height, deviceScaleFactor: v.dpr, mobile: v.mobile,
      });
      await page.eval(PROBE);
      await page.waitFor(`!!(${NAV})`, { timeoutMs: 60000, label: 'Ledger nav' });
      await page.eval(`${NAV}.click()`);
      await page.waitFor(`(() => { const c = ${HERO}; return !!c && c.getBoundingClientRect().width > 200; })()`, {
        timeoutMs: 60000, label: 'ocean canvas',
      });
      await page.eval('window.scrollTo(0, 0)');
      await sleep(6000);
      const r = await page.eval(`(() => { const b = ${HERO}.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; })()`);
      const hero = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h), scale: 1 };
      const at = ([lon, lat]) => [r.x + ((lon + 180) / 360) * r.w, r.y + ((90 - lat) / 180) * r.h];
      const zoomClip = ([lon0, lat1], [lon1, lat0], scale = v.mobile ? 2 : 3) => {
        const [x0, y0] = at([lon0, lat1]); const [x1, y1] = at([lon1, lat0]);
        return { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0), scale };
      };
      const save = async (name, clip) => {
        const path = join(OUT, name);
        const buf = await page.screenshot({ path, clip });
        console.log(path);
        return buf;
      };
      const sequence = async (name, clip) => {
        const frames = [];
        const t0 = Date.now();
        for (let k = 0; k < FRAMES; k++) {
          await sleep(Math.max(0, t0 + k * STEP_MS - Date.now()));
          await page.eval('window.scrollTo(0, 0)');
          frames.push(await page.screenshot({ clip }));
        }
        const path = join(OUT, `${v.name}-${name}-sheet.png`);
        await writeFile(path, Buffer.from(await sheet(page, frames), 'base64'));
        console.log(path);
        const diffs = frames.slice(1).map((f, k) => meanAbsDiff(frames[k], f));
        console.log(`${v.name} ${name}: frame-to-frame mean |Δ| ${JSON.stringify(diffs)} over ${Date.now() - t0} ms`);
        return frames;
      };
      const clickText = (text) => page.eval(`(() => {
        const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)});
        if (b) b.click();
        return !!b;
      })()`);

      // Rest: every vein a hairline, no parcels.
      await save(`${v.name}-rest-hero.png`, hero);
      const restCost = await meanCost(page);
      await sequence('rest-danube', zoomClip(...DANUBE, v.mobile ? 3 : 8));

      // DANUBE preset: the Danube's vein lit, carrier + bloom + breathing plume.
      if (!(await clickText('DANUBE'))) throw new Error('DANUBE preset button not found');
      await sleep(800);
      await page.eval('window.scrollTo(0, 0)');
      await save(`${v.name}-danube-hero.png`, hero);
      await sequence('danube', zoomClip(...DANUBE, v.mobile ? 3 : 8));
      const activeCost = await meanCost(page);

      // NORTH KOREA → RUN AUDIT: the sealed veto vein.
      if (!(await clickText('NORTH KOREA'))) throw new Error('NORTH KOREA preset button not found');
      await sleep(400);
      if (!(await clickText('RUN AUDIT'))) throw new Error('RUN AUDIT button not found');
      await sleep(4000);   // seal flare + cascade
      await page.eval('window.scrollTo(0, 0)');
      await save(`${v.name}-veto-hero.png`, hero);
      await sequence('veto', zoomClip(...HAMHUNG, v.mobile ? 5 : 14));

      const ratio = activeCost.mean / Math.max(1e-6, restCost.mean);
      console.log(`${v.name} frame cost: rest ${JSON.stringify(restCost)} · active ${JSON.stringify(activeCost)} · ratio ${ratio.toFixed(2)}`);
      const errors = page.consoleErrors();
      if (errors.length) console.log(`${v.name} console errors: ${JSON.stringify(errors)}`);
    } finally {
      await page.close();
    }
  }
} finally {
  await server.close();
}
process.exit(0);
