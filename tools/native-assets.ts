/**
 * Native app icons and splash screens from the brand mark (assets/brand/orbito-mark.svg),
 * rendered with the bundled Chromium at the exact size of every file the Capacitor templates
 * created (android/app/src/main/res, ios/App/App/Assets.xcassets). Offline and deterministic.
 *   node tools/native-assets.ts
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const mark = readFileSync('assets/brand/orbito-mark.svg', 'utf8');
const square = mark.replace('<rect width="512" height="512" rx="112"', '<rect width="512" height="512" rx="0"');
const BG = '#1D1557';

function pngSize(file: string): [number, number] {
  const b = readFileSync(file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}
function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, out); else if (p.endsWith('.png')) out.push(p); }
  return out;
}
const inner = (svg: string, size: number) => svg.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`);
const sky = `radial-gradient(circle at 50% 42%, #3B2C93 0%, #1D1557 45%, #0B0828 100%)`;

function html(file: string, w: number, h: number): { body: string; alpha: boolean } {
  const base = file.split('/').pop()!;
  if (base.startsWith('splash')) {
    const s = Math.round(Math.min(w, h) * 0.26);
    return { alpha: false, body: `<div style="width:${w}px;height:${h}px;background:${sky};display:flex;align-items:center;justify-content:center">${inner(mark, s)}</div>` };
  }
  if (base === 'ic_launcher_foreground.png') { // adaptive icon: 108dp canvas, 66dp safe zone
    const s = Math.round(w * 0.6);
    return { alpha: true, body: `<div style="width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center">${inner(mark, s)}</div>` };
  }
  if (base === 'ic_launcher_round.png') return { alpha: true, body: `<div style="width:${w}px;height:${h}px;border-radius:50%;overflow:hidden">${inner(square, w)}</div>` };
  if (base === 'ic_launcher.png') return { alpha: true, body: inner(mark, w) };
  // iOS app icon: full-bleed, no transparency (App Store requirement)
  return { alpha: false, body: inner(square, w) };
}

const files = [...walk('android/app/src/main/res'), ...walk('ios/App/App/Assets.xcassets')];
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const f of files) {
  const [w, h] = pngSize(f);
  const { body, alpha } = html(f, w, h);
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<html><body style="margin:0;background:${alpha ? 'transparent' : BG}">${body}</body></html>`);
  await page.screenshot({ path: f, omitBackground: alpha, clip: { x: 0, y: 0, width: w, height: h } });
  console.log(`${f}  ${w}×${h}`);
}
await browser.close();
