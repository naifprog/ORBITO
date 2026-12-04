/**
 * Free hint: points at the next required rope/mechanism of the reference solution and,
 * for timed actions, signals when the moment is close. Never shows tick values and
 * never alters the simulation.
 */
import type { Action, TimedAction } from '../core/types.ts';

export interface HintState {
  /** Next action of the reference solution, or null when the hint has nothing more to say. */
  action: Action | null;
  /** 0 = no timing cue; rises to 1 as the right moment approaches; 'now' inside the window. */
  cue: 'none' | 'soon' | 'now';
  /** 0..1 intensity for the approaching pulse. */
  intensity: number;
}

export const HINT_NOW_WINDOW = 4; // ticks either side of the reference timing
export const HINT_LEAD = 45; // ticks of "getting closer" before the window

/**
 * @param solution reference solution
 * @param done actions the player has performed, with the tick they were applied
 * @param tick current simulation tick
 * @param ballStill whether nothing moves until the first action (ropes hold the orb at rest)
 */
export function computeHint(solution: TimedAction[], done: TimedAction[], tick: number, firstIsFree: boolean): HintState {
  // Follow the solution only while the player matches it in order.
  let i = 0;
  while (i < done.length && i < solution.length && done[i][1] === solution[i][1]) i++;
  if (i < done.length || i >= solution.length) return { action: null, cue: 'none', intensity: 0 };
  const [refTick, action] = solution[i];
  let target: number | null;
  if (i === 0) target = firstIsFree ? null : refTick;
  else target = done[i - 1][0] + (refTick - solution[i - 1][0]);
  if (target === null) return { action, cue: 'none', intensity: 0 };
  const d = target - tick;
  if (Math.abs(d) <= HINT_NOW_WINDOW) return { action, cue: 'now', intensity: 1 };
  if (d > 0 && d <= HINT_LEAD) return { action, cue: 'soon', intensity: 1 - (d - HINT_NOW_WINDOW) / (HINT_LEAD - HINT_NOW_WINDOW) };
  return { action, cue: 'none', intensity: 0 };
}

/** The orb is at rest before the first input when it hangs straight below one anchor, or is held by two ropes. */
export function isStaticStart(start: [number, number], ropes: [string, number, number][]): boolean {
  if (ropes.length >= 2) return true;
  if (ropes.length === 1) return Math.abs(start[0] - ropes[0][1]) < 1e-9 && start[1] > ropes[0][2];
  return false;
}
