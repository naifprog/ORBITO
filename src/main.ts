import './ui/fonts.css';
import './ui/styles.css';
import { App } from './ui/app.ts';
import { SaveStore, SAVE_KEY, QA_SAVE_KEY, LEGACY_SAVE_KEY, LEGACY_QA_SAVE_KEY } from './storage/save.ts';
import { replay } from './core/sim.ts';
import { LEVELS, LEVEL_IDS } from './levels/campaign.ts';
import { FAVICON_PNG } from './ui/favicon.ts';
import type { TimedAction } from './core/types.ts';
import { initNative } from './platform/native.ts';

function storage(): Storage | null {
  try {
    const s = window.localStorage;
    s.setItem('orbito.probe', '1');
    s.removeItem('orbito.probe');
    return s;
  } catch {
    return null; // private mode etc.: play without saving
  }
}

for (const rel of ['icon', 'apple-touch-icon']) {
  const link = document.createElement('link');
  link.rel = rel;
  link.href = FAVICON_PNG;
  document.head.append(link);
}

const params = new URLSearchParams(location.search);
const qa = params.has('qa');
const store = new SaveStore(storage(), LEVEL_IDS, qa ? QA_SAVE_KEY : SAVE_KEY, qa ? LEGACY_QA_SAVE_KEY : LEGACY_SAVE_KEY);
const app = new App({ root: document.getElementById('app')!, store, qa, speed: Number(params.get('speed') ?? 1) || 1, noTips: qa && params.has('notips') });
app.showHome();
initNative({ back: () => app.nativeBack(), background: () => app.game?.onBackground() });

if (qa) {
  // QA hooks (only with ?qa): separate save key; never exposed in normal play.
  Object.assign(window, {
    __orbito: {
      app,
      levels: LEVELS.map((l) => ({ id: l.id, n: l.n, boss: l.boss, solution: l.solution, expect: l.expect })),
      open: (i: number) => app.qaOpenLevel(i),
      schedule: (events: TimedAction[]) => app.game?.schedule(events),
      start: () => app.game?.start(),
      back: () => app.nativeBack(),
      state: () => app.game ? { ...app.game.driver.sim.state, mechanicsUsed: [...app.game.driver.sim.state.mechanicsUsed], phase: app.game.driver.phase, stars: app.game.driver.sim.starCount } : null,
      replay: (i: number, events: TimedAction[]) => replay(LEVELS[i].data, events),
    },
  });
}
