# Changelog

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
