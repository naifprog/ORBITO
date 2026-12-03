/** Level data exactly as specified in the GDD (section 3). All units are logical world units. */
export type Rope = [id: string, x: number, y: number];
export type Fan = [x1: number, y1: number, x2: number, y2: number, ax: number, ay: number];
export type Platform = [xMin: number, xMax: number, y: number, restitution: number];
export type Bubble = [x: number, y: number, triggerRadius: number];
export type Portal = [x: number, y: number, triggerRadius: number, exitX: number, exitY: number];
export type Circle = [x: number, y: number, r: number];

export interface LevelData {
  start: [number, number];
  ropes: Rope[];
  fans: Fan[];
  platforms: Platform[];
  bubbles: Bubble[];
  portals: Portal[];
  hazards: Circle[];
  goal: Circle;
  stars: Circle[];
}

/** An action delivered to the simulation at a specific tick. */
export type Action = `cut:${string}` | 'pop';
export type TimedAction = [tick: number, action: Action];

export type Outcome = 'running' | 'win' | 'fail';
export type FailReason = 'hazard' | 'bounds' | 'timeout';

export type BallMode = 'held' | 'swing' | 'free' | 'bubble';
