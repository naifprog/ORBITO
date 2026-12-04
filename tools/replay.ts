/**
 * QA replay harness: `npm run replay` — runs every campaign level's reference solution
 * (100 levels) and a ±2 tick sensitivity sweep on its timed actions; exit code 1 on any mismatch.
 */
import { replay } from '../src/core/sim.ts';
import { LEVELS } from '../src/levels/campaign.ts';
import type { TimedAction } from '../src/core/types.ts';

const shifts = [-2, 0, 2];
let ok = true;
for (const lvl of LEVELS) {
  const r = replay(lvl.data, lvl.solution);
  const match = r.outcome === 'win' && r.endTick === lvl.expect.winTick && r.stars === 3 && replay(lvl.data, []).outcome === 'fail';
  const sens = shifts.map((d) => {
    const ev: TimedAction[] = lvl.solution.map(([t, a], i) => [i === 0 && t === 0 ? 0 : Math.max(0, t + d), a]);
    const s = replay(lvl.data, ev);
    return `${d >= 0 ? '+' : ''}${d}:${s.outcome}${s.outcome === 'win' ? '/' + s.stars : '(' + s.failReason + ')'}`;
  });
  const sensOk = sens.every((x) => x.includes('win'));
  ok &&= match && sensOk;
  console.log(`${String(lvl.n).padStart(3)} ${lvl.id.padEnd(4)} ${match && sensOk ? 'OK  ' : 'FAIL'} ${lvl.boss ? 'BOSS' : '    '} d=${lvl.difficulty.score.toFixed(2).padStart(5)} win@${r.endTick} ${r.stars}★ | ${sens.join(' ')}`);
}
console.log(ok ? '\nall 100 levels OK' : '\nFAILURES');
process.exitCode = ok ? 0 : 1;
