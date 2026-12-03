import { test, expect } from '@playwright/test';
import { assertLayout, cutRope, freshStart, trackErrors, worldToPage } from './helpers';

test('home loads in Arabic RTL by default, offline-only, no errors, layout OK', async ({ page }) => {
  const done = trackErrors(page);
  const external: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4173')) external.push(r.url()); });
  await freshStart(page);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByTestId('btn-continue')).toHaveText('متابعة');
  await assertLayout(page);
  await page.getByTestId('btn-levels').click();
  await assertLayout(page);
  await page.getByTestId('level-1').click();
  await expect(page.getByTestId('game')).toBeVisible();
  await assertLayout(page);
  expect(external).toEqual([]);
  done();
});

test('only level 1 is open; locked levels cannot be entered', async ({ page }) => {
  await freshStart(page);
  await page.getByTestId('btn-levels').click();
  await expect(page.getByTestId('level-1')).not.toHaveClass(/locked/);
  for (let n = 2; n <= 10; n++) await expect(page.getByTestId(`level-${n}`)).toHaveClass(/locked/);
  await page.getByTestId('level-2').click({ force: true }); // a real tap on the aria-disabled tile
  await expect(page.getByTestId('levels')).toBeVisible();
  await expect(page.getByTestId('game')).toHaveCount(0);
  // the QA hook does not exist outside QA mode
  expect(await page.evaluate(() => 'orbito' in window || '__orbito' in window)).toBe(false);
});

test('play level 1 with a real swipe, unlock level 2, progress survives reload', async ({ page }, info) => {
  const done = trackErrors(page);
  await freshStart(page);
  await page.getByTestId('btn-continue').click();
  await expect(page.getByTestId('game')).toHaveAttribute('data-level', 'O01');
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('btn-start')).toBeHidden(); // start bar must not cover the play area
  await cutRope(page, info, 180, 30, 180, 100);
  const win = page.getByTestId('win');
  await expect(win).toBeVisible({ timeout: 10_000 });
  await expect(win).toHaveAttribute('data-stars', '3');
  await expect(page.getByTestId('unlocked')).toBeVisible();
  await assertLayout(page);
  await page.reload();
  await page.getByTestId('btn-levels').click();
  await expect(page.getByTestId('level-2')).not.toHaveClass(/locked/);
  await expect(page.getByTestId('level-3')).toHaveClass(/locked/);
  // Continue now opens the first uncleared level
  await page.getByTestId('btn-back').click();
  await page.getByTestId('btn-continue').click();
  await expect(page.getByTestId('game')).toHaveAttribute('data-level', 'O02');
  done();
});

test('replaying a cleared level gives no duplicate unlock and keeps the best', async ({ page }, info) => {
  await freshStart(page);
  await page.getByTestId('btn-continue').click();
  await page.getByTestId('btn-start').click();
  await cutRope(page, info, 180, 30, 180, 100);
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('btn-replay').click();
  await expect(page.getByTestId('win')).toHaveCount(0);
  await expect(page.getByTestId('btn-start')).toBeVisible();
  await page.getByTestId('btn-start').click();
  await cutRope(page, info, 180, 30, 180, 100);
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('unlocked')).toHaveCount(0);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v1')!));
  expect(save.highestUnlocked).toBe(2);
  expect(save.best.O01.stars).toBe(3);
});

test('fail screens show a clear reason and retry restarts with no penalty', async ({ page }) => {
  const done = trackErrors(page);
  await page.goto('/?qa');
  // O04 cut immediately -> the orb leaves the play area
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(3); o.schedule([[0, 'cut:A']]); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('fail')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('fail')).toHaveAttribute('data-reason', 'bounds');
  await expect(page.getByTestId('fail-reason')).toHaveText('خرجت الكرة من المنطقة');
  await page.getByTestId('btn-retry').click();
  await expect(page.getByTestId('game')).toHaveAttribute('data-tick', '0');
  await expect(page.getByTestId('btn-start')).toBeVisible();
  // O01 doing nothing -> timeout after 600 steps
  await page.evaluate(() => (window as any).__orbito.open(0));
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('fail')).toHaveAttribute('data-reason', 'timeout', { timeout: 15_000 });
  await expect(page.getByTestId('fail-reason')).toHaveText('انتهى الزمن');
  done();
});

test('background pauses on the same tick; continue resumes from it', async ({ page }) => {
  const done = trackErrors(page);
  await page.goto('/?qa');
  await page.evaluate(() => (window as any).__orbito.open(3)); // O04 swings from start
  await page.getByTestId('btn-start').click();
  await page.waitForFunction(() => Number(document.querySelector('[data-testid=game]')!.getAttribute('data-tick')) > 20);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByTestId('pause')).toBeVisible();
  const t1 = await page.getByTestId('game').getAttribute('data-tick');
  await page.waitForTimeout(600);
  expect(await page.getByTestId('game').getAttribute('data-tick')).toBe(t1);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByTestId('pause')).toBeVisible(); // stays paused until the player chooses
  await page.getByTestId('btn-resume').click();
  await page.waitForFunction((t) => Number(document.querySelector('[data-testid=game]')!.getAttribute('data-tick')) > Number(t), t1);
  done();
});

test('pause menu: exit mid-round asks for confirmation; restart resets the round', async ({ page }) => {
  await page.goto('/?qa');
  await page.evaluate(() => (window as any).__orbito.open(3));
  await page.getByTestId('btn-start').click();
  await page.waitForFunction(() => Number(document.querySelector('[data-testid=game]')!.getAttribute('data-tick')) > 5);
  await page.getByTestId('btn-pause').click();
  await page.getByTestId('btn-exit').click();
  await expect(page.getByTestId('confirm')).toBeVisible();
  await page.getByTestId('confirm-no').click();
  await expect(page.getByTestId('pause')).toBeVisible();
  await page.getByTestId('btn-pause-restart').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('game')).toHaveAttribute('data-tick', '0');
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'ready');
  // back before starting does not need a confirmation
  await page.getByTestId('btn-game-back').click();
  await expect(page.getByTestId('levels')).toBeVisible();
});

test('settings: switch to English (LTR) and back; toggles persist', async ({ page }) => {
  const done = trackErrors(page);
  await freshStart(page);
  await page.getByTestId('btn-settings').click();
  await page.getByTestId('lang-en').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByTestId('sound-off').click();
  await page.getByTestId('haptics-off').click();
  await assertLayout(page);
  await page.reload();
  await expect(page.getByTestId('btn-continue')).toHaveText('Continue');
  await page.getByTestId('btn-levels').click();
  await page.getByTestId('level-1').click();
  await expect(page.getByTestId('level-title')).toHaveText('Level 1 · First Drop');
  await assertLayout(page);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v1')!));
  expect(save.settings).toEqual({ locale: 'en', sound: false, haptics: false });
  await page.getByTestId('btn-game-back').click();
  await page.getByTestId('btn-back').click();
  await page.getByTestId('btn-settings').click();
  await page.getByTestId('lang-ar').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  done();
});

test('reset progress needs two confirmations', async ({ page }, info) => {
  await freshStart(page);
  await page.getByTestId('btn-continue').click();
  await page.getByTestId('btn-start').click();
  await cutRope(page, info, 180, 30, 180, 100);
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('btn-win-levels').click();
  await page.getByTestId('btn-back').click();
  await page.getByTestId('btn-settings').click();
  await page.getByTestId('btn-reset').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('confirm')).toBeVisible(); // second, final confirmation
  await page.getByTestId('confirm-no').click();
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v1')!))).highestUnlocked).toBe(2);
  await page.getByTestId('btn-reset').click();
  await page.getByTestId('confirm-yes').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('settings-note')).not.toBeEmpty();
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v1')!))).highestUnlocked).toBe(1);
});

test('QA save is separate from the player save', async ({ page }) => {
  await freshStart(page);
  await page.goto('/?qa');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(0); o.schedule([[0, 'cut:A']]); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  const keys = await page.evaluate(() => ({ qa: localStorage.getItem('orbito.qa.save.v1'), player: localStorage.getItem('orbito.save.v1') }));
  expect(keys.qa).not.toBeNull();
  expect(keys.player === null || JSON.parse(keys.player).highestUnlocked === 1).toBe(true);
});

test('level 10 win shows the prototype-complete screen and returns home', async ({ page }) => {
  await page.goto('/?qa');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(9); o.schedule(o.levels[9].solution); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('btn-next')).toHaveCount(0);
  await expect(page.getByTestId('unlocked')).toHaveCount(0);
  await page.getByTestId('btn-complete-home').click();
  await expect(page.getByTestId('home')).toBeVisible();
});

test('resizing / rotating keeps the play area fitted without scrolling', async ({ page }) => {
  await page.goto('/?qa');
  await page.evaluate(() => (window as any).__orbito.open(9));
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: vp.height, height: vp.width });
  await page.waitForTimeout(150);
  await assertLayout(page);
  const box = (await page.getByTestId('canvas').boundingBox())!;
  expect(box.width).toBeGreaterThan(50);
  expect(box.height).toBeGreaterThan(50);
  await page.setViewportSize(vp);
  await page.waitForTimeout(150);
  await assertLayout(page);
});

test('a real tap on the orb pops the bubble (O08)', async ({ page }, info) => {
  const done = trackErrors(page);
  await page.goto('/?qa');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(7); o.schedule([[0, 'cut:A']]); });
  await page.getByTestId('btn-start').click();
  await page.waitForFunction(() => (window as any).__orbito.state().mode === 'bubble');
  await page.evaluate(() => (window as any).__orbito.app.game.driver.pause()); // freeze to tap precisely
  const s = await page.evaluate(() => (window as any).__orbito.state());
  await page.evaluate(() => (window as any).__orbito.app.game.driver.resume());
  const p = await worldToPage(page, s.px, s.py - 3);
  if (info.project.use.hasTouch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await page.waitForFunction(() => (window as any).__orbito.state().mechanicsUsed.includes('pop'));
  expect(await page.evaluate(() => (window as any).__orbito.state().bubbleUsed)).toEqual([true]);
  done();
});

test('the free hint highlights without changing the result', async ({ page }) => {
  const done = trackErrors(page);
  await page.goto('/?qa');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(3); o.schedule(o.levels[3].solution); });
  await page.getByTestId('btn-hint').click();
  await expect(page.getByTestId('toast')).toHaveText('اقطع الحبل المضيء عند الوميض');
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('win')).toHaveAttribute('data-tick', '109', { timeout: 10_000 });
  await expect(page.getByTestId('win')).toHaveAttribute('data-stars', '3');
  done();
});

test('a progress write from another tab is not overwritten when this tab closes', async ({ page }) => {
  await freshStart(page);
  await page.evaluate(() => localStorage.setItem('orbito.save.v1', JSON.stringify({ version: 1, highestUnlocked: 3, best: { O01: { stars: 3, tick: 108 }, O02: { stars: 3, tick: 127 } }, settings: { locale: 'ar', sound: true, haptics: true } })));
  await page.reload();
  await page.getByTestId('btn-levels').click();
  await expect(page.getByTestId('level-3')).not.toHaveClass(/locked/);
});
