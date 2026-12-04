/**
 * All 100 levels: each reference solution is replayed through the real browser game loop
 * (requestAnimationFrame + fixed-step driver, ?qa: separate save, QA speed-up so the whole
 * campaign runs in minutes). The rules are identical at any speed: the driver still runs the
 * same fixed 1/120 s steps, only more of them per frame.
 */
import { test, expect } from '@playwright/test';
import { trackErrors } from './helpers.ts';
import { LEVELS } from '../../src/levels/campaign.ts';

test.describe.configure({ mode: 'parallel' });

for (const [i, l] of LEVELS.entries()) {
  test(`${String(l.n).padStart(3)} ${l.id}: reference solution wins at tick ${l.expect.winTick} with 3★ in the browser`, async ({ page }) => {
    const done = trackErrors(page);
    await page.goto('/?qa&notips&speed=6');
    await expect(page.getByTestId('qa-badge')).toBeVisible();
    await page.evaluate((i) => {
      const o = (window as unknown as { __orbito: { open: (i: number) => void; schedule: (e: unknown) => void; levels: { solution: unknown }[] } }).__orbito;
      o.open(i);
      o.schedule(o.levels[i].solution);
    }, i);
    await expect(page.getByTestId('game')).toHaveAttribute('data-level', l.id);
    await page.getByTestId('btn-start').click();
    const win = page.getByTestId('win');
    await expect(win).toBeVisible({ timeout: 20_000 });
    await expect(win).toHaveAttribute('data-tick', String(l.expect.winTick));
    await expect(win).toHaveAttribute('data-stars', '3');
    done();
  });
}
