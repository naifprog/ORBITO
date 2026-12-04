# Orbito — أوربيتو (v0.2)

لعبة ألغاز: وجّه كرة الطاقة إلى المفاعل بقطع الحبال، مستعينًا بالمراوح والمنصات والفقاعات والبوابات.
A puzzle prototype: guide the energy orb into the reactor by cutting ropes, helped by fans, platforms, bubbles and portals.

Status: **playable web game, 100-level campaign, not released**. Source of truth: the GDD (Orbito GDD v1.0, 1 Dec 2026). Handover: [`docs/HANDOVER.md`](docs/HANDOVER.md).

## Quick start

Requires Node.js ≥ 22.18 (tools run TypeScript directly with Node's type stripping).

```bash
npm ci
```

```bash
npm run dev
```

Open the printed URL (use your phone on the same network with `npm run dev -- --host`).

## Commands

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm test` | Vitest unit tests: engine rules, all 100 campaign levels (3★ reference solution, ±2-tick slack, idle fails, difficulty curve, challenge level per group), save v2 + v1 migration, i18n, hint, swipe geometry |
| `npm run build` | Single self-contained `dist/index.html` (JS, CSS, fonts inlined) + standalone/offline check |
| `npm run test:e2e` | Playwright against the production build (serves `dist/` locally) on 320×568, 390×844, 430×932, 768×1024 (touch) and desktop (mouse). Run `npm run build` first. |
| `npm run replay` | QA replay harness: each of the 100 reference solutions and the ±2/±4 tick sweep |
| `npm run levels:build` | Regenerate `src/levels/catalog.ts` (authored + seeded designs, verified solvable, difficulty-measured; deterministic, ~30–60 min on 4 cores) |
| `npm run levels:report` | Write `docs/LEVELS.md`: every level, mechanics, difficulty score, challenge levels |
| `npm run brand:export` | Render the logo/icon SVGs in `assets/brand/` to PNG sizes and the in-game favicon |
| `node tools/screenshots.ts` | Documentation screenshots of the production build (`docs/screenshots/v0.2-*`) |
| `npm run windows` | Timing-window report: how many ticks/ms of slack each timed action has |

All tests run offline once dependencies are installed. e2e uses the system Playwright Chromium (`@playwright/test` is pinned to 1.63.0); elsewhere run `npx playwright install chromium` once.

The built `dist/index.html` runs from any static host and makes no network requests (a production CSP blocks them).

## Playing
- A level starts as soon as you open it (after its one-time tip, if any): **swipe across a rope** to cut it. Tap the orb while it is in a **bubble** to pop it.
- 💡 hint highlights the next rope/bubble and flashes when the timing is right. Free, does not change the result.
- Pause (II) → continue / restart / exit. The game pauses itself when the app goes to the background.
- Keyboard / screen reader: Tab reaches hidden "Cut rope A" / "Pop" buttons during play.
- Switch fans have a power button: tap it to turn the fan on/off. Crystal platforms shatter after one bounce; drifting mines sweep on a fixed, readable path.
- 100 levels in 10 sectors; every 5th level is a **challenge level** (marked with a flare). Levels unlock in order; progress is saved locally.
- `?qa` in the URL: QA mode with a **separate save** and a `window.__orbito` hook to schedule actions at exact ticks (`&speed=N` runs faster, `&notips` skips mechanic tips).

## Layout

```
src/core/      pure deterministic engine (sim.ts, types.ts, geometry.ts) — no DOM
src/levels/    campaign (catalog.ts — 100 levels, generated), GDD originals, difficulty analysis
src/game/      fixed-step driver, hint logic, Canvas renderer, audio/haptics
src/ui/        screens, dialogs, styles, fonts, inline SVG icons
src/i18n/      Arabic/English strings
src/storage/   versioned save with validation/repair
tests/unit     Vitest     tests/e2e  Playwright
tools/         replay harness, level builder (levelgen/), reports, brand export, screenshots
assets/brand/  logo, app icon, wordmark (SVG sources + PNG exports)
docs/          HANDOVER.md, ASSET_LICENSES.md, screenshots/
```

Rendering uses plain Canvas 2D instead of Phaser (the GDD allows "Canvas when needed"): the engine owns all rules, so a renderer only needs to draw; this keeps the single-file offline build small (~215 KiB including the Arabic font).
