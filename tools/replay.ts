/** QA replay harness: `node tools/replay.ts` — runs each reference solution and the ±2/±4 tick sensitivity sweep. */
import { replay } from '../src/core/sim.ts';
import { LEVELS } from '../src/levels/levels.ts';
import type { TimedAction } from '../src/core/types.ts';

const shifts = [-4, -2, 0, 2, 4];
let ok = true;
for (const lvl of LEVELS) {
  const r = replay(lvl.data, lvl.solution);
  const match = r.outcome === 'win' && r.endTick === lvl.expect.winTick && r.stars === lvl.expect.stars;
  ok &&= match;
  const sens = shifts.map((d) => {
    const ev: TimedAction[] = lvl.solution.map(([t, a]) => [t === 0 ? 0 : t + d, a]);
    const s = replay(lvl.data, ev);
    return `${d >= 0 ? '+' : ''}${d}:${s.outcome}${s.outcome === 'win' ? '/' + s.stars : '(' + s.failReason + ')'}`;
  });
  console.log(`${lvl.id} ${match ? 'OK  ' : 'DIFF'} got ${r.outcome}@${r.endTick} ${r.stars}★ [${r.mechanics.join(',')}] expected win@${lvl.expect.winTick} ${lvl.expect.stars}★ | ${sens.join(' ')}`);
}
process.exitCode = ok ? 0 : 1;
