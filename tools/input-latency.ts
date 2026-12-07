/**
 * Input timing at low frame rates, before and after timestamped input.
 * A "perfect player" acts exactly at the reference moment; inputs reach the game between frames.
 *   node tools/input-latency.ts
 * Before: actions applied at the next frame boundary (Driver.input without a timestamp).
 * After:  actions carry event.timeStamp and land on their exact tick.
 */
import { Driver } from '../src/game/driver.ts';
import { DT } from '../src/core/sim.ts';
import { LEVELS } from '../src/levels/campaign.ts';

function play(l: (typeof LEVELS)[number], fps: number, stamped: boolean, offsetTicks = 0) {
  const d = new Driver(l.data);
  d.start(0);
  const acts = l.solution.map(([k, a]) => ({ a, t: (k + offsetTicks - 0.5) * DT * 1000 }));
  let i = 0, prev = 0;
  for (let f = 1; f < fps * 30 && d.phase === 'running'; f++) {
    const now = f * (1000 / fps);
    while (i < acts.length && acts[i].t <= now) { d.input(acts[i].a, stamped ? acts[i].t : undefined); i++; }
    d.advance((now - prev) / 1000, now);
    prev = now;
  }
  return { win: d.sim.state.outcome === 'win', three: d.sim.state.outcome === 'win' && d.sim.starCount === 3 };
}

// Effective 3★ window: how many whole-tick offsets (applied to every action) still earn 3★.
// Fewer = less room for human error. Reported as the narrowest and the mean over the 100 levels.
const OFF = Array.from({ length: 41 }, (_, k) => k - 20);
const rows: string[] = [];
for (const fps of [120, 60, 30, 20]) {
  for (const stamped of [false, true]) {
    const w = LEVELS.map((l) => OFF.filter((o) => play(l, fps, stamped, o).three).length);
    const worst = Math.min(...w), mean = w.reduce((x, y) => x + y, 0) / w.length;
    const lostWin = LEVELS.filter((l) => !play(l, fps, stamped, 0).win).length;
    rows.push(`| ${fps} | ${stamped ? 'after: timestamped' : 'before: frame boundary'} | ${worst} ticks (${(worst * DT * 1000).toFixed(0)} ms) | ${mean.toFixed(1)} ticks | ${lostWin} |`);
  }
}
console.log('| fps | input | narrowest effective 3★ window | mean | perfect player loses |\n|---|---|---|---|---|\n' + rows.join('\n'));
