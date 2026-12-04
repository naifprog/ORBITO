/**
 * Documentation screenshots of the production build (dist/index.html, opened from disk —
 * offline). `npm run build && node tools/screenshots.ts`
 */
import { chromium, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const url = pathToFileURL(resolve('dist/index.html')).href;
const OUT = 'docs/screenshots';
const browser = await chromium.launch();

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${OUT}/v0.2-${name}.png` });
  console.log(`${OUT}/v0.2-${name}.png`);
}

const save = (highest: number, locale = 'ar') => JSON.stringify({
  version: 2, highestUnlocked: highest, tips: ['cut', 'stars', 'fan', 'bounce', 'swing', 'portal', 'hazard', 'bubble', 'tworopes', 'switch', 'crystal', 'mine', 'challenge'],
  best: Object.fromEntries(['O01', 'O02', 'O06', 'O05', 'O04', 'O09', 'O07', 'L008', 'L009', 'O03', 'L011', 'L012', 'L013'].slice(0, highest - 1).map((id, i) => [id, { stars: 3 - (i % 3 === 2 ? 1 : 0), tick: 100 }])),
  settings: { locale, sound: false, haptics: false, motion: true },
});

for (const locale of ['ar', 'en']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.evaluate((s) => localStorage.setItem('orbito.save.v2', s), save(14, locale));
  await page.goto(url);
  await shot(page, `home-${locale}`);
  if (locale === 'en') { await ctx.close(); continue; }
  await page.getByTestId('btn-levels').click();
  await shot(page, 'levels');
  await page.getByTestId('btn-back').click();
  await page.getByTestId('btn-settings').click();
  await shot(page, 'settings');
  await ctx.close();
}

// In-game views (QA mode: open any level, schedule the reference solution).
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
await page.goto(`${url}?qa&notips`);
type O = { open: (i: number) => void; schedule: (e: unknown) => void; levels: { id: string; solution: unknown }[] };
const levels = await page.evaluate(() => (window as unknown as { __orbito: O }).__orbito.levels.map((l) => l.id));
for (const [id, stopAt, name] of [['O01', 0, 'game-first'], ['L045', 60, 'game-mines'], ['L035', 50, 'game-crystal'], ['L100', 90, 'game-final-boss']] as const) {
  const i = levels.indexOf(id);
  await page.evaluate((i) => { const o = (window as unknown as { __orbito: O }).__orbito; o.open(i); o.schedule(o.levels[i].solution); }, i);
  if (stopAt) {
    await page.getByTestId('btn-start').click();
    await page.waitForFunction((t) => Number(document.querySelector('[data-testid=game]')!.getAttribute('data-tick')) >= t, stopAt);
    await page.evaluate(() => (window as unknown as { __orbito: { app: { game: { driver: { pause(): void } } } } }).__orbito.app.game.driver.pause());
  }
  await shot(page, name);
}
const i = levels.indexOf('L010') >= 0 ? levels.indexOf('L010') : 9;
await page.evaluate((i) => { const o = (window as unknown as { __orbito: O }).__orbito; o.open(i); o.schedule(o.levels[i].solution); }, i);
await page.getByTestId('btn-start').click();
await page.getByTestId('win').waitFor({ timeout: 15_000 });
await shot(page, 'win');
await browser.close();
