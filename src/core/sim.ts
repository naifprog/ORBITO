/**
 * Orbito deterministic physics model v0.1 (GDD section 2) + v0.2 extensions
 * (switchable fans, crystal platforms, drifting mines, per-level time limit, up to 3 ropes).
 * v0.2 fields are optional: v0.1 data behaves bit-for-bit as before.
 *
 * Pure, dependency-free and frame-rate independent: time only advances through
 * integer `step()` calls of DT = 1/120 s. Rendering, audio and storage live elsewhere.
 *
 * Step order: action -> movement -> collisions (platforms, bubble, portal) -> hazards
 * -> stars -> goal -> bounds -> timeout.
 */
import type { Action, BallMode, FailReason, Hazard, LevelData, Outcome, TimedAction } from './types.ts';

export const WORLD_W = 360;
export const WORLD_H = 540;
export const BALL_R = 10;
export const GRAVITY = 600;
export const TICKS_PER_SECOND = 120;
export const DT = 1 / TICKS_PER_SECOND;
export const BUBBLE_SPEED = -180;
export const TIMEOUT_TICKS = 600;
export const BOUNDS = { minX: 10, maxX: 350, minY: 10, maxY: 530 } as const;

export type SimEvent =
  | { type: 'cut'; tick: number; rope: string }
  | { type: 'pop'; tick: number; bubble: number }
  | { type: 'bubble'; tick: number; bubble: number }
  | { type: 'portal'; tick: number; portal: number }
  | { type: 'bounce'; tick: number; platform: number }
  | { type: 'shatter'; tick: number; platform: number }
  | { type: 'fan'; tick: number; fan: number; on: boolean }
  | { type: 'star'; tick: number; star: number }
  | { type: 'win'; tick: number }
  | { type: 'fail'; tick: number; reason: FailReason };

export interface SimState {
  /** Index of the next step to execute (0 = first update after start). */
  tick: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  mode: BallMode;
  /** Remaining rope ids, in level order. */
  ropes: string[];
  /** Pendulum state (valid in 'swing'). */
  anchorX: number;
  anchorY: number;
  L: number;
  theta: number;
  omega: number;
  bubbleUsed: boolean[];
  /** Index of the bubble currently carrying the ball, or -1. */
  activeBubble: number;
  portalUsed: boolean[];
  /** v0.2: current on/off state of every fan (fixed fans are always on). */
  fanOn: boolean[];
  /** v0.2: crystal platforms that already shattered. */
  platformBroken: boolean[];
  starsCollected: boolean[];
  outcome: Outcome;
  failReason: FailReason | null;
  /** Tick on which the round ended (win or fail), or -1. */
  endTick: number;
  /** Which mechanics actually influenced the ball (for QA traces). */
  mechanicsUsed: Set<string>;
}

export class Simulation {
  readonly level: LevelData;
  state!: SimState;
  private pending: Action[] = [];
  /** Events produced by the most recent step (consumed by renderer/audio). */
  events: SimEvent[] = [];

  constructor(level: LevelData) {
    this.level = level;
    this.reset();
  }

  reset(): void {
    const L = this.level;
    this.pending = [];
    this.events = [];
    this.state = {
      tick: 0,
      px: L.start[0],
      py: L.start[1],
      vx: 0,
      vy: 0,
      mode: 'free',
      ropes: L.ropes.map((r) => r[0]),
      anchorX: 0,
      anchorY: 0,
      L: 0,
      theta: 0,
      omega: 0,
      bubbleUsed: L.bubbles.map(() => false),
      activeBubble: -1,
      portalUsed: L.portals.map(() => false),
      fanOn: L.fans.map((f) => (f[6] ?? 0) !== 2),
      platformBroken: L.platforms.map(() => false),
      starsCollected: L.stars.map(() => false),
      outcome: 'running',
      failReason: null,
      endTick: -1,
      mechanicsUsed: new Set(),
    };
    this.updateRopeMode();
  }

  /** Independent copy of the current state (for look-ahead such as the hint planner). */
  clone(): Simulation {
    const c = new Simulation(this.level);
    const s = this.state;
    c.state = {
      ...s, ropes: [...s.ropes], bubbleUsed: [...s.bubbleUsed], portalUsed: [...s.portalUsed], fanOn: [...s.fanOn],
      platformBroken: [...s.platformBroken], starsCollected: [...s.starsCollected], mechanicsUsed: new Set(s.mechanicsUsed),
    };
    c.pending = [...this.pending];
    return c;
  }

  get starCount(): number {
    return this.state.starsCollected.filter(Boolean).length;
  }

  /** Is this action meaningful right now? (UI uses it to ignore invalid input.) */
  canApply(action: Action): boolean {
    const s = this.state;
    if (s.outcome !== 'running') return false;
    if (action === 'pop') return s.mode === 'bubble';
    if (action.startsWith('cut:')) return s.ropes.includes(action.slice(4));
    if (action.startsWith('fan:')) {
      const f = this.level.fans[Number(action.slice(4))];
      return !!f && (f[6] ?? 0) > 0;
    }
    return false;
  }

  /**
   * Queue an action for the next step. v0.1 allows at most one cut per step,
   * so a second cut queued for the same step is rejected. Returns whether it was accepted.
   */
  queue(action: Action): boolean {
    if (!this.canApply(action)) return false;
    if (this.pending.includes(action)) return false;
    if (action.startsWith('cut:') && this.pending.some((a) => a.startsWith('cut:'))) return false;
    this.pending.push(action);
    return true;
  }

  /** Recompute held/swing/free mode from the remaining ropes, preserving velocity. */
  private updateRopeMode(): void {
    const s = this.state;
    if (s.mode === 'bubble') return;
    if (s.ropes.length >= 2) {
      s.mode = 'held';
      s.vx = 0;
      s.vy = 0;
    } else if (s.ropes.length === 1) {
      const rope = this.level.ropes.find((r) => r[0] === s.ropes[0])!;
      s.anchorX = rope[1];
      s.anchorY = rope[2];
      const dx = s.px - s.anchorX;
      const dy = s.py - s.anchorY;
      s.L = Math.hypot(dx, dy);
      s.theta = Math.atan2(dx, dy);
      s.omega = (s.vx * Math.cos(s.theta) - s.vy * Math.sin(s.theta)) / s.L;
      s.mode = 'swing';
    } else {
      s.mode = 'free';
    }
  }

  private applyAction(action: Action): void {
    const s = this.state;
    if (action.startsWith('fan:')) {
      const i = Number(action.slice(4));
      s.fanOn[i] = !s.fanOn[i];
      s.mechanicsUsed.add('switch');
      this.events.push({ type: 'fan', tick: s.tick, fan: i, on: s.fanOn[i] });
      return;
    }
    if (action === 'pop') {
      if (s.mode !== 'bubble') return;
      this.events.push({ type: 'pop', tick: s.tick, bubble: s.activeBubble });
      s.activeBubble = -1;
      s.mode = 'free'; // velocity (0, -180) is kept
      s.mechanicsUsed.add('pop');
      return;
    }
    const id = action.slice(4);
    const idx = s.ropes.indexOf(id);
    if (idx < 0) return;
    s.ropes.splice(idx, 1);
    this.events.push({ type: 'cut', tick: s.tick, rope: id });
    s.mechanicsUsed.add(action);
    this.updateRopeMode();
  }

  step(): void {
    const s = this.state;
    this.events = []; // cleared first so an ended round never re-reports its win/fail event
    if (s.outcome !== 'running') return;
    const L = this.level;

    // 1. actions
    const actions = this.pending;
    this.pending = [];
    for (const a of actions) this.applyAction(a);

    // 2. movement
    if (s.mode === 'swing') {
      s.omega += (-GRAVITY / s.L) * Math.sin(s.theta) * DT;
      s.theta += s.omega * DT;
      s.px = s.anchorX + s.L * Math.sin(s.theta);
      s.py = s.anchorY + s.L * Math.cos(s.theta);
      s.vx = s.L * Math.cos(s.theta) * s.omega;
      s.vy = -s.L * Math.sin(s.theta) * s.omega;
    } else if (s.mode === 'bubble') {
      s.vx = 0;
      s.vy = BUBBLE_SPEED;
      s.py += s.vy * DT;
    } else if (s.mode === 'free') {
      let ax = 0;
      let ay = GRAVITY;
      for (let fi = 0; fi < L.fans.length; fi++) {
        const f = L.fans[fi];
        if (!s.fanOn[fi]) continue;
        if (s.px >= f[0] && s.px <= f[2] && s.py >= f[1] && s.py <= f[3]) {
          ax += f[4];
          ay += f[5];
          s.mechanicsUsed.add('fan');
        }
      }
      const prevY = s.py;
      s.vx += ax * DT;
      s.vy += ay * DT;
      s.px += s.vx * DT;
      s.py += s.vy * DT;

      // 3a. platforms: one-sided, horizontal, checked in ascending y; first hit wins.
      if (s.vy > 0) {
        const order = L.platforms.map((_, i) => i).sort((a, b) => L.platforms[a][2] - L.platforms[b][2]);
        for (const i of order) {
          if (s.platformBroken[i]) continue;
          const [xMin, xMax, y, rest, kind] = L.platforms[i];
          const top = y - BALL_R;
          if (prevY <= top && s.py > top && s.px >= xMin && s.px <= xMax) {
            s.py = top;
            s.vy = -s.vy * rest;
            s.mechanicsUsed.add('bounce');
            this.events.push({ type: 'bounce', tick: s.tick, platform: i });
            if (kind === 1) {
              s.platformBroken[i] = true;
              s.mechanicsUsed.add('crystal');
              this.events.push({ type: 'shatter', tick: s.tick, platform: i });
            }
            break;
          }
        }
      }

      // 3b. bubble capture (each bubble at most once per round)
      for (let i = 0; i < L.bubbles.length; i++) {
        if (s.bubbleUsed[i]) continue;
        const [bx, by, br] = L.bubbles[i];
        if (Math.hypot(s.px - bx, s.py - by) <= br) {
          s.bubbleUsed[i] = true;
          s.activeBubble = i;
          s.mode = 'bubble';
          s.vx = 0;
          s.vy = BUBBLE_SPEED;
          s.mechanicsUsed.add('bubble');
          this.events.push({ type: 'bubble', tick: s.tick, bubble: i });
          break;
        }
      }

      // 3c. portal: first usable portal only, each at most once per round
      if (s.mode === 'free') {
        for (let i = 0; i < L.portals.length; i++) {
          if (s.portalUsed[i]) continue;
          const [qx, qy, qr, ex, ey] = L.portals[i];
          if (Math.hypot(s.px - qx, s.py - qy) <= qr) {
            s.portalUsed[i] = true;
            s.px = ex;
            s.py = ey;
            s.mechanicsUsed.add('portal');
            this.events.push({ type: 'portal', tick: s.tick, portal: i });
            break;
          }
        }
      }
    }

    // 4. hazards
    for (const h of L.hazards) {
      const [hx, hy] = hazardPos(h, s.tick);
      if (Math.hypot(s.px - hx, s.py - hy) <= h[2] + BALL_R) {
        this.end('fail', 'hazard');
        return;
      }
    }

    // 5. stars
    for (let i = 0; i < L.stars.length; i++) {
      if (s.starsCollected[i]) continue;
      const [sx, sy, sr] = L.stars[i];
      if (Math.hypot(s.px - sx, s.py - sy) <= sr + BALL_R) {
        s.starsCollected[i] = true;
        this.events.push({ type: 'star', tick: s.tick, star: i });
      }
    }

    // 6. goal
    const [gx, gy, gr] = L.goal;
    if (Math.hypot(s.px - gx, s.py - gy) < gr) {
      this.end('win', null);
      return;
    }

    // 7. bounds
    if (s.px < BOUNDS.minX || s.px > BOUNDS.maxX || s.py < BOUNDS.minY || s.py > BOUNDS.maxY) {
      this.end('fail', 'bounds');
      return;
    }

    // 8. safety timeout: 600 steps (ticks 0..599), then the round fails and is retried.
    if (s.tick + 1 >= (L.timeLimit ?? TIMEOUT_TICKS)) {
      this.end('fail', 'timeout');
      return;
    }
    s.tick++;
  }

  private end(outcome: 'win' | 'fail', reason: FailReason | null): void {
    const s = this.state;
    s.outcome = outcome;
    s.failReason = reason;
    s.endTick = s.tick;
    this.events.push(outcome === 'win' ? { type: 'win', tick: s.tick } : { type: 'fail', tick: s.tick, reason: reason! });
  }
}

/** Centre of a (possibly drifting) hazard at a given tick. Static hazards ignore the tick. */
export function hazardPos(h: Hazard, tick: number): [number, number] {
  const [x, y, , dx = 0, dy = 0, period = 0] = h;
  if (!period || (!dx && !dy)) return [x, y];
  const k = Math.sin((2 * Math.PI * tick) / period);
  return [x + dx * k, y + dy * k];
}

export interface ReplayResult {
  outcome: Outcome;
  failReason: FailReason | null;
  endTick: number;
  stars: number;
  rejected: TimedAction[];
  mechanics: string[];
}

/** Run a fresh simulation with tick-scheduled actions until it ends (or maxTicks). */
export function replay(level: LevelData, events: TimedAction[], maxTicks = (level.timeLimit ?? TIMEOUT_TICKS) + 1): ReplayResult {
  const sim = new Simulation(level);
  const rejected: TimedAction[] = [];
  const sorted = [...events].sort((a, b) => a[0] - b[0]);
  // Negative ticks are clamped to 0: an action can never precede the first update.
  let i = 0;
  for (let n = 0; n < maxTicks && sim.state.outcome === 'running'; n++) {
    while (i < sorted.length && Math.max(0, sorted[i][0]) <= sim.state.tick) {
      if (!sim.queue(sorted[i][1])) rejected.push(sorted[i]);
      i++;
    }
    sim.step();
  }
  const s = sim.state;
  return {
    outcome: s.outcome,
    failReason: s.failReason,
    endTick: s.endTick,
    stars: sim.starCount,
    rejected,
    mechanics: [...s.mechanicsUsed].sort(),
  };
}
