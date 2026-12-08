import { test, expect } from '@playwright/test';
import { assertLayout, cutRope, dismissTip, freshStart, trackErrors, worldToPage } from './helpers.ts';
import { LEVELS } from '../../src/levels/campaign.ts';

const IDX = (id: string) => LEVELS.findIndex((l) => l.id === id);

test('home loads in Arabic RTL by default, offline-only, no errors, layout OK', async ({ page }) => {
  const done = trackErrors(page);
  const external: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4173')) external.push(r.url()); });
  await freshStart(page);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByTestId('btn-continue')).toContainText('العب');
  await assertLayout(page);
  await page.getByTestId('btn-levels').click();
  await assertLayout(page);
  await page.getByTestId('level-1').click();
  await expect(page.getByTestId('game')).toBeVisible();
  await expect(page.getByTestId('tip')).toBeVisible();
  await assertLayout(page);
  await dismissTip(page);
  await assertLayout(page);
  expect(external).toEqual([]);
  done();
});

test('only level 1 is open; locked levels cannot be entered', async ({ page }) => {
  await freshStart(page);
  await page.getByTestId('btn-levels').click();
  await expect(page.getByTestId('level-1')).not.toHaveClass(/locked/);
  await expect(page.locator('[data-testid^=sector-]')).toHaveCount(10);
  for (let n = 2; n <= 100; n += 7) await expect(page.getByTestId(`level-${n}`)).toHaveClass(/locked/);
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
  await dismissTip(page); // closing the tip starts the level: no Start button for players
  await expect(page.getByTestId('btn-start')).toBeHidden();
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'running');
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
  // the cut tip was seen once; O02 teaches stars in a banner, without stopping play
  await expect(page.getByTestId('tip')).toHaveCount(0);
  await expect(page.getByTestId('toast')).toHaveAttribute('data-tip', 'stars');
  done();
});

test('replaying a cleared level gives no duplicate unlock and keeps the best', async ({ page }, info) => {
  await freshStart(page);
  await page.getByTestId('btn-continue').click();
  await dismissTip(page);
  await cutRope(page, info, 180, 30, 180, 100);
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('btn-replay').click();
  await expect(page.getByTestId('win')).toHaveCount(0);
  await expect(page.getByTestId('btn-start')).toBeHidden(); // replay starts at once
  await expect(page.getByTestId('tip')).toHaveCount(0); // a tip is shown once only
  await cutRope(page, info, 180, 30, 180, 100);
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('unlocked')).toHaveCount(0);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v2')!));
  expect(save.highestUnlocked).toBe(2);
  expect(save.best.O01.stars).toBe(3);
});

test('fail screens show a clear reason and retry restarts with no penalty', async ({ page }) => {
  const done = trackErrors(page);
  await page.goto('/?qa&notips');
  // O04 cut immediately -> the orb leaves the play area
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(4); o.schedule([[0, 'cut:A']]); });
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
  await page.goto('/?qa&notips');
  await page.evaluate(() => (window as any).__orbito.open(4)); // O04 swings from start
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
  await page.goto('/?qa&notips');
  // O03 (two ropes): after cutting A the orb still hangs on B, so the round is in progress
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(9); o.schedule([[0, 'cut:A']]); });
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
  await page.getByTestId('sound-toggle').click();
  await page.getByTestId('haptics-toggle').click();
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-checked', 'false');
  await assertLayout(page);
  await page.reload();
  await expect(page.getByTestId('btn-continue')).toContainText('Play');
  await page.getByTestId('btn-levels').click();
  await page.getByTestId('level-1').click();
  await expect(page.getByTestId('level-title')).toHaveText('First Drop');
  await expect(page.getByTestId('level-goal')).toContainText('Level 1 · First Orbit');
  await expect(page.getByTestId('tip')).toContainText('Swipe across a rope');
  await dismissTip(page);
  await assertLayout(page);
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v2')!));
  expect(save.settings).toEqual({ locale: 'en', sound: false, haptics: false, motion: true, skin: 'violet', trail: 'classic' });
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
  await dismissTip(page);
  await cutRope(page, info, 180, 30, 180, 100);
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('btn-win-levels').click();
  await page.getByTestId('btn-back').click();
  await page.getByTestId('btn-settings').click();
  await page.getByTestId('btn-reset').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('confirm')).toBeVisible(); // second, final confirmation
  await page.getByTestId('confirm-no').click();
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v2')!))).highestUnlocked).toBe(2);
  await page.getByTestId('btn-reset').click();
  await page.getByTestId('confirm-yes').click();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('settings-note')).not.toBeEmpty();
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v2')!))).highestUnlocked).toBe(1);
});

test('QA save is separate from the player save', async ({ page }) => {
  await freshStart(page);
  await page.goto('/?qa&notips');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(0); o.schedule([[0, 'cut:A']]); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  const keys = await page.evaluate(() => ({ qa: localStorage.getItem('orbito.qa.save.v2'), player: localStorage.getItem('orbito.save.v2') }));
  expect(keys.qa).not.toBeNull();
  expect(keys.player === null || JSON.parse(keys.player).highestUnlocked === 1).toBe(true);
});

test('level 100 win shows the campaign-complete screen and returns home', async ({ page }) => {
  await page.goto('/?qa&notips&speed=4');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(99); o.schedule(o.levels[99].solution); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('btn-next')).toHaveCount(0);
  await expect(page.getByTestId('unlocked')).toHaveCount(0);
  await expect(page.getByTestId('celebration')).toHaveAttribute('data-kind', 'finale');
  await page.getByTestId('btn-complete-home').click();
  await expect(page.getByTestId('home')).toBeVisible();
});

test('resizing / rotating keeps the play area fitted without scrolling', async ({ page }) => {
  await page.goto('/?qa&notips');
  await page.evaluate(() => (window as any).__orbito.open(19));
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
  await page.goto('/?qa&notips');
  await page.evaluate((i) => { const o = (window as any).__orbito; o.open(i); o.schedule([[0, 'cut:A']]); }, IDX('O08'));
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
  await page.goto('/?qa&notips');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(4); o.schedule(o.levels[4].solution); });
  // progressive: element → relation (path) → move → timing, each press one step
  await page.getByTestId('btn-hint').click();
  await expect(page.getByTestId('toast')).toHaveText('١/٤ · انظر إلى الحبل المضيء');
  await page.getByTestId('btn-hint').click();
  await expect(page.getByTestId('toast')).toHaveAttribute('data-hint', /^game\.hint\.s2\./);
  await page.getByTestId('btn-hint').click();
  await expect(page.getByTestId('toast')).toHaveText('٣/٤ · اسحب إصبعك عبر الحبل المضيء لقطعه');
  await page.getByTestId('btn-hint').click();
  await expect(page.getByTestId('toast')).toHaveText('٤/٤ · اقطع عند الوميض');
  await expect(page.getByTestId('game')).toHaveAttribute('data-hint-step', '4');
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('win')).toHaveAttribute('data-tick', '109', { timeout: 10_000 });
  await expect(page.getByTestId('win')).toHaveAttribute('data-stars', '3');
  done();
});

test('a fifth press turns the hint off; the hint never costs stars', async ({ page }) => {
  await page.goto('/?qa&notips');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(0); o.schedule(o.levels[0].solution); });
  for (let i = 0; i < 5; i++) await page.getByTestId('btn-hint').click();
  await expect(page.getByTestId('game')).toHaveAttribute('data-hint-step', '0');
  await expect(page.getByTestId('game')).not.toHaveClass(/hint-on/);
  await page.getByTestId('btn-hint').click();
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('win')).toHaveAttribute('data-stars', '3', { timeout: 10_000 });
});

test('a moving level opens with a short reading pause that a tap skips', async ({ page }, info) => {
  await freshStart(page);
  await page.evaluate(() => localStorage.setItem('orbito.save.v2', JSON.stringify({ version: 2, highestUnlocked: 5, best: {}, tips: ['cut', 'bubble', 'switch', 'fan', 'portal', 'platform', 'crystal', 'mine', 'hazard', 'challenge'], settings: { locale: 'ar', sound: false, haptics: false, motion: true } })));
  await page.reload();
  await page.getByTestId('btn-levels').click();
  await page.getByTestId('level-5').click();
  const game = page.getByTestId('game');
  await expect(game).toHaveAttribute('data-reading', '1');
  await expect(game).toHaveAttribute('data-phase', 'ready');
  await expect(game).toHaveAttribute('data-tick', '0');
  await expect(game).toHaveAttribute('data-phase', 'running', { timeout: 3000 }); // starts on its own
  await page.getByTestId('btn-pause').click();
  await page.getByTestId('btn-pause-restart').click();
  await expect(game).toHaveAttribute('data-phase', 'ready');
  const box = (await page.getByTestId('canvas').boundingBox())!;
  if (info.project.use.hasTouch) await page.touchscreen.tap(box.x + 20, box.y + box.height - 20);
  else await page.mouse.click(box.x + 20, box.y + box.height - 20);
  await expect(game).toHaveAttribute('data-phase', 'running', { timeout: 500 });
});

test('a static level starts at once (no pause where nothing moves)', async ({ page }) => {
  await freshStart(page);
  await page.getByTestId('btn-continue').click();
  await dismissTip(page);
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'running');
  await expect(page.getByTestId('game')).not.toHaveAttribute('data-reading', '1');
});

test('challenge and sector wins celebrate; reduced motion keeps it still', async ({ page }) => {
  await page.goto('/?qa&notips&speed=4');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(4); o.schedule(o.levels[4].solution); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('celebration')).toHaveAttribute('data-kind', 'challenge', { timeout: 10_000 });
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(9); o.schedule(o.levels[9].solution); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('celebration')).toHaveAttribute('data-kind', 'sector', { timeout: 10_000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload(); // the OS preference is read at start
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(19); o.schedule(o.levels[19].solution); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('celebration')).toHaveClass(/still/, { timeout: 10_000 });
});

test('collection: achievements from progress; cosmetic looks unlock, persist and never change the result', async ({ page }) => {
  await freshStart(page);
  await page.getByTestId('btn-collection').click();
  await expect(page.getByTestId('ach-count')).toHaveText(/0\/11/);
  await expect(page.getByTestId('skin-aqua')).toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId('skin-aqua').click({ force: true });
  await expect(page.getByTestId('skin-violet')).toHaveAttribute('aria-pressed', 'true');
  await assertLayout(page);
  // a save that has cleared the first challenge (#5) with 3 stars on 1–5
  await page.evaluate(() => localStorage.setItem('orbito.save.v2', JSON.stringify({ version: 2, highestUnlocked: 6, best: { O01: { stars: 3, tick: 108 }, O02: { stars: 3, tick: 127 }, O06: { stars: 3, tick: 150 }, O05: { stars: 3, tick: 150 }, O04: { stars: 3, tick: 150 } }, tips: [], settings: { locale: 'en', sound: false, haptics: false, motion: true } })));
  await page.reload();
  await page.getByTestId('btn-collection').click();
  await expect(page.getByTestId('ach-first-challenge')).toHaveAttribute('data-done', 'true');
  await expect(page.getByTestId('ach-campaign')).toHaveAttribute('data-done', 'false');
  await page.getByTestId('skin-aqua').click();
  await expect(page.getByTestId('skin-aqua')).toHaveAttribute('aria-pressed', 'true');
  await assertLayout(page);
  await page.reload();
  await page.getByTestId('btn-collection').click();
  await expect(page.getByTestId('skin-aqua')).toHaveAttribute('aria-pressed', 'true');
});

test('the orb look is cosmetic: same solution, same tick and stars with any skin', async ({ page }) => {
  await page.goto('/?qa&notips');
  const run = async () => {
    await page.evaluate(() => { const o = (window as any).__orbito; o.open(4); o.schedule(o.levels[4].solution); });
    await page.getByTestId('btn-start').click();
    await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
    return [await page.getByTestId('win').getAttribute('data-tick'), await page.getByTestId('win').getAttribute('data-stars')];
  };
  const a = await run();
  await page.evaluate(() => { const k = 'orbito.qa.save.v2'; const d = JSON.parse(localStorage.getItem(k)!); d.settings.skin = 'nova'; d.settings.trail = 'aurora'; d.best = Object.fromEntries((window as any).__orbito.levels.map((l: any) => [l.id, { stars: 3, tick: 99 }])); d.highestUnlocked = 100; localStorage.setItem(k, JSON.stringify(d)); });
  await page.reload();
  expect(await run()).toEqual(a);
});

test('hardware back (Android): pauses a round, resumes from the dialog, steps back to home, then lets the app leave', async ({ page }) => {
  await page.goto('/?qa&notips');
  const back = () => page.evaluate(() => (window as any).__orbito.back());
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(4); });
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'running');
  expect(await back()).toBe(true);
  await expect(page.getByTestId('pause')).toBeVisible();
  const tick = await page.getByTestId('game').getAttribute('data-tick');
  expect(await back()).toBe(true); // closes the pause menu by resuming
  await expect(page.getByTestId('pause')).toHaveCount(0);
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'running');
  expect(Number(await page.getByTestId('game').getAttribute('data-tick'))).toBeGreaterThanOrEqual(Number(tick));
  await page.getByTestId('btn-pause').click();
  await page.getByTestId('btn-exit').click(); // no own action yet: leaves without a confirm
  await expect(page.getByTestId('levels')).toBeVisible();
  expect(await back()).toBe(true);
  await expect(page.getByTestId('home')).toBeVisible();
  expect(await back()).toBe(false); // home: the native shell minimises the app
});

test('"Next" stops the previous level: no background loop, no stale dialog over the new level', async ({ page }) => {
  await page.goto('/?qa&notips&speed=4');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(0); o.schedule(o.levels[0].solution); (window as any).__first = o.app.game; });
  await page.getByTestId('btn-start').click();
  await page.getByTestId('btn-next').click({ timeout: 10_000 });
  await expect(page.getByTestId('game')).toHaveAttribute('data-level', 'O02');
  const f0 = await page.evaluate(() => (window as any).__first.frames);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).__first.frames)).toBe(f0); // the old loop is stopped
  // a level left while its win dialog was pending never shows that dialog over the next one
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(0); o.schedule([[0, 'cut:A']]); });
  await page.getByTestId('btn-start').click();
  await page.evaluate(() => (window as any).__orbito.open(2));
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('win')).toHaveCount(0);
  await expect(page.getByTestId('game')).toHaveAttribute('data-level', 'O06');
});

test('large tablet (1024×1366): every screen and the game fit, nothing clipped, win dialog not dimmed', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1366 });
  await freshStart(page);
  await assertLayout(page);
  for (const id of ['btn-levels', 'btn-collection', 'btn-settings']) {
    await page.getByTestId(id).click();
    await assertLayout(page);
    await page.getByTestId('btn-back').click();
  }
  await page.goto('/?qa&notips&speed=4');
  await page.evaluate(() => { const o = (window as any).__orbito; o.open(9); o.schedule(o.levels[9].solution); });
  await assertLayout(page);
  await page.getByTestId('btn-start').click();
  await expect(page.getByTestId('win')).toBeVisible({ timeout: 10_000 });
  await assertLayout(page);
  // the celebration is drawn behind the dialog, never over it
  const z = await page.evaluate(() => [getComputedStyle(document.querySelector('.celebration')!).zIndex, getComputedStyle(document.querySelector('.overlay > .dialog')!).zIndex].map(Number));
  expect(z[0]).toBeLessThan(z[1]);
});

test('a progress write from another tab is not overwritten when this tab closes', async ({ page }) => {
  await freshStart(page);
  await page.evaluate(() => localStorage.setItem('orbito.save.v2', JSON.stringify({ version: 2, highestUnlocked: 3, best: { O01: { stars: 3, tick: 108 }, O02: { stars: 3, tick: 127 } }, tips: [], settings: { locale: 'ar', sound: true, haptics: true, motion: true } })));
  await page.reload();
  await page.getByTestId('btn-levels').click();
  await expect(page.getByTestId('level-3')).not.toHaveClass(/locked/);
});

test('a v1 save (10-level prototype) is migrated: records, settings and reachable levels kept', async ({ page }) => {
  await freshStart(page);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('orbito.save.v1', JSON.stringify({ version: 1, highestUnlocked: 4, best: { O01: { stars: 3, tick: 108 }, O02: { stars: 2, tick: 127 }, O03: { stars: 3, tick: 120 } }, settings: { locale: 'en', sound: true, haptics: true } }));
  });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await page.getByTestId('btn-levels').click();
  for (const n of [1, 2, 3, 4, 10, 11]) await expect(page.getByTestId(`level-${n}`)).not.toHaveClass(/locked/);
  await expect(page.getByTestId('level-12')).toHaveClass(/locked/);
  const v2 = await page.evaluate(() => JSON.parse(localStorage.getItem('orbito.save.v2')!));
  expect(v2.version).toBe(2);
  expect(v2.best.O03).toEqual({ stars: 3, tick: 120 });
});

test('challenge levels are marked in the level list and in the game', async ({ page }) => {
  await freshStart(page);
  await page.evaluate(() => localStorage.setItem('orbito.save.v2', JSON.stringify({ version: 2, highestUnlocked: 6, best: {}, tips: ['cut', 'stars', 'fan', 'bounce', 'swing'], settings: { locale: 'ar', sound: false, haptics: false, motion: true } })));
  await page.reload();
  await page.getByTestId('btn-levels').click();
  await expect(page.getByTestId('level-5')).toHaveClass(/boss/);
  await expect(page.getByTestId('level-4')).not.toHaveClass(/boss/);
  await expect(page.locator('.level-btn.boss')).toHaveCount(20);
  await page.getByTestId('level-5').click();
  await expect(page.getByTestId('boss-tag')).toBeVisible();
  // not a new gesture: explained in a banner while the level runs, no dialog
  await expect(page.getByTestId('tip')).toHaveCount(0);
  await expect(page.getByTestId('toast')).toHaveAttribute('data-tip', 'challenge');
  await expect(page.getByTestId('game')).toHaveAttribute('data-phase', 'running');
  await assertLayout(page);
  // shown once only
  await page.getByTestId('btn-game-back').click();
  await page.getByTestId('level-5').click();
  await expect(page.getByTestId('toast')).not.toHaveAttribute('data-tip', /challenge/);
});

test('a real tap on a switch fan button toggles it', async ({ page }, info) => {
  const done = trackErrors(page);
  const i = LEVELS.findIndex((l) => l.data.fans.some((f) => (f[6] ?? 0) > 0));
  const fi = LEVELS[i].data.fans.findIndex((f) => (f[6] ?? 0) > 0);
  await page.goto('/?qa&notips');
  await page.evaluate((i) => (window as any).__orbito.open(i), i);
  await page.getByTestId('btn-start').click();
  await page.evaluate(() => (window as any).__orbito.app.game.driver.pause());
  const before = await page.evaluate(() => (window as any).__orbito.state().fanOn);
  await page.evaluate(() => (window as any).__orbito.app.game.driver.resume());
  const f = LEVELS[i].data.fans[fi];
  const [x1, y1, x2, y2, ax, ay] = f;
  const bx = Math.max(16, Math.min(344, ax > 0 ? x1 + 14 : ax < 0 ? x2 - 14 : (x1 + x2) / 2));
  const by = Math.max(16, Math.min(524, ay > 0 ? y1 + 14 : ay < 0 ? y2 - 14 : (y1 + y2) / 2));
  const p = await worldToPage(page, bx, by);
  if (info.project.use.hasTouch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
  await page.waitForFunction(([fi, was]) => (window as any).__orbito.state().fanOn[fi] !== was, [fi, before[fi]] as const);
  done();
});

test('motion setting turns the animations off', async ({ page }) => {
  await freshStart(page);
  await page.getByTestId('btn-settings').click();
  await page.getByTestId('motion-toggle').click();
  await expect(page.locator('html')).toHaveClass(/still/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/still/);
});
