/**
 * Measured difficulty of a level (QA / design tool; not bundled into the game UI).
 *
 * Difficulty is computed from what the player must actually do in the deterministic
 * simulation, not from element counts alone:
 *  - precision: for every timed action, how many ticks of slack still give 3★
 *    (shifting that action and everything after it, i.e. as a player experiences it);
 *  - planning: number of actions, distinct mechanics, whether the order of cuts matters,
 *    whether the "obvious" move (doing everything immediately) fails, decoy controls
 *    (ropes/switches the solution must NOT use).
 */
import { replay, Simulation } from '../core/sim.ts';
import type { Action, LevelData, TimedAction } from '../core/types.ts';

export const WINDOW_RANGE = 90; // ticks searched either side of the reference timing

export interface ActionWindow {
  action: Action;
  tick: number;
  /** false when the player can wait indefinitely (static setup, nothing moves yet). */
  timed: boolean;
  /** contiguous offset range (ticks) that still wins / wins with 3★, or null. */
  win: [number, number] | null;
  three: [number, number] | null;
}

export interface Analysis {
  winTick: number;
  stars: number;
  windows: ActionWindow[];
  /** Narrowest 3★ window of any timed action, in ticks (Infinity when nothing is timed). */
  tightest3: number;
  tightestWin: number;
  orderTrap: boolean;
  naiveFails: boolean;
  decoys: number;
  mechanics: string[];
  score: number;
  breakdown: { precision: number; actions: number; mechanics: number; order: number; naive: number; decoys: number };
}

function shifted(sol: TimedAction[], idx: number, d: number): TimedAction[] | null {
  const ev = sol.map((e, j): TimedAction => (j >= idx ? [e[0] + d, e[1]] : e));
  // never move an action before the previous one (the player could not do that in this order)
  for (let j = 0; j < ev.length; j++) {
    if (ev[j][0] < 0) return null;
    if (j > 0 && ev[j][0] <= ev[j - 1][0] && idx === j) return null;
  }
  return ev;
}

function contiguous(ok: (d: number) => boolean): [number, number] | null {
  if (!ok(0)) return null;
  let lo = 0, hi = 0;
  while (lo - 1 >= -WINDOW_RANGE && ok(lo - 1)) lo--;
  while (hi + 1 <= WINDOW_RANGE && ok(hi + 1)) hi++;
  return [lo, hi];
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  const out: T[][] = [];
  xs.forEach((x, i) => { for (const p of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) out.push([x, ...p]); });
  return out;
}

export function mechanicsOf(level: LevelData): string[] {
  const m = new Set<string>(['rope']);
  const r = level.ropes.length;
  if (r >= 2) m.add('multi-rope');
  if (r >= 3) m.add('triple-rope');
  if (level.ropes.some((x) => Math.abs(x[1] - level.start[0]) > 1e-9)) m.add('swing');
  for (const f of level.fans) m.add((f[6] ?? 0) > 0 ? 'switch' : 'fan');
  for (const p of level.platforms) m.add(p[4] === 1 ? 'crystal' : 'bounce');
  if (level.bubbles.length) m.add('bubble');
  if (level.portals.length) m.add('portal');
  for (const h of level.hazards) m.add(h[5] ? 'mine' : 'hazard');
  return [...m].sort();
}

export function analyze(level: LevelData, solution: TimedAction[]): Analysis {
  const ref = replay(level, solution);
  const windows: ActionWindow[] = solution.map(([tick, action], idx) => {
    const run = (d: number) => { const ev = shifted(solution, idx, d); return ev ? replay(level, ev) : null; };
    const win = contiguous((d) => run(d)?.outcome === 'win');
    const three = contiguous((d) => { const r = run(d); return r?.outcome === 'win' && r.stars === 3; });
    // Untimed: waiting longer never hurts (window reaches the search cap on the late side).
    const timed = !(three && three[1] >= WINDOW_RANGE);
    return { action, tick, timed, win, three };
  });
  const width = (w: [number, number] | null) => (w ? w[1] - w[0] + 1 : 0);
  const timedW = windows.filter((w) => w.timed);
  const tightest3 = timedW.length ? Math.min(...timedW.map((w) => width(w.three))) : Infinity;
  const tightestWin = timedW.length ? Math.min(...timedW.map((w) => width(w.win))) : Infinity;

  // Order trap: with ≥2 distinct cuts, does any other order of the cuts also earn 3★?
  const cutIdx = solution.map((e, i) => (e[1].startsWith('cut:') ? i : -1)).filter((i) => i >= 0);
  let orderTrap = false;
  if (cutIdx.length >= 2) {
    const cuts = cutIdx.map((i) => solution[i][1]);
    orderTrap = permutations(cuts).filter((p) => p.join() !== cuts.join()).every((p) => {
      const ev = solution.map((e): TimedAction => [e[0], e[1]]);
      cutIdx.forEach((i, k) => { ev[i] = [ev[i][0], p[k]]; });
      const r = replay(level, ev);
      return !(r.outcome === 'win' && r.stars === 3);
    });
  }

  // The obvious move: perform the same actions as fast as possible (one per tick, from tick 0).
  const naive = solution.map((e, i): TimedAction => [i, e[1]]);
  const nr = replay(level, naive);
  const naiveFails = !(nr.outcome === 'win' && nr.stars === 3);

  // Decoys: controls present in the level that the solution never uses.
  const used = new Set(solution.map((e) => e[1]));
  const sim = new Simulation(level);
  let decoys = level.ropes.filter((r) => !used.has(`cut:${r[0]}`)).length;
  decoys += level.fans.filter((f, i) => (f[6] ?? 0) > 0 && !used.has(`fan:${i}`)).length;
  void sim;

  const precision = windows.reduce((s, w) => s + (w.timed ? Math.max(0, Math.log2(96 / Math.max(1, width(w.three)))) : 0), 0);
  const mechanics = mechanicsOf(level);
  const breakdown = {
    precision,
    actions: 0.6 * solution.length,
    mechanics: 0.4 * mechanics.length,
    order: orderTrap ? 1 : 0,
    naive: naiveFails ? 0.8 : 0,
    decoys: 0.5 * decoys,
  };
  const score = Object.values(breakdown).reduce((a, b) => a + b, 0);
  return {
    winTick: ref.endTick, stars: ref.stars, windows, tightest3, tightestWin, orderTrap, naiveFails, decoys, mechanics,
    score: Math.round(score * 100) / 100, breakdown,
  };
}

/** Controls a player can use in a level. */
export function controlsOf(level: LevelData): Action[] {
  const a: Action[] = level.ropes.map((r) => `cut:${r[0]}` as Action);
  level.fans.forEach((f, i) => { if ((f[6] ?? 0) > 0) a.push(`fan:${i}` as Action); });
  if (level.bubbles.length) a.push('pop');
  return a;
}

/**
 * A way to earn 3★ with fewer actions than the reference (which would make part of the puzzle
 * pointless), or null. Checks every single control at every 2nd tick, and the reference minus
 * any one action with the following actions re-timed by up to ±60 ticks.
 */
export function findShortcut(level: LevelData, solution: TimedAction[]): string | null {
  const three = (ev: TimedAction[]) => { const r = replay(level, ev); return r.outcome === 'win' && r.stars === 3; };
  const lim = level.timeLimit ?? 600;
  if (solution.length >= 2) {
    for (const a of controlsOf(level)) for (let t = 0; t < lim; t += 2) if (three([[t, a]])) return `single ${a}@${t}`;
  }
  if (solution.length >= 3) {
    for (let k = 0; k < solution.length; k++) {
      const rest = solution.filter((_, j) => j !== k);
      for (let d = -60; d <= 60; d += 2) {
        const ev = rest.map((e, j): TimedAction => (j >= k ? [Math.max(0, e[0] + d), e[1]] : e));
        if (three(ev)) return `without ${solution[k][1]} (shift ${d})`;
      }
    }
  }
  return null;
}
