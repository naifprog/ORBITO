/**
 * v0.3 level-quality rules (docs/LEVEL_AUDIT.md), on the whole campaign:
 *  - no shortcut: fewer actions than the reference never earn 3★;
 *  - fairness floors on the narrowest timing windows;
 *  - #100 is the hardest level and uses every mechanic family it is meant to finale.
 */
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/levels/campaign.ts';
import { analyze, findShortcut } from '../../src/levels/analysis.ts';

const FLOOR = { regular: [16, 12], boss: [13, 10] } as const;

describe('campaign quality (v0.3)', () => {
  it.each(LEVELS.map((l) => [l.n, l] as const))('#%i has no shortcut to 3★', (_, l) => {
    expect(findShortcut(l.data, l.solution)).toBeNull();
  }, 30_000);

  it('every level meets the timing-window floors (win / 3★)', () => {
    const low: string[] = [];
    for (const l of LEVELS) {
      const a = analyze(l.data, l.solution);
      const [w, t] = l.boss ? FLOOR.boss : FLOOR.regular;
      if (Number.isFinite(a.tightestWin) && a.tightestWin < w) low.push(`#${l.n} win ${a.tightestWin}`);
      if (Number.isFinite(a.tightest3) && a.tightest3 < t) low.push(`#${l.n} 3★ ${a.tightest3}`);
    }
    expect(low).toEqual([]);
  }, 120_000);

  it('#100 is the hardest level and combines switch, bubble, crystal and mine', () => {
    const last = LEVELS[99];
    const top = Math.max(...LEVELS.slice(0, 99).map((l) => l.difficulty.score));
    expect(last.difficulty.score).toBeGreaterThan(top);
    const d = last.data;
    expect(d.fans.some((f) => (f[6] ?? 0) > 0)).toBe(true);
    expect(d.bubbles.length).toBeGreaterThan(0);
    expect(d.platforms.some((p) => (p[4] ?? 0) === 1)).toBe(true); // crystal
    expect(d.hazards.some((h) => (h[5] ?? 0) > 0)).toBe(true);
  });
});
