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
// Soak: open, play and leave 40 levels; the heap after a forced GC must return near its start.
if (process.argv.includes('--soak')) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.goto(`${url}?qa&notips&speed=4`);
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return ((await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }).usedSize / 1048576; };
  await page.evaluate(() => (window as unknown as { __orbito: O }).__orbito.open(0));
  const h0 = await heap();
  const N = Number(process.env.SOAK ?? 40);
  for (let k = 0; k < N; k++) {
    const i = (k * 37) % 100;
    await page.evaluate((i) => { const o = (window as unknown as { __orbito: O }).__orbito; o.open(i); o.schedule(o.levels[i].solution); }, i);
    if (k % 2) for (let j = 0; j < 4; j++) await page.getByTestId('btn-hint').click();
    await page.getByTestId('btn-start').click();
    await page.waitForTimeout(400);
  }
  await page.evaluate(() => (window as unknown as { __orbito: O }).__orbito.open(0));
  await page.waitForTimeout(500);
  const h1 = await heap();
  console.log(`soak: ${N} levels opened/played/left — heap after GC ${h0.toFixed(1)} MB → ${h1.toFixed(1)} MB (${h1 - h0 >= 0 ? '+' : ''}${(h1 - h0).toFixed(1)} MB), DOM nodes ${await page.evaluate(() => document.getElementsByTagName('*').length)}`);
  await ctx.close();
}
await browser.close();
