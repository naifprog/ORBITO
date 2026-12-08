/**
 * Performance probe of the production build (dist/index.html from disk): time to the home
 * screen, and frame pacing while the reference solution of the heaviest levels plays.
 * Runs with and without 4× CPU throttling. `npm run build && node tools/perf.ts`
 */
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const url = pathToFileURL(resolve('dist/index.html')).href;
const browser = await chromium.launch();
type O = { open: (i: number) => void; schedule: (e: unknown) => void; levels: { id: string; solution: unknown }[] };

for (const rate of [1, 4]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const loads: number[] = [];
  for (let k = 0; k < 3; k++) {
    const t0 = Date.now();
    await page.goto(`${url}?qa&notips`);
    await page.getByTestId('home').waitFor();
    loads.push(Date.now() - t0);
  }
  const out: string[] = [];
  const HINT = process.argv.includes('--hint'); // also measure with the progressive hint planner running
  for (const id of ['L045', 'L075', 'L095', 'L100']) {
    await page.goto(`${url}?qa&notips`);
    const i = await page.evaluate((id) => (window as unknown as { __orbito: O }).__orbito.levels.findIndex((l) => l.id === id), id);
    await page.evaluate((i) => { const o = (window as unknown as { __orbito: O }).__orbito; o.open(i); o.schedule(o.levels[i].solution); }, i);
    if (HINT) for (let k = 0; k < 4; k++) await page.getByTestId('btn-hint').click();
    await page.getByTestId('btn-start').click();
    const frames = await page.evaluate(() => new Promise<number[]>((done) => {
      const ts: number[] = [];
      const f = (t: number) => { ts.push(t); if (ts.length < 180) requestAnimationFrame(f); else done(ts); };
      requestAnimationFrame(f);
    }));
    const d = frames.slice(1).map((t, k) => t - frames[k]).sort((a, b) => a - b);
    const avg = (frames[frames.length - 1] - frames[0]) / (frames.length - 1);
    const heap = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
    out.push(`${id}: heap ${(heap.usedSize / 1048576).toFixed(1)} MB, ${(1000 / avg).toFixed(1)} fps avg, p95 frame ${d[Math.floor(d.length * 0.95)].toFixed(1)} ms, worst ${d[d.length - 1].toFixed(1)} ms`);
  }
  console.log(`${HINT ? '[hint on] ' : ''}CPU ×${rate}: home ready ${loads.join(' / ')} ms (incl. navigation)\n  ${out.join('\n  ')}`);
  await ctx.close();
}
await browser.close();
