/**
 * Level data. The v0.1 tuples are exactly the GDD's (section 3); v0.2 adds optional
 * trailing fields, so every v0.1 level is still valid data with identical behaviour.
 * All units are logical world units (360×540, y down).
 */
export type Rope = [id: string, x: number, y: number];
/** Fan zone. `mode` (v0.2): 0/absent = always on, 1 = switch (starts on), 2 = switch (starts off). */
export type Fan = [x1: number, y1: number, x2: number, y2: number, ax: number, ay: number, mode?: number];
/** One-sided platform. `kind` (v0.2): 0/absent = solid, 1 = crystal (shatters after its first bounce). */
export type Platform = [xMin: number, xMax: number, y: number, restitution: number, kind?: number];
export type Bubble = [x: number, y: number, triggerRadius: number];
export type Portal = [x: number, y: number, triggerRadius: number, exitX: number, exitY: number];
export type Circle = [x: number, y: number, r: number];
/** Hazard. v0.2 drifting mine: centre(t) = (x + dx·sin(2πt/period), y + dy·sin(2πt/period)). */
export type Hazard = [x: number, y: number, r: number, dx?: number, dy?: number, period?: number];

export interface LevelData {
  start: [number, number];
  ropes: Rope[];
  fans: Fan[];
  platforms: Platform[];
  bubbles: Bubble[];
  portals: Portal[];
  hazards: Hazard[];
  goal: Circle;
  stars: Circle[];
  /** v0.2: safety timeout in ticks (default 600 = 5 s, as in v0.1). */
  timeLimit?: number;
}

/** An action delivered to the simulation at a specific tick. `fan:i` toggles switchable fan i. */
export type Action = `cut:${string}` | 'pop' | `fan:${number}`;
export type TimedAction = [tick: number, action: Action];

export type Outcome = 'running' | 'win' | 'fail';
export type FailReason = 'hazard' | 'bounds' | 'timeout';

export type BallMode = 'held' | 'swing' | 'free' | 'bubble';
