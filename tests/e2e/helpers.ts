import { expect, type Page, type TestInfo } from '@playwright/test';

export const LEVEL_DATA = {
  O01: { rope: { ax: 180, ay: 30, bx: 180, by: 100 } },
} as const;

/** Collect console errors and page errors; assert none at the end. */
export function trackErrors(page: Page): () => void {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return () => expect(errors, 'console/page errors').toEqual([]);
}

/** World (360×540) -> page coordinates, mirroring Renderer.resize(). */
export async function worldToPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const box = (await page.getByTestId('canvas').boundingBox())!;
  const scale = Math.min(box.width / 360, box.height / 540);
  const ox = (box.width - 360 * scale) / 2, oy = (box.height - 540 * scale) / 2;
  return { x: box.x + ox + x * scale, y: box.y + oy + y * scale };
}

/** A real swipe: touch events on touch projects (via CDP), mouse drag otherwise. */
export async function swipe(page: Page, info: TestInfo, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8): Promise<void> {
  const touch = info.project.use.hasTouch;
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    const pt = (p: { x: number; y: number }) => [{ x: p.x, y: p.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps });
    await page.mouse.up();
  }
}

/** Swipe horizontally across the middle of a rope given in world coordinates. */
export async function cutRope(page: Page, info: TestInfo, ax: number, ay: number, bx: number, by: number): Promise<void> {
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  await swipe(page, info, await worldToPage(page, mx - 40, my), await worldToPage(page, mx + 40, my));
}

export async function freshStart(page: Page, query = ''): Promise<void> {
  await page.goto(`/${query}`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/${query}`);
  await expect(page.getByTestId('home')).toBeVisible();
}

/** No horizontal/vertical scrolling of the document, and no clipped text in buttons/HUD. */
export async function assertLayout(page: Page): Promise<void> {
  // measure the settled layout: let entrance animations (dialog pop-in, etc.) finish first
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
  const r = await page.evaluate(() => {
    const de = document.documentElement;
    const clipped: string[] = [];
    document.querySelectorAll<HTMLElement>('button, .hud .title b, .hud .title span, .howto, .dialog p, .dialog h2').forEach((el) => {
      if (el.offsetParent === null || el.closest('.sr-actions')) return; // screen-reader-only buttons are visually hidden on purpose
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) clipped.push(`${el.dataset.testid ?? el.className}: "${el.textContent?.trim()}"`);
    });
    const small: string[] = [];
    document.querySelectorAll<HTMLElement>('button').forEach((el) => {
      if (el.offsetParent === null || el.closest('.sr-actions')) return;
      const b = el.getBoundingClientRect();
      if (b.width < 44 || b.height < 44) small.push(`${el.dataset.testid}: ${b.width}x${b.height}`);
    });
    const unlabeled: string[] = [];
    document.querySelectorAll<HTMLElement>('button').forEach((el) => {
      const by = el.getAttribute('aria-labelledby');
      const named = by && by.split(/\s+/).some((id) => document.getElementById(id)?.textContent?.trim());
      if (!(el.getAttribute('aria-label') || el.textContent?.trim() || named)) unlabeled.push(el.outerHTML.slice(0, 60));
    });
    return { sw: de.scrollWidth, cw: de.clientWidth, sh: de.scrollHeight, ch: de.clientHeight, clipped, small, unlabeled };
  });
  expect(r.sw, 'no horizontal scroll').toBeLessThanOrEqual(r.cw);
  expect(r.sh, 'no vertical scroll').toBeLessThanOrEqual(r.ch);
  expect(r.clipped, 'clipped text').toEqual([]);
  expect(r.small, 'touch targets >= 44px').toEqual([]);
  expect(r.unlabeled, 'every button has a label').toEqual([]);
}

/** Close the one-time mechanic tip if it is open. */
export async function dismissTip(page: Page): Promise<void> {
  const tip = page.getByTestId('tip');
  if (await tip.isVisible().catch(() => false)) await page.getByTestId('tip-ok').click();
  await expect(tip).toHaveCount(0);
}
