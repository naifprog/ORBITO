import { describe, expect, it } from 'vitest';
import { Driver, MAX_STEPS_PER_ADVANCE } from '../../src/game/driver.ts';
import { replay } from '../../src/core/sim.ts';
import { LEVELS } from '../../src/levels/levels.ts';

function playAt(levelIdx: number, fps: number, jitter = 0) {
  const lvl = LEVELS[levelIdx];
  const d = new Driver(lvl.data);
  d.setSchedule(lvl.solution);
  d.start();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let f = 0; f < fps * 20 && d.phase !== 'ended'; f++) d.advance(1 / fps + (jitter ? (rnd() - 0.5) * jitter : 0));
  return { tick: d.sim.state.endTick, outcome: d.sim.state.outcome, stars: d.sim.starCount, px: d.sim.state.px, py: d.sim.state.py };
}

describe('fixed-step driver', () => {
  for (const [i, lvl] of LEVELS.entries()) {
    it(`${lvl.id}: identical result at 30, 60, 120 fps and with frame jitter`, () => {
      const ref = replay(lvl.data, lvl.solution);
      const results = [playAt(i, 30), playAt(i, 60), playAt(i, 120), playAt(i, 60, 0.012), playAt(i, 144)];
      for (const r of results) {
        expect(r).toEqual(results[0]);
        expect([r.outcome, r.tick, r.stars]).toEqual([ref.outcome, ref.endTick, ref.stars]);
      }
    });
  }

  it('does not advance before start or while paused, and resumes on the same tick', () => {
    const d = new Driver(LEVELS[3].data);
    d.advance(1);
    expect(d.sim.state.tick).toBe(0);
    d.start();
    d.advance(0.1);
    const t = d.sim.state.tick;
    expect(t).toBe(12);
    d.pause();
    d.advance(5);
    expect(d.sim.state.tick).toBe(t);
    d.resume();
    d.advance(1 / 120);
    expect(d.sim.state.tick).toBe(t + 1);
  });

  it('a long stall only advances a bounded number of steps (slow-motion, not rule changes)', () => {
    const d = new Driver(LEVELS[3].data);
    d.start();
    d.advance(10);
    expect(d.sim.state.tick).toBe(MAX_STEPS_PER_ADVANCE);
  });

  it('player input is rejected before start and logged with its tick after', () => {
    const d = new Driver(LEVELS[0].data);
    expect(d.input('cut:A')).toBe(false);
    d.start();
    d.advance(0.05);
    expect(d.input('cut:A')).toBe(true);
    expect(d.input('cut:A')).toBe(false); // double tap / double swipe does not double the action
    expect(d.log).toEqual([[6, 'cut:A']]);
  });

  it('restart resets the round', () => {
    const d = new Driver(LEVELS[0].data);
    d.start();
    d.input('cut:A');
    d.advance(0.5);
    d.restart();
    expect(d.phase).toBe('ready');
    expect(d.sim.state.tick).toBe(0);
    expect(d.log).toEqual([]);
    expect(d.sim.state.ropes).toEqual(['A']);
  });
});
