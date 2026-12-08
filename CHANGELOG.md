# Changelog

## 0.3.0 — 2026-12-08 (not released)
Full report: `docs/FINAL_QUALITY_REPORT.md`. Level audit: `docs/LEVEL_AUDIT.md`.
- **Input timing on the real tick**: taps are stamped with `event.timeStamp` and applied on the tick they happened, not on the next frame, so 3★ windows are the same at 20–144 fps (`npm run latency`). Cuts pick the rope nearest the swipe.
- **Save hardening**: a backup copy is restored if the main save is corrupt (the corrupt text is kept aside); records carry the level revision, so redesigned levels keep your stars.
- **24 levels redesigned** (#22, 24, 25, 28, 35, 42, 61–64, 66, 70, 71, 79, 82, 85, 87, 91–93, 95, 97, 99, 100): 22 had a shortcut giving 3★ with fewer actions, 2 were under the timing fairness floor. Level 100 is now the hardest level and a finale combining every mechanic. Guarded by `tests/unit/campaign-quality.test.ts`.
- **Progressive free hint** in 4 steps (what, how with path preview, move, timing), planned from the current state by a live planner (`src/game/planner.ts`); it says when the attempt is lost or 3★ is no longer reachable.
- **Reading pause** of 1.2 s before moving levels start (a tap skips it).
- **Sector identities** (ten background motifs) and **celebrations** for challenge levels, sector completion and the level-100 finale; all honour reduced motion.
- **Collection**: 11 achievements, 6 orb skins and 4 trails unlocked by play — purely cosmetic (no effect on physics, timing or stars), no currency or shop.
- **Fixed**: "Next" left the previous level's loop running (stale dialogs, battery drain); the celebration canvas dimmed the win dialog; small UI on tablets (zoom 1.25×/1.5×); the third home button wrapped at 320 px.
- **Android/iOS shells** (Capacitor 9): hardware back, pause on background, native haptics, status bar, icons and splash screens; no INTERNET permission; iOS privacy manifest. Not built here (Android SDK licence not accepted; iOS needs macOS).
- **Store pack** (`docs/store/`): AR/EN listing, privacy policy draft, 36 screenshots (Play, iPhone 6.9", iPad 13"), checklist, trademark check. Build guide: `docs/BUILD_AND_RELEASE.md`.
- Tests: 571 unit (was 250), 240 e2e (was 195). `npm audit`: 0 vulnerabilities.

## 0.2.0 — 2026-12-04 (not released)
- **100 levels** in 10 sectors of 10 (First Orbit, Wind Gardens, Switch Station, Crystal Caverns, Drift Mines, Twin Observatory, Storm Belt, Nebula Core, Elite Halo, Grand Reactor). The ten GDD levels O01–O10 are kept verbatim with stable ids (reordered by measured difficulty). Every level is verified: the reference solution wins with 3★ (unit tests and the real browser loop), waiting never wins, ±2 ticks of slack on every timed action, no duplicate layouts.
- **Difficulty that rises every 5 levels**, measured objectively (`src/levels/analysis.ts`: timing precision, actions, mechanics, order traps, failing obvious move, decoys). Each group of five ends with a **challenge level** at least 25 % (and ≥ 1.0) harder than its siblings; group averages strictly increase. Fairness floors on timing windows per tier (never luck).
- **New mechanics** introduced progressively, each with a one-time tip: switch fans (tap the power button; on/off state), crystal platforms (bounce once, then shatter), drifting mines (slow, readable sweeps with a visible track), up to three ropes. Engine extensions are optional fields: v0.1 data behaves identically.
- **Level builder** (`npm run levels:build`): authored and seeded procedural designs, resolved on the simulated trajectory, verified and placed on the curve; deterministic, parallel; writes `src/levels/catalog.ts`. `npm run levels:report` writes `docs/LEVELS.md`.
- **New visual identity**: original logo mark (orb on its orbit with a cut rope) and wordmark, app icons (1024/512/192/180/32), store banner (`assets/brand/`, `npm run brand:export`), favicon. Night-sky theme with a palette per sector; redesigned home (animated orbits), sector-based level select with progress bars, stars and challenge badges, glass buttons and switches, animated dialogs and screen transitions, win charge-up, fail shake, particles, motion streak and orbit ring on the orb.
- Save **v2** (100 levels, tips, motion setting) with a one-time migration from v1 that keeps records, settings and every reachable level; v1 key left untouched.
- Settings: motion & effects switch (in addition to the OS reduced-motion preference). New sounds: shatter, switch on/off, unlock.
- QA: `?qa&speed=N&notips` (same fixed steps, more per frame) to replay all 100 levels in the browser; replay harness covers the campaign.
- Reference solutions are re-centred in their 3★ timing windows (`tools/levelgen/center.ts`), so the free hint points at the fairest moment, not the edge of a window.
- Performance: the static backdrop is pre-rendered once per sector/size; canvas resolution capped at 2× (≈3× faster frames under 4× CPU throttling). `npm run perf` measures it.
- Tips: only new gestures (cut, pop, fan button) get a dialog; other new elements and challenge levels are explained in a 5-second banner while the level runs, each once.
- Levels start as soon as they open (and right after a tip or Retry) — no Start button for players; leaving asks for confirmation only once you have acted. QA mode keeps the Start button to schedule exact ticks.
- Layout: HUD title shows the level name with the number and sector underneath (wraps, never truncates); every switch and language button is ≥ 44 px; challenge flares stay inside their tiles.

## 0.1.0 — 2026-12-03 (prototype, not released)
- Deterministic 2D physics model v0.1 (fixed step 1/120 s, g = 600, ropes/pendulum, fans, one-sided platforms, bubbles, portals, hazards, stars, goal, bounds, 600-step timeout) in `src/core/`, independent of rendering.
- Ten levels O01–O10 with the GDD data verbatim; every reference solution reproduces the GDD win tick and 3/3 stars.
- Fixed-step driver (frame-rate independent, bounded catch-up), QA tick scheduler, replay harness (`npm run replay`) and timing-window report (`npm run windows`).
- Canvas 2D renderer with original procedural art; shapes/symbols in addition to colour for every element.
- Screens: home, levels (1 unlocked, clearing unlocks the next), game (back, level, goal, stars, hint, pause), pause/win/fail/confirm dialogs, prototype-complete after level 10, settings (language, sound, vibration, reset with double confirmation).
- Arabic (RTL, default) and English (LTR) via translation keys; game world is never mirrored.
- Versioned local save with validation/repair; separate QA save (`?qa`).
- Synthesised sound effects with mute; vibration toggle; pause on background; reduced-motion support.
- Single-file offline build (`dist/index.html`) with a post-build standalone check and production CSP that blocks all network access.
- Vitest unit tests and Playwright e2e tests on 320×568, 390×844, 430×932, 768×1024 and desktop/mouse.
