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

  constructor(level: LevelData) {
    this.sim = new Simulation(level);
  }

  start(): void {
    if (this.phase === 'ready') this.phase = 'running';
  }

  pause(): void {
    if (this.phase === 'running') this.phase = 'paused';
  }

  resume(): void {
    if (this.phase === 'paused') { this.phase = 'running'; this.acc = 0; }
  }

  restart(): void {
    this.sim.reset();
    this.phase = 'ready';
    this.acc = 0;
    this.log.length = 0;
  }

  /** QA: schedule actions at exact ticks (applied at the start of that step). */
  setSchedule(events: TimedAction[]): void {
    this.schedule = [...events].sort((a, b) => a[0] - b[0]);
  }

  /** Player input: applied at the next step. Returns false when rejected. */
  input(action: Action): boolean {
    if (this.phase !== 'running') return false;
    const ok = this.sim.queue(action);
    if (ok) this.log.push([this.sim.state.tick, action]);
    return ok;
  }

  /** Advance by real seconds. Returns all simulation events produced. */
  advance(seconds: number): SimEvent[] {
    const out: SimEvent[] = [];
    if (this.phase !== 'running') return out;
    this.acc += Math.max(0, seconds) * this.speed;
    const cap = MAX_STEPS_PER_ADVANCE * this.speed;
    let steps = 0;
    while (this.acc >= DT - 1e-9 && steps < cap) {
      this.acc -= DT;
      steps++;
      while (this.schedule.length && this.schedule[0][0] <= this.sim.state.tick) {
        const [, a] = this.schedule.shift()!;
        if (this.sim.queue(a)) this.log.push([this.sim.state.tick, a]);
      }
      this.sim.step();
      out.push(...this.sim.events);
      if (this.sim.state.outcome !== 'running') { this.phase = 'ended'; this.acc = 0; break; }
    }
    if (steps === cap) this.acc = Math.min(this.acc, DT);
    return out;
  }
}
