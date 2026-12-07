import { describe, expect, it } from 'vitest';
import { computeHint, isStaticStart, HINT_NOW_WINDOW } from '../../src/game/hint.ts';
import { swipeCutsRope, segmentsIntersect } from '../../src/core/geometry.ts';
import { LEVELS } from '../../src/levels/levels.ts';

describe('hint', () => {
  const O03 = LEVELS[2], O04 = LEVELS[3], O08 = LEVELS[7];

  it('detects static starts', () => {
    expect(isStaticStart(LEVELS[0].data.start, LEVELS[0].data.ropes)).toBe(true);
    expect(isStaticStart(O03.data.start, O03.data.ropes)).toBe(true);
    expect(isStaticStart(O04.data.start, O04.data.ropes)).toBe(false);
  });

  it('first action on a static start has no timing cue', () => {
    expect(computeHint(O03.solution, [], 0, true)).toEqual({ action: 'cut:A', cue: 'none', intensity: 0 });
  });

  it('timed first action (O04) flashes "now" around the reference tick only', () => {
    expect(computeHint(O04.solution, [], 49, false).cue).toBe('now');
    expect(computeHint(O04.solution, [], 49 - HINT_NOW_WINDOW, false).cue).toBe('now');
    expect(computeHint(O04.solution, [], 30, false).cue).toBe('soon');
    expect(computeHint(O04.solution, [], 0, false).cue).toBe('none');
    expect(computeHint(O04.solution, [], 70, false).cue).toBe('none');
  });

  it('later actions are timed relative to when the player actually did the previous one', () => {
    const h = computeHint(O03.solution, [[10, 'cut:A']], 60, true);
    expect(h).toMatchObject({ action: 'cut:B', cue: 'now' });
    expect(computeHint(O08.solution, [[3, 'cut:A']], 126, true)).toMatchObject({ action: 'pop', cue: 'now' });
  });

  it('gives up once the player diverges or is done', () => {
    expect(computeHint(O03.solution, [[0, 'cut:B']], 10, true).action).toBeNull();
    expect(computeHint(O03.solution, [[0, 'cut:A'], [50, 'cut:B']], 60, true).action).toBeNull();
  });
});

describe('swipe geometry', () => {
  const anchor = { x: 100, y: 0 }, ball = { x: 100, y: 100 };
  it('a swipe across the rope cuts it', () => {
    expect(swipeCutsRope({ x: 80, y: 50 }, { x: 120, y: 50 }, anchor, ball, 0, 10)).toBe(true);
  });
  it('a swipe beside the rope does not cut it unless within tolerance', () => {
    expect(swipeCutsRope({ x: 110, y: 40 }, { x: 110, y: 60 }, anchor, ball, 5, 10)).toBe(false);
    expect(swipeCutsRope({ x: 110, y: 40 }, { x: 110, y: 60 }, anchor, ball, 12, 10)).toBe(true);
  });
  it('touching only the orb is not a cut', () => {
    expect(swipeCutsRope({ x: 95, y: 104 }, { x: 105, y: 104 }, anchor, ball, 0, 10)).toBe(false);
  });
  it('segment intersection basics', () => {
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 })).toBe(true);
    expect(segmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 })).toBe(false);
  });
});

describe('swipe picks the nearest rope', async () => {
  const { swipeRopeDistance } = await import('../../src/core/geometry.ts');
  it('a swipe near rope B but within tolerance of A measures B as nearer', () => {
    const ball = { x: 180, y: 200 };
    const A = { x: 140, y: 60 }, B = { x: 200, y: 60 };
    // short horizontal swipe crossing B's rope, ending a few units short of A's
    const s0 = { x: 205, y: 120 }, s1 = { x: 172, y: 120 };
    const dA = swipeRopeDistance(s0, s1, A, ball, 10);
    const dB = swipeRopeDistance(s0, s1, B, ball, 10);
    expect(dB).toBe(0);
    expect(dA).toBeGreaterThan(0);
    expect(dA).toBeLessThan(20); // inside a typical touch tolerance, so the old first-match rule could pick A
  });
});
