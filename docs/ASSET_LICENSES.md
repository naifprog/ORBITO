# Asset sources and licences — Orbito v0.2

Nothing in this project was copied or extracted from the reference game (Cut the Rope Remastered)
or any other game: no characters, levels, logos, sounds, code or images.

| Asset | Where | Source | Licence |
|---|---|---|---|
| Font: Noto Sans Arabic (Arabic + Latin subsets, 400/700, woff2) | inlined into `dist/index.html` from `node_modules/@fontsource/noto-sans-arabic/files/` via `src/ui/fonts.css` | The Noto Project Authors, packaged by Fontsource (`@fontsource/noto-sans-arabic@5.3.0`) | SIL Open Font License 1.1 (full text: `node_modules/@fontsource/noto-sans-arabic/LICENSE`) |
| All in-game art (orb, reactor, stars, ropes, anchors, fans, platforms, bubbles, portals, hazards, backdrop) | `src/game/renderer.ts` | Original, drawn procedurally with Canvas 2D for this project | Project-owned |
| UI icons (inline SVG) | `src/ui/dom.ts` | Original, written for this project | Project-owned |
| Logo mark, wordmark, app icons, banner, favicon | `assets/brand/*.svg` (hand-written SVG) and the PNG exports rendered from them by `tools/brand-export.ts`; favicon data URI in `src/ui/favicon.ts` | Original, designed for this project (geometric shapes and monoline letters drawn as paths — no font, no stock art) | Project-owned |
| Sound effects (cut, star, bounce, bubble, pop, portal, win, fail, tap) | `src/game/audio.ts` | Original, synthesised at runtime with the Web Audio API (no audio files) | Project-owned |
| Level layouts O01–O10 | `src/levels/levels.ts` | Copied verbatim from the project's own GDD (section 3) | Project-owned |
| Levels L008–L100 | `src/levels/catalog.ts` | Authored specs and seeded procedural designs from `tools/levelgen/` | Project-owned |

No background music. No third-party images or audio files.

**Name:** "Orbito / أوربيتو" is a temporary working name. A trademark search is required before any marketing.
