/**
 * Every level's reference solution, replayed through the real browser game loop
 * (requestAnimationFrame + fixed-step driver) using the QA tick scheduler (?qa, separate save).
 */
import { test, expect } from '@playwright/test';
import { trackErrors } from './helpers';

const EXPECT = [
  ['O01', 108], ['O02', 127], ['O03', 120], ['O04', 109], ['O05', 141],
  ['O06', 117], ['O07', 119], ['O08', 184], ['O09', 116], ['O10', 162],
] as const;

for (const [i, [id, tick]] of EXPECT.entries()) {
  test(`${id}: reference solution wins at tick ${tick} with 3 stars in the browser`, async ({ page }) => {
    const done = trackErrors(page);
    await page.goto('/?qa');
    await expect(page.getByTestId('qa-badge')).toBeVisible();
    await page.evaluate((i) => {
      const o = (window as unknown as { __orbito: { open: (i: number) => void; schedule: (e: unknown) => void; levels: { solution: unknown }[] } }).__orbito;
      o.open(i);
      o.schedule(o.levels[i].solution);
    }, i);
    await expect(page.getByTestId('game')).toHaveAttribute('data-level', id);
    await page.getByTestId('btn-start').click();
    const win = page.getByTestId('win');
    await expect(win).toBeVisible({ timeout: 10_000 });
    await expect(win).toHaveAttribute('data-tick', String(tick));
    await expect(win).toHaveAttribute('data-stars', '3');
    await expect(page.getByTestId('star-counter')).toContainText('3/3');
    done();
  });
}
