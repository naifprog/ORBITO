/**
 * Store screenshots of the production build (dist/index.html, offline), AR and EN, with a caption band:
 *   play/      1080×1920  (Google Play phone, 9:16)
 *   ios-6.9/   1290×2796  (App Store iPhone 6.9")
 *   ipad-13/   2048×2732  (App Store iPad 13")
 * JPEG (no transparency). `npm run build && node tools/store-screenshots.ts`
 */
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';

const url = pathToFileURL(resolve('dist/index.html')).href;
const OUT = 'docs/store/screenshots';
type Loc = 'ar' | 'en';

const DEVICES = [
  { dir: 'play', w: 1080, h: 1920, vw: 405, vh: 720, dpr: 1080 / 405 },
  { dir: 'ios-6.9', w: 1290, h: 2796, vw: 430, vh: 932, dpr: 3 },
  { dir: 'ipad-13', w: 2048, h: 2732, vw: 1024, vh: 1366, dpr: 2 },
];

const CAP: Record<string, [string, string]> = {
  play: ['اقطع الحبل… ودع المدار يتأرجح', 'Cut the rope. Let the orb swing.'],
  hint: ['تلميحات مجانية خطوة بخطوة', 'Free hints, one step at a time'],
  challenge: ['20 مرحلة تحدٍّ وخاتمة استثنائية', '20 challenge levels and a grand finale'],
  levels: ['100 مرحلة في 10 قطاعات', '100 levels across 10 sectors'],
  looks: ['إنجازات ومظاهر تُفتح باللعب', 'Achievements and looks to unlock'],
  win: ['دون إنترنت · دون إعلانات · محاولات بلا حدود', 'Offline · No ads · Unlimited retries'],
};

const ids = ['O01', 'O02', 'O06', 'O05', 'O04', 'O09', 'O07', 'L008', 'L009', 'O03', 'L011', 'L012', 'L013', 'L014', 'L015', 'L016', 'L017', 'L018', 'L019', 'L020', 'L021', 'L022', 'L023'];
const save = (loc: Loc) => JSON.stringify({
  version: 2, highestUnlocked: 24, improved: 4,
  tips: ['cut', 'stars', 'fan', 'bounce', 'swing', 'portal', 'hazard', 'bubble', 'tworopes', 'switch', 'crystal', 'mine', 'challenge'],
  best: Object.fromEntries(ids.map((id, i) => [id, { stars: i % 4 === 3 ? 2 : 3, tick: 100 }])),
  settings: { locale: loc, sound: false, haptics: false, motion: true, skin: 'aqua', trail: 'comet' },
});

async function raw(page: Page): Promise<string> {
  await page.waitForTimeout(500);
  return (await page.screenshot({ type: 'png' })).toString('base64');
}

type O = { open(i: number): void; schedule(e: unknown): void; levels: { solution: [number, string][] }[] };

async function scenes(page: Page, loc: Loc): Promise<[string, string][]> {
  const out: [string, string][] = [];
  const qa = async (i: number, ms: number, hintPresses = 0, speed = 1) => {
    await page.goto(`${url}?qa&notips${speed > 1 ? `&speed=${speed}` : ''}`);
    await page.evaluate((s) => localStorage.setItem('orbito.qa.save.v2', s), save(loc));
    await page.goto(`${url}?qa&notips${speed > 1 ? `&speed=${speed}` : ''}`);
    await page.evaluate((i) => { const o = (window as unknown as { __orbito: O }).__orbito; o.open(i); o.schedule(o.levels[i].solution); }, i);
    for (let k = 0; k < hintPresses; k++) await page.getByTestId('btn-hint').click();
    await page.getByTestId('btn-start').click();
    await page.waitForTimeout(ms);
  };
  await qa(32, 900);
  out.push(['play', await raw(page)]);
  await qa(46, 400, 2);
  out.push(['hint', await raw(page)]);
  await qa(74, 1300);
  out.push(['challenge', await raw(page)]);
  await page.goto(url);
  await page.evaluate((s) => localStorage.setItem('orbito.save.v2', s), save(loc));
  await page.goto(url);
  await page.getByTestId('btn-levels').click();
  out.push(['levels', await raw(page)]);
  await page.getByTestId('btn-back').click();
  await page.getByTestId('btn-collection').click();
  out.push(['looks', await raw(page)]);
  await qa(9, 0, 0, 4);
  await page.getByTestId('win').waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1800); // dialog fully in, celebration under way
  out.push(['win', await raw(page)]);
  return out;
}

const browser = await chromium.launch();
for (const dev of DEVICES) {
  for (const loc of ['ar', 'en'] as Loc[]) {
    mkdirSync(`${OUT}/${dev.dir}`, { recursive: true });
    // the game is captured at 80% of the frame height, under a caption band
    const gh = Math.round(dev.vh * 0.8);
    const ctx = await browser.newContext({ viewport: { width: dev.vw, height: gh }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: dev.dir !== 'ipad-13' });
    const page = await ctx.newPage();
    const shots = await scenes(page, loc);
    await page.setViewportSize({ width: dev.vw, height: dev.vh });
    let n = 0;
    for (const [key, png] of shots) {
      n++;
      const cap = CAP[key][loc === 'ar' ? 0 : 1];
      const fs = Math.round(dev.vw * (dev.dir === 'ipad-13' ? 0.05 : 0.068));
      await page.setContent(`<html dir="${loc === 'ar' ? 'rtl' : 'ltr'}"><body style="margin:0;width:${dev.vw}px;height:${dev.vh}px;overflow:hidden;
        background:radial-gradient(circle at 50% 0%, #3B2C93, #1D1557 55%, #0B0828);font-family:'Noto Sans Arabic',system-ui,sans-serif">
        <div style="height:${dev.vh - gh}px;display:flex;align-items:center;justify-content:center;padding:0 6%;box-sizing:border-box;text-align:center;
          color:#fff;font-weight:800;font-size:${fs}px;line-height:1.25;text-shadow:0 2px 12px rgba(0,0,0,.5)">${cap}</div>
        <img src="data:image/png;base64,${png}" style="display:block;width:${dev.vw}px;height:${gh}px"></body></html>`);
      await page.waitForTimeout(150);
      const file = `${OUT}/${dev.dir}/${loc}-${n}-${key}.jpg`;
      await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
      console.log(file);
    }
    await ctx.close();
  }
}
await browser.close();
