/**
 * Hint planner: finds a way to finish the level **from the current state**, so the free hint keeps
 * helping after the player deviates from the reference solution (other order, other timing, extra
 * switch presses). Pure and deterministic; runs in small slices so the game never freezes.
 *
 * Search, in order of cost (each candidate is simulated to the end from a snapshot):
 *  1. the remaining reference actions with their reference spacing, started as soon as fair;
 *  2. the same, started later (every 2 ticks, up to 4 s);
 *  3. other orders of the remaining actions, started every 4 ticks;
 * The best result wins: 3★ before any win; among equals the one nearest the centre of its window.
 * "Lost" is only reported when it is certain: no control left that could change anything.
 */
import { Simulation, type SimEvent } from '../core/sim.ts';
import type { Action, LevelData, TimedAction } from '../core/types.ts';

export interface PlanResult {
  kind: 'plan' | 'lost' | 'none';
  /** absolute ticks (same clock as the running simulation) */
  plan: TimedAction[];
  stars: number;
  /** first notable thing the orb meets after the next action (for the "relation" hint) */
  meets: 'portal' | 'bubble' | 'bounce' | 'shatter' | 'star' | 'win' | null;
  /** predicted orb path from the next action until it meets that thing (world units) */
  path: [number, number][];
  /** how many ticks later the next action could still come with the same result (60 = timing is free) */
  slack: number;
}

/** Actions of the reference not yet performed (multiset difference, order kept). */
export function remainingActions(reference: TimedAction[], done: TimedAction[]): Action[] {
  return matchReference(reference, done).left.map((e) => e[1]);
}

/**
 * Match the player's actions to reference entries (first unmatched entry with the same action).
 * Returns the unmatched reference entries, in order, and the reference tick of the last matched one.
 */
function matchReference(reference: TimedAction[], done: TimedAction[]): { left: TimedAction[]; lastRef: number | null } {
  const used = reference.map(() => false);
  let lastRef: number | null = null;
  for (const [, a] of done) {
    const i = reference.findIndex((e, k) => !used[k] && e[1] === a);
    if (i >= 0) { used[i] = true; lastRef = reference[i][0]; }
  }
  return { left: reference.filter((_, k) => !used[k]), lastRef };
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  const out: T[][] = [];
  xs.forEach((x, i) => { for (const p of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) out.push([x, ...p]); });
  return out;
}

function run(base: Simulation, plan: TimedAction[], record = false): { outcome: string; stars: number; events: SimEvent[]; path: [number, number][] } {
  const sim = base.clone();
  const events: SimEvent[] = [];
  const path: [number, number][] = [];
  let i = 0;
  const limit = (sim.level.timeLimit ?? 600) + 2;
  while (sim.state.outcome === 'running' && sim.state.tick < limit) {
    while (i < plan.length && plan[i][0] <= sim.state.tick) { sim.queue(plan[i][1]); i++; }
    sim.step();
    if (record) { events.push(...sim.events); path.push([sim.state.px, sim.state.py]); }
  }
  return { outcome: sim.state.outcome, stars: sim.starCount, events, path };
}

/** Can anything the player does still change the outcome? */
function hasControls(sim: Simulation): boolean {
  const s = sim.state, L = sim.level;
  if (s.ropes.length) return true;
  if (s.mode === 'bubble') return true;
  if (L.bubbles.some((_, i) => !s.bubbleUsed[i])) return true; // a future bubble can be popped
  return L.fans.some((f) => (f[6] ?? 0) > 0);
}

/**
 * Generator: yields after every `slice` simulations so the caller can spread the work over frames.
 * @param sim     current simulation (not modified)
 * @param lead    earliest tick offset for the first planned action (time to read the hint)
 */
export function* planGen(sim: Simulation, reference: TimedAction[], done: TimedAction[], lead = 90, slice = 12): Generator<void, PlanResult> {
  const T0 = sim.state.tick;
  const none: PlanResult = { kind: 'none', plan: [], stars: 0, meets: null, path: [], slack: 0 };
  if (sim.state.outcome !== 'running') return none;
  if (!hasControls(sim)) {
    const r = run(sim, []);
    return r.outcome === 'win' ? { ...none, kind: 'plan', stars: r.stars } : { ...none, kind: 'lost' };
  }
  const m = matchReference(reference, done);
  const leftE = m.left.filter((e) => sim.canApply(e[1]) || e[1] === 'pop');
  if (!leftE.length) return none;
  // reference spacing between consecutive remaining actions (entries, so repeated actions work)
  const spacing = (order: TimedAction[]) => order.map((e, k) => (k === 0 ? 0 : Math.max(1, e[0] - order[k - 1][0])));
  const lastDone = done.length ? done[done.length - 1] : null;
  // natural start: where the reference would put the next action relative to the player's last one
  const nat = lastDone && m.lastRef !== null ? lastDone[0] + Math.max(1, leftE[0][0] - m.lastRef) : Math.max(T0, leftE[0][0]);
  const earliest = T0 + Math.min(lead, Math.max(0, nat - T0));

  let best: { plan: TimedAction[]; stars: number; win: boolean } | null = null;
  let n = 0;
  const tryPlan = (order: TimedAction[], start: number) => {
    const gaps = spacing(order);
    let t = start;
    const plan = order.map((e, k): TimedAction => { t += k === 0 ? 0 : gaps[k]; return [t, e[1]]; });
    const r = run(sim, plan);
    const win = r.outcome === 'win';
    if (win && (!best || r.stars > best.stars)) best = { plan, stars: r.stars, win };
    return win && r.stars === 3;
  };
  const orders = [leftE, ...permutations(leftE).filter((p) => p.some((e, k) => e !== leftE[k]))].slice(0, 6);
  // 1–2: reference order, from the natural moment onwards
  let found3: TimedAction[] | null = null;
  for (let s = Math.max(earliest, nat); s <= earliest + 480 && !found3; s += 2) {
    if (tryPlan(orders[0], s)) found3 = (best as unknown as { plan: TimedAction[] }).plan;
    if (++n % slice === 0) yield;
  }
  // 3: other orders
  for (const o of orders.slice(1)) {
    if (found3) break;
    for (let s = earliest; s <= earliest + 480; s += 4) {
      if (tryPlan(o, s)) { found3 = (best as unknown as { plan: TimedAction[] }).plan; break; }
      if (++n % slice === 0) yield;
    }
  }
  const b = best as { plan: TimedAction[]; stars: number } | null;
  if (!b) return none;
  // centre the first action in its window (same order and spacing), so the cue points at the fairest moment
  let plan = b.plan;
  const ok = (d: number) => {
    const p = plan.map(([t, a]): TimedAction => [t + d, a]);
    if (p[0][0] < earliest) return false;
    const r = run(sim, p);
    return r.outcome === 'win' && r.stars >= b.stars;
  };
  let hi = 0;
  while (hi < 60 && ok(hi + 1)) { hi++; if (++n % slice === 0) yield; }
  plan = plan.map(([t, a]): TimedAction => [t + Math.floor(hi / 2), a]);
  // what the orb meets after the next action
  const rec = run(sim, plan, true);
  const t1 = plan[0][0] - T0;
  const ev = rec.events.find((e) => e.tick > plan[0][0] && ['portal', 'bubble', 'bounce', 'shatter', 'star', 'win'].includes(e.type));
  const until = ev ? ev.tick - T0 : rec.path.length;
  return { kind: 'plan', plan, stars: b.stars, slack: hi, meets: (ev?.type as PlanResult['meets']) ?? null, path: rec.path.slice(Math.max(0, t1), Math.max(t1 + 2, until + 1)) };
}

/** Run the planner to completion (tests, tools). */
export function planNow(sim: Simulation, reference: TimedAction[], done: TimedAction[], lead = 90): PlanResult {
  const g = planGen(sim, reference, done, lead, 1e9);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

export type { LevelData };
