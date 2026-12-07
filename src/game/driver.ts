/**
 * Fixed-timestep driver. Converts real elapsed time into an integer number of
 * simulation steps; the rules never depend on the display frame rate. When the
 * device is too slow, the game slows down (bounded catch-up) instead of changing rules.
 */
import { Simulation, DT, type SimEvent } from '../core/sim.ts';
import type { Action, LevelData, TimedAction } from '../core/types.ts';

export const MAX_STEPS_PER_ADVANCE = 24; // 0.2 s of game time per frame at most

export type Phase = 'ready' | 'running' | 'paused' | 'ended';

export class Driver {
  readonly sim: Simulation;
  phase: Phase = 'ready';
  private acc = 0;
  /** QA only: game-time multiplier (1 in normal play). Rules are unchanged: same fixed steps. */
  speed = 1;
  /** QA-only schedule of actions keyed by tick. */
  private schedule: TimedAction[] = [];
  /** Tick at which each player action was actually accepted. */
  readonly log: TimedAction[] = [];
  /**
   * Player inputs waiting for their exact tick. An input carries the real time it happened
   * (event.timeStamp, ms), so it is applied at the step that time falls in, not at the next
   * frame. The result of a timed move therefore no longer depends on the frame rate.
   */
  private inbox: { action: Action; at: number }[] = [];
  /** Real time (ms) the simulation has reached, valid while running; NaN = unknown. */
  private clockMs = NaN;
  /** Inputs whose timestamp is more than this far from the clock are applied at the next step. */
  static readonly MAX_INPUT_SKEW_MS = 250;

  constructor(level: LevelData) {
    this.sim = new Simulation(level);
  }

  /** `atMs`: real time the round starts (same clock as input timestamps), when known. */
  start(atMs?: number): void {
    if (this.phase === 'ready') { this.phase = 'running'; this.acc = 0; this.clockMs = atMs ?? NaN; }
  }

  pause(): void {
    if (this.phase === 'running') this.phase = 'paused';
  }

  resume(atMs?: number): void {
    if (this.phase === 'paused') { this.phase = 'running'; this.acc = 0; this.clockMs = atMs ?? NaN; this.inbox.length = 0; }
  }

  restart(): void {
    this.sim.reset();
    this.phase = 'ready';
    this.acc = 0;
    this.log.length = 0;
    this.inbox.length = 0;
    this.clockMs = NaN;
  }

  /** QA: schedule actions at exact ticks (applied at the start of that step). */
  setSchedule(events: TimedAction[]): void {
    this.schedule = [...events].sort((a, b) => a[0] - b[0]);
  }

  /**
   * Player input. Without `atMs` it is applied at the next step. With `atMs` (the event's
   * timestamp, same clock as `advance`'s `nowMs`) it is applied at the step that real time falls
   * in during the next `advance`. Returns false when the action is not possible right now.
   */
  input(action: Action, atMs?: number): boolean {
    if (this.phase !== 'running') return false;
    if (!this.sim.canApply(action)) return false;
    if (atMs !== undefined && Number.isFinite(this.clockMs) && Math.abs(atMs - this.clockMs) <= Driver.MAX_INPUT_SKEW_MS) {
      if (this.inbox.some((q) => q.action === action)) return false;
      this.inbox.push({ action, at: atMs });
      return true;
    }
    const ok = this.sim.queue(action);
    if (ok) this.log.push([this.sim.state.tick, action]);
    return ok;
  }

  /**
   * Advance by real seconds. `nowMs` (optional) is the real time at the end of this interval;
   * it lets timestamped inputs land on the right step. Returns all simulation events produced.
   */
  advance(seconds: number, nowMs?: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.phase !== 'running') return out;
    const dtS = Math.max(0, seconds);
    this.acc += dtS * this.speed;
    // Real time at which the next step starts: the sim lags `now` by the unsimulated time.
    const msPerStep = (DT * 1000) / this.speed;
    let stepStart = nowMs === undefined ? NaN : nowMs - (this.acc / DT) * msPerStep;
    const cap = MAX_STEPS_PER_ADVANCE * this.speed;
    let steps = 0;
    while (this.acc >= DT - 1e-9 && steps < cap) {
      this.acc -= DT;
      steps++;
      while (this.schedule.length && this.schedule[0][0] <= this.sim.state.tick) {
        const [, a] = this.schedule.shift()!;
        if (this.sim.queue(a)) this.log.push([this.sim.state.tick, a]);
      }
      // timestamped player inputs that happened before this step started
      if (this.inbox.length) {
        const due = Number.isNaN(stepStart) ? this.inbox.splice(0) : this.inbox.filter((q) => q.at <= stepStart + 1e-6);
        if (due.length) {
          this.inbox = this.inbox.filter((q) => !due.includes(q));
          due.sort((a, b) => a.at - b.at);
          for (const q of due) {
            if (this.sim.queue(q.action)) this.log.push([this.sim.state.tick, q.action]);
            // one cut per step: a second cut in the same step moves to the next one
            else if (this.sim.canApply(q.action)) this.inbox.unshift(q);
          }
        }
      }
      stepStart += msPerStep;
      this.sim.step();
      out.push(...this.sim.events);
      if (this.sim.state.outcome !== 'running') { this.phase = 'ended'; this.acc = 0; break; }
    }
    if (steps === cap) this.acc = Math.min(this.acc, DT);
    if (nowMs !== undefined) this.clockMs = nowMs;
    if (this.phase !== 'running') this.inbox.length = 0;
    return out;
  }
}
