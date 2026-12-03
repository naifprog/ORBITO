/**
 * Timing-window report (QA). For each action of each reference solution:
 *  - "abs":  shift only this action, keep the others at their reference tick.
 *  - "rel":  shift this action AND every later action by the same amount
 *            (what a player experiences: later inputs are timed from earlier ones).
 * Prints the contiguous offset range around 0 that still wins, and wins with 3 stars.
 * Usage: node tools/windows.ts
 */
import { replay } from '../src/core/sim.ts';
import { LEVELS } from '../src/levels/levels.ts';
import type { TimedAction } from '../src/core/types.ts';

const RANGE = 90;
function contiguous(ok: (d: number) => boolean): [number, number] | null {
  if (!ok(0)) return null;
  let lo = 0, hi = 0;
  while (lo - 1 >= -RANGE && ok(lo - 1)) lo--;
  while (hi + 1 <= RANGE && ok(hi + 1)) hi++;
  return [lo, hi];
}
const fmt = (w: [number, number] | null) =>
  w ? `${w[0]}..${w[1] === RANGE ? '≥' + RANGE : w[1]} ticks (${(((w[1] - w[0] + 1) / 120) * 1000).toFixed(0)} ms)` : 'none';

for (const lvl of LEVELS) {
  lvl.solution.forEach(([t, a], idx) => {
    for (const mode of ['abs', 'rel'] as const) {
      const run = (d: number) => {
        const ev: TimedAction[] = lvl.solution.map((e, j) =>
          j === idx || (mode === 'rel' && j > idx) ? [e[0] + d, e[1]] : e);
        if (ev.some((e) => e[0] < 0)) return null;
        return replay(lvl.data, ev);
      };
      const win = contiguous((d) => run(d)?.outcome === 'win');
      const three = contiguous((d) => { const r = run(d); return r?.outcome === 'win' && r.stars === 3; });
      console.log(`${lvl.id} ${a}@${t} ${mode}: win ${fmt(win)} | 3★ ${fmt(three)}`);
    }
  });
}
