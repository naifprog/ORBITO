/**
 * Seeded procedural level designs for the builder. A design is a layout (start, 1–3 ropes,
 * optional fans) plus a script of actions and devices from a mechanic palette; the builder
 * (build.ts) resolves the script on the simulated trajectory, places the reactor and stars,
 * verifies the level is solvable without luck, and measures its difficulty. Same seed → same level.
 */
import type { Fan, Rope } from '../../src/core/types.ts';
import { seeded, type Step } from './lib.ts';
import type { Spec } from './specs.ts';

export type Mech = 'fan' | 'switch' | 'bubble' | 'portal' | 'platform' | 'crystal' | 'mine' | 'hazard';

export interface GenOpts {
  mechs: Mech[];
  /** mechanics every design must use (placed first) */
  require?: Mech[];
  /** number of devices/actions after the cuts */
  devices: [number, number];
  ropes: [number, number];
  /** chance the cuts after the first one are timed ranges (vs immediate) */
  timedCuts: number;
  traps?: number;
}

const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const pickOf = <T,>(r: () => number, xs: T[]): T => xs[Math.floor(r() * xs.length)];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function genSpec(id: string, name: [string, string], seed: string, o: GenOpts, boss = false): Spec {
  const r = seeded(seed);
  const sx = int(r, 70, 290), sy = int(r, 70, 170);
  const nR = int(r, o.ropes[0], o.ropes[1]);
  const ids = ['A', 'B', 'C'].slice(0, nR);
  const ropes: Rope[] = ids.map((rid) => [rid, clamp(sx + int(r, -95, 95), 20, 340), clamp(sy - int(r, 18, 80), 12, 200)]);
  if (nR === 1 && r() < 0.35) ropes[0][1] = sx; // straight drop sometimes

  const fans: Fan[] = [];
  const steps: Step[] = [];
  const order = [...ids].sort(() => r() - 0.5);
  // Cuts: the first is immediate or slightly delayed; later cuts are timed ranges.
  order.forEach((rid, k) => {
    if (k === 0) steps.push(r() < 0.5 ? { cut: rid } : { cut: rid, at: [0, int(r, 20, 50)] });
    else if (r() < o.timedCuts) { const lo = int(r, 8, 40); steps.push({ cut: rid, at: [lo, lo + int(r, 25, 60)] }); }
    else steps.push({ cut: rid, at: int(r, 4, 20) });
  });

  const wantFan = o.require?.includes('fan') || (o.mechs.includes('fan') && r() < 0.6);
  const wantSwitch = o.require?.includes('switch') || (o.mechs.includes('switch') && r() < 0.75);
  const mkFan = (mode: number): Fan => {
    const w = int(r, 110, 260), h = int(r, 90, 200);
    const x1 = int(r, 15, 345 - w), y1 = int(r, 140, 500 - h);
    const dir = r();
    const [ax, ay] = dir < 0.4 ? [pickOf(r, [-1, 1]) * int(r, 250, 520), 0] : dir < 0.8 ? [0, -int(r, 800, 1150)] : [pickOf(r, [-1, 1]) * int(r, 200, 400), -int(r, 700, 1000)];
    return [x1, y1, x1 + w, y1 + h, ax, ay, mode];
  };
  if (wantFan) fans.push(mkFan(0));
  const devs = int(r, o.devices[0], o.devices[1]);
  const pool = o.mechs.filter((m) => m !== 'fan' && m !== 'hazard');
  let usedSwitch = false;
  let mines = 0;
  const forced = (o.require ?? []).filter((m) => m !== 'fan' && m !== 'hazard');
  for (let k = 0; k < Math.max(devs, forced.length) && pool.length; k++) {
    const m = k < forced.length ? forced[k] : pickOf(r, pool);
    if (m === 'mine' && (mines += 1) > 2) continue; // at most two mines per level
    if (m === 'switch') {
      if (usedSwitch || !wantSwitch) { k--; if (pool.length === 1) break; continue; }
      usedSwitch = true;
      fans.push(mkFan(r() < 0.6 ? 2 : 1));
      const lo = int(r, 10, 60);
      steps.push({ fan: fans.length - 1, at: [lo, lo + int(r, 30, 70)] });
    } else if (m === 'bubble') {
      steps.push({ put: 'bubble', after: int(r, 25, 70) });
      const lo = int(r, 20, 45);
      steps.push({ pop: [lo, lo + int(r, 40, 80)] });
    } else if (m === 'portal') {
      steps.push({ put: 'portal', after: int(r, 25, 60), exit: [int(r, 50, 310), int(r, 50, 200)] });
    } else if (m === 'platform' || m === 'crystal') {
      steps.push({ put: m, after: int(r, 35, 80), w: int(r, 70, 110), rest: int(r, 75, 95) / 100 });
    } else if (m === 'mine') {
      steps.push({ put: 'mine', after: int(r, 25, 60) });
    }
  }
  const guards: [number, number, number, number][] = [];
  if (o.mechs.includes('hazard') && r() < 0.6) {
    const g = int(r, 1, 2);
    for (let k = 0; k < g; k++) guards.push([0.3 + 0.5 * r(), pickOf(r, [-1, 1]), int(r, 8, 14), int(r, 11, 15)]);
  }
  return {
    id, name, boss,
    layout: { start: [sx, sy], ropes, fans },
    script: steps, plan: [],
    guards: guards.length ? guards : undefined,
    traps: o.traps && r() < 0.5 ? o.traps : undefined,
    tries: 10,
  };
}
