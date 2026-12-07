/**
 * Timestamped input: a player who acts at the right real moment gets the same result at any
 * frame rate. Inputs arrive between frames (as on a device) and carry event.timeStamp.
 */
import { describe, expect, it } from 'vitest';
import { Driver } from '../../src/game/driver.ts';
import { replay, DT } from '../../src/core/sim.ts';
import { LEVELS } from '../../src/levels/campaign.ts';
import type { TimedAction } from '../../src/core/types.ts';

/** Real time (ms) at which a player performs each action: mid-way through the tick before it applies. */
const humanTimes = (sol: TimedAction[]) => sol.map(([k, a]) => ({ a, t: (k - 0.5) * DT * 1000 }));

function play(sol: TimedAction[], data: (typeof LEVELS)[number]['data'], fps: number, stamped: boolean, jitterMs = 0) {
  const d = new Driver(data);
  d.start(0);
  const acts = humanTimes(sol);
  let i = 0, prev = 0, seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // inputs that happened before the first frame
  while (i < acts.length && acts[i].t <= 0) { d.input(acts[i].a, stamped ? acts[i].t : undefined); i++; }
  for (let f = 1; f < fps * 30 && d.phase === 'running'; f++) {
    const now = Math.max(prev + 1, f * (1000 / fps) + (jitterMs ? (rnd() - 0.5) * jitterMs : 0));
    // inputs that happened since the last frame reach the event loop before this frame runs
    while (i < acts.length && acts[i].t <= now) { d.input(acts[i].a, stamped ? acts[i].t : undefined); i++; }
    d.advance((now - prev) / 1000, now);
    prev = now;
  }
  return { outcome: d.sim.state.outcome, end: d.sim.state.endTick, stars: d.sim.starCount, log: d.log.map((x) => x[0]) };
}

describe('timestamped input (frame-rate independent timing)', () => {
  for (const lvl of LEVELS) {
    it(`${lvl.id} (#${lvl.n}): exact reference result at 20, 30, 60, 90, 144 fps and with jitter`, () => {
      const ref = replay(lvl.data, lvl.solution);
      for (const [fps, jit] of [[20, 0], [30, 0], [60, 0], [90, 0], [144, 0], [45, 12]] as const) {
        const r = play(lvl.solution, lvl.data, fps, true, jit);
        expect([fps, r.outcome, r.end, r.stars], `${fps} fps`).toEqual([fps, ref.outcome, ref.endTick, ref.stars]);
        expect(r.log).toEqual(lvl.solution.map((e) => Math.max(0, e[0])));
      }
    });
  }

  it('without timestamps, a 30 fps device applies actions late (the bug this fixes)', () => {
    const late = LEVELS.filter((l) => {
      const r = play(l.solution, l.data, 30, false);
      return r.log.some((t, k) => t !== Math.max(0, l.solution[k][0]));
    });
    expect(late.length).toBeGreaterThan(50);
  });

  it('an input timestamp far from the clock (bad clock) falls back to the next step', () => {
    const l = LEVELS[0];
    const d = new Driver(l.data);
    d.start();
    d.advance(0.1, 100);
    expect(d.input('cut:A', 100_000)).toBe(true);
    d.advance(1 / 60, 116);
    expect(d.log[0][0]).toBe(12);
  });

  it('two cuts stamped inside the same tick are both applied, on consecutive steps', () => {
    const l = LEVELS.find((x) => x.data.ropes.length >= 2)!;
    const d = new Driver(l.data);
    d.start();
    d.advance(0.05, 50);
    const [a, b] = l.data.ropes;
    expect(d.input(`cut:${a[0]}`, 55)).toBe(true);
    expect(d.input(`cut:${b[0]}`, 55.5)).toBe(true);
    d.advance(1 / 30, 50 + 1000 / 30);
    expect(d.log.map((x) => x[1])).toEqual([`cut:${a[0]}`, `cut:${b[0]}`]);
    expect(d.log[1][0]).toBe(d.log[0][0] + 1);
  });
});
