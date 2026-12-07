import { describe, expect, it } from 'vitest';
import { Simulation, replay } from '../../src/core/sim.ts';
import type { TimedAction } from '../../src/core/types.ts';
import { LEVELS } from '../../src/levels/campaign.ts';
import { planNow, remainingActions } from '../../src/game/planner.ts';

/** simulate the player's actions up to tick `until`, returning the live simulation */
function playTo(l: (typeof LEVELS)[number], done: TimedAction[], until: number): Simulation {
  const sim = new Simulation(l.data);
  let i = 0;
  while (sim.state.tick < until && sim.state.outcome === 'running') {
    while (i < done.length && done[i][0] <= sim.state.tick) { sim.queue(done[i][1]); i++; }
    sim.step();
  }
  return sim;
}
function check(sim: Simulation, plan: TimedAction[]) {
  const c = sim.clone();
  let i = 0;
  while (c.state.outcome === 'running') {
    while (i < plan.length && plan[i][0] <= c.state.tick) { c.queue(plan[i][1]); i++; }
    c.step();
  }
  return { outcome: c.state.outcome, stars: c.starCount };
}

describe('hint planner (from the current state)', () => {
  it('remainingActions is a multiset difference that keeps the reference order', () => {
    expect(remainingActions([[0, 'cut:A'], [10, 'cut:B'], [20, 'pop']], [[3, 'cut:B']])).toEqual(['cut:A', 'pop']);
  });

  for (const l of LEVELS) {
    it(`${l.id} (#${l.n}): from the start it finds a 3★ plan, and every plan it returns really works`, () => {
      const sim = new Simulation(l.data);
      const r = planNow(sim, l.solution, [], 0);
      expect(r.kind).toBe('plan');
      expect(r.stars).toBe(3);
      expect(check(sim, r.plan)).toEqual({ outcome: 'win', stars: 3 });
      // a player who performed the first action 6 ticks late (if the level allows it) still gets a working plan or an honest "none"
      if (l.solution.length >= 2) {
        const late: TimedAction[] = [[l.solution[0][0] + 6, l.solution[0][1]]];
        const s2 = playTo(l, late, late[0][0] + 2);
        if (s2.state.outcome === 'running') {
          const r2 = planNow(s2, l.solution, late);
          if (r2.kind === 'plan') expect(check(s2, r2.plan)).toMatchObject({ outcome: 'win', stars: r2.stars });
          else expect(r2.kind).not.toBe('lost'); // controls remain, so loss can't be claimed as certain
        }
      }
    });
  }

  it('reports a certain loss only when no control is left', () => {
    const l = LEVELS.find((x) => x.data.ropes.length === 1 && !x.data.bubbles.length && !x.data.fans.some((f) => (f[6] ?? 0) > 0) && replay(x.data, [[0, x.solution[0][1]]]).outcome === 'fail')!;
    const sim = playTo(l, [[0, l.solution[0][1]]], 2);
    expect(planNow(sim, l.solution, [[0, l.solution[0][1]]]).kind).toBe('lost');
  });

  it('wrong order: a player who cut the ropes in another order gets a real plan or none, never a fake one', () => {
    let tested = 0;
    for (const l of LEVELS.filter((x) => x.difficulty.orderTrap)) {
      const cuts = l.solution.filter((e) => e[1].startsWith('cut:'));
      const wrong: TimedAction[] = [[cuts[0][0], cuts[1][1]]];
      const s = playTo(l, wrong, wrong[0][0] + 2);
      if (s.state.outcome !== 'running') continue;
      const r = planNow(s, l.solution, wrong);
      if (r.kind === 'plan') expect(check(s, r.plan)).toMatchObject({ outcome: 'win', stars: r.stars });
      tested++;
    }
    expect(tested).toBeGreaterThan(10);
  });
});
