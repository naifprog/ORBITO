import { describe, expect, it } from 'vitest';
import { replay } from '../../src/core/sim.ts';
import { LEVELS } from '../../src/levels/levels.ts';
import type { TimedAction } from '../../src/core/types.ts';

describe('GDD reference solutions (fresh simulation per level)', () => {
  it('has exactly ten levels O01..O10', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(['O01', 'O02', 'O03', 'O04', 'O05', 'O06', 'O07', 'O08', 'O09', 'O10']);
  });

  for (const lvl of LEVELS) {
    describe(lvl.id, () => {
      it(`wins at tick ${lvl.expect.winTick} with ${lvl.expect.stars}/3 stars`, () => {
        const r = replay(lvl.data, lvl.solution);
        expect(r.outcome).toBe('win');
        expect(r.endTick).toBe(lvl.expect.winTick);
        expect(r.stars).toBe(lvl.expect.stars);
        expect(r.rejected).toEqual([]);
      });

      it('uses the mechanics listed in the GDD', () => {
        const r = replay(lvl.data, lvl.solution);
        for (const m of lvl.expect.mechanics) expect(r.mechanics).toContain(m);
      });

      // GDD sensitivity table: shift every non-zero action by d ticks -> still win with 3 stars.
      for (const d of [-4, -2, 0, 2, 4]) {
        it(`sensitivity ${d >= 0 ? '+' : ''}${d} ticks -> win 3★`, () => {
          const ev: TimedAction[] = lvl.solution.map(([t, a]) => [t === 0 ? 0 : t + d, a]);
          const r = replay(lvl.data, ev);
          expect([r.outcome, r.stars]).toEqual(['win', 3]);
        });
      }

      it('doing nothing never wins', () => {
        const r = replay(lvl.data, []);
        expect(r.outcome).toBe('fail');
      });
    });
  }
});
