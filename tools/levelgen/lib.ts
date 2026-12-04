/** Shared level-builder helpers (tracing, auto-placed devices). */
import { Simulation, BALL_R } from '../../src/core/sim.ts';
import type { Hazard, LevelData, TimedAction } from '../../src/core/types.ts';
import type { Spec } from './specs.ts';

export function planOf(spec: Spec): TimedAction[] {
  return spec.script ? resolveScript(spec.id, baseData(spec), spec.script).plan : spec.plan;
}

export type P = { x: number; y: number; vx: number; vy: number; mode: string; ev: string };

export const r1 = (v: number) => Math.round(v);
export const inSafe = (x: number, y: number, m: number) => x >= m && x <= 360 - m && y >= m && y <= 540 - m;

export function trace(data: LevelData, plan: TimedAction[], limit = 2400): { path: P[]; end: number; reason: string | null } {
  const sim = new Simulation({ ...data, timeLimit: limit });
  const ev = [...plan].sort((a, b) => a[0] - b[0]);
  const path: P[] = [];
  let i = 0;
  while (sim.state.outcome === 'running') {
    while (i < ev.length && ev[i][0] <= sim.state.tick) { sim.queue(ev[i][1]); i++; }
    sim.step();
    const s = sim.state;
    path.push({ x: s.px, y: s.py, vx: s.vx, vy: s.vy, mode: s.mode, ev: sim.events.map((e) => e.type).join(',') });
  }
  return { path, end: sim.state.endTick, reason: sim.state.failReason };
}

export function baseData(spec: Spec): LevelData {
  const L = spec.layout;
  return {
    start: L.start, ropes: L.ropes ?? [], fans: L.fans ?? [], platforms: L.platforms ?? [],
    bubbles: L.bubbles ?? [], portals: L.portals ?? [], hazards: L.hazards ?? [],
    goal: [-5000, -5000, 1], stars: [],
  };
}

/** Layout plus devices placed on the traced trajectory, in order (each sees the previous ones). */
export function withAuto(spec: Spec): LevelData {
  let data = baseData(spec);
  if (spec.script) return resolveScript(spec.id, data, spec.script).data;
  for (const a of spec.auto ?? []) {
    const t0 = trace(data, spec.plan).path;
    if (a.t >= t0.length) throw new Error(`${spec.id}: auto ${a.kind} at tick ${a.t} but the path ends at ${t0.length}`);
    const p = t0[a.t];
    const x = r1(p.x + (a.dx ?? 0)), y = r1(p.y + (a.dy ?? 0));
    if (a.kind === 'portal') data = { ...data, portals: [...data.portals, [x, y, a.r ?? 18, a.exit![0], a.exit![1]]] };
    else if (a.kind === 'bubble') data = { ...data, bubbles: [...data.bubbles, [x, y, a.r ?? 20]] };
    else if (a.kind === 'platform') {
      const w = a.w ?? 90;
      const py = r1(p.y + BALL_R + 2);
      data = { ...data, platforms: [...data.platforms, [r1(x - w / 2), r1(x + w / 2), py, a.rest ?? 0.8, a.crystal ? 1 : 0]] };
    } else if (a.kind === 'mine') {
      data = { ...data, hazards: [...data.hazards, [x, y, a.r ?? 12, a.mdx ?? 0, a.mdy ?? 0, a.period ?? 0]] };
    }
  }
  return data;
}

/**
 * Script mode: an authored sequence of actions and device placements with timing ranges.
 * Each step is resolved in order on the trajectory of the steps before it; when a range is
 * given, the builder picks (seeded) a tick that keeps the orb alive and in play afterwards.
 */
export type Step =
  | { cut: string; at?: number | [number, number] }
  | { pop: [number, number] }
  | { fan: number; at: number | [number, number] }
  | { put: 'bubble' | 'portal' | 'platform' | 'crystal' | 'mine'; after: number; r?: number; exit?: [number, number]; w?: number; rest?: number; dx?: number; dy?: number; amp?: number; axis?: 'x' | 'y'; k?: number };

export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

export function resolveScript(id: string, data0: LevelData, script: Step[]): { data: LevelData; plan: TimedAction[] } {
  let data = data0;
  const plan: TimedAction[] = [];
  const rand = seeded(id + '/script');
  let ref = 0; // tick of the previous step
  const alive = (d: LevelData, p: TimedAction[], from: number) => {
    const tr = trace(d, p, from + 400);
    return Math.min(240, tr.path.length - from);
  };
  const pick = (lo: number, hi: number, mk: (t: number) => TimedAction) => {
    const cands: { t: number; a: number }[] = [];
    for (let t = Math.max(0, lo); t <= hi; t++) cands.push({ t, a: alive(data, [...plan, mk(t)], t) });
    const best = Math.max(...cands.map((c) => c.a));
    if (best < 30) throw new Error(`${id}: no tick in [${lo},${hi}] keeps the orb in play`);
    const good = cands.filter((c) => c.a >= Math.min(best, 200) * 0.9);
    return good[Math.floor(rand() * good.length)].t;
  };
  for (const st of script) {
    if ('cut' in st) {
      const at = st.at ?? 0;
      const t = typeof at === 'number' ? ref + at : pick(ref + at[0], ref + at[1], (x) => [x, `cut:${st.cut}`]);
      plan.push([t, `cut:${st.cut}`]);
      ref = t;
    } else if ('fan' in st) {
      const t = typeof st.at === 'number' ? ref + st.at : pick(ref + st.at[0], ref + st.at[1], (x) => [x, `fan:${st.fan}`]);
      plan.push([t, `fan:${st.fan}`]);
      ref = t;
    } else if ('pop' in st) {
      const P = trace(data, plan).path;
      const cap = P.findIndex((p, i) => i >= ref && p.ev.includes('bubble'));
      if (cap < 0) throw new Error(`${id}: pop step but the orb never enters a bubble after tick ${ref}`);
      const top = P.findIndex((p, i) => i > cap && (p.mode !== 'bubble' || p.ev.includes('fail')));
      const limit = top < 0 ? P.length - 1 : top - 2;
      const t = pick(cap + st.pop[0], Math.min(cap + st.pop[1], limit), (x) => [x, 'pop']);
      plan.push([t, 'pop']);
      ref = t;
    } else {
      const P = trace(data, plan).path;
      const at = ref + st.after;
      if (at >= P.length) throw new Error(`${id}: put ${st.put} at ${at} but the path ends at ${P.length}`);
      const p = P[at];
      const x = r1(p.x + (st.dx ?? 0)), y = r1(p.y + (st.dy ?? 0));
      if (st.put === 'bubble') data = { ...data, bubbles: [...data.bubbles, [x, y, st.r ?? 20]] };
      else if (st.put === 'portal') data = { ...data, portals: [...data.portals, [x, y, st.r ?? 18, st.exit![0], st.exit![1]]] };
      else if (st.put === 'platform' || st.put === 'crystal') {
        const w = st.w ?? 90;
        data = { ...data, platforms: [...data.platforms, [r1(x - w / 2), r1(x + w / 2), r1(p.y + BALL_R + 2), st.rest ?? 0.8, st.put === 'crystal' ? 1 : 0]] };
      } else {
        // Verified search: the intended path must survive the mine, and mistimed play must not.
        const base = trace(data, plan).path.length;
        const cands: Hazard[] = [];
        const safe: Hazard[] = [];
        const axes: ('x' | 'y')[] = st.axis === 'y' ? ['y', 'x'] : ['x', 'y'];
        const naive: TimedAction[] = plan.map((e, i) => [i, e[1]]);
        for (const dt of [0, 10, -10, 20, -20, 35])
          for (const ax of axes) for (const amp0 of [55, 70, 85]) for (const k of [0, 1, 2, 3]) for (const sg of [1, -1]) {
            const t = at + dt;
            if (t < 10 || t >= P.length) continue;
            const q = P[t];
            const mx = r1(q.x + (st.dx ?? 0)), my = r1(q.y + (st.dy ?? 0));
            if (!inSafe(mx, my, 20)) continue;
            const period = Math.round((4 * t) / (4 * k + 1));
            if (period < 90 || period > 480) continue; // slow, readable sweeps only
            const amp = amp0 * sg;
            const h: Hazard = [mx, my, st.r ?? 11, ax === 'x' ? amp : 0, ax === 'y' ? amp : 0, period];
            const d = { ...data, hazards: [...data.hazards, h] };
            const tr = trace(d, plan);
            if (tr.reason === 'hazard' || tr.path.length < base) continue; // kills the intended path
            const matters = trace(d, naive).reason === 'hazard' || [-22, 22, -30, 30, -40, 40, -55, 55].some((dd) => {
              const alt: TimedAction[] = plan.map((e, i) => (i === plan.length - 1 ? [Math.max(0, e[0] + dd), e[1]] : e));
              return trace(d, alt).reason === 'hazard';
            });
            (matters ? cands : safe).push(h);
          }
        const pool = cands.length ? cands : safe;
        if (!pool.length) throw new Error(`${id}: no safe mine at tick ${at}`);
        data = { ...data, hazards: [...data.hazards, pool[Math.floor(rand() * pool.length)]] };
      }
    }
  }
  return { data, plan };
}
