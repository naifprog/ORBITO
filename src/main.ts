import './ui/fonts.css';
import './ui/styles.css';
import { App } from './ui/app';
import { SaveStore, SAVE_KEY, QA_SAVE_KEY } from './storage/save';
import { replay } from './core/sim';
import { LEVELS } from './levels/levels';
import type { TimedAction } from './core/types';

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

const qa = new URLSearchParams(location.search).has('qa');
const store = new SaveStore(storage(), qa ? QA_SAVE_KEY : SAVE_KEY);
const app = new App({ root: document.getElementById('app')!, store, qa });
app.showHome();

if (qa) {
  // QA hooks (only with ?qa): separate save key; never exposed in normal play.
  Object.assign(window, {
    __orbito: {
      app,
      levels: LEVELS.map((l) => ({ id: l.id, solution: l.solution, expect: l.expect })),
      open: (i: number) => app.qaOpenLevel(i),
      schedule: (events: TimedAction[]) => app.game?.schedule(events),
      start: () => app.game?.start(),
      state: () => app.game ? { ...app.game.driver.sim.state, mechanicsUsed: [...app.game.driver.sim.state.mechanicsUsed], phase: app.game.driver.phase, stars: app.game.driver.sim.starCount } : null,
      replay: (i: number, events: TimedAction[]) => replay(LEVELS[i].data, events),
    },
  });
}
