import { describe, expect, it } from 'vitest';
import { Simulation, replay, DT, GRAVITY, TIMEOUT_TICKS, BUBBLE_SPEED } from '../../src/core/sim.ts';
import type { LevelData } from '../../src/core/types.ts';
import { LEVELS } from '../../src/levels/levels.ts';

const base = (over: Partial<LevelData>): LevelData => ({
  start: [180, 100], ropes: [], fans: [], platforms: [], bubbles: [], portals: [], hazards: [],
  goal: [10000, 10000, 1], stars: [], ...over,
});

function run(sim: Simulation, n: number): void {
  for (let i = 0; i < n && sim.state.outcome === 'running'; i++) sim.step();
}

describe('rules', () => {
  it('rejects cutting a rope that does not exist (and ignores it in replay)', () => {
    const sim = new Simulation(LEVELS[0].data);
    expect(sim.queue('cut:Z')).toBe(false);
    const r = replay(LEVELS[0].data, [[0, 'cut:Z']]);
    expect(r.rejected).toEqual([[0, 'cut:Z']]);
    expect(r.outcome).toBe('fail');
  });

  it('rejects cutting the same rope twice', () => {
    const sim = new Simulation(LEVELS[0].data);
    expect(sim.queue('cut:A')).toBe(true);
    expect(sim.queue('cut:A')).toBe(false);
    sim.step();
    expect(sim.queue('cut:A')).toBe(false);
  });

  it('allows only one cut per step (v0.1)', () => {
    const sim = new Simulation(LEVELS[2].data);
    expect(sim.queue('cut:A')).toBe(true);
    expect(sim.queue('cut:B')).toBe(false);
  });

  it('two ropes hold the orb still; after one cut it swings on the other', () => {
    const lvl = LEVELS[2].data; // O03
    const sim = new Simulation(lvl);
    run(sim, 30);
    expect(sim.state.mode).toBe('held');
    expect([sim.state.px, sim.state.py]).toEqual(lvl.start);
    sim.queue('cut:A');
    sim.step();
    expect(sim.state.mode).toBe('swing');
    // rope length to B stays constant while swinging
    const Lb = Math.hypot(lvl.start[0] - 265, lvl.start[1] - 60);
    run(sim, 20);
    expect(Math.hypot(sim.state.px - 265, sim.state.py - 60)).toBeCloseTo(Lb, 9);
  });

  it('keeps the current velocity when the last rope is cut (no extra impulse)', () => {
    const lvl = LEVELS[3].data; // O04 swinging from the start
    const sim = new Simulation(lvl);
    run(sim, 40);
    const { vx, vy } = sim.state;
    sim.queue('cut:A');
    sim.step();
    expect(sim.state.mode).toBe('free');
    expect(sim.state.vx).toBeCloseTo(vx, 12);
    expect(sim.state.vy).toBeCloseTo(vy + GRAVITY * DT, 12);
  });

  it('free fall uses semi-implicit Euler with g=600, no drag', () => {
    const sim = new Simulation(base({}));
    sim.step();
    expect(sim.state.vy).toBeCloseTo(GRAVITY * DT, 12);
    expect(sim.state.py).toBeCloseTo(100 + GRAVITY * DT * DT, 12);
    expect(sim.state.vx).toBe(0);
  });

  it('platform: one-sided bounce with restitution, x kept', () => {
    const sim = new Simulation(base({ start: [100, 100], platforms: [[50, 150, 200, 0.5]] }));
    let bounced = false;
    for (let i = 0; i < 200 && !bounced; i++) {
      const before = sim.state.vy;
      sim.step();
      if (sim.events.some((e) => e.type === 'bounce')) {
        bounced = true;
        expect(sim.state.py).toBe(190);
        expect(sim.state.vy).toBeCloseTo(-(before + GRAVITY * DT) * 0.5, 9);
        expect(sim.state.px).toBe(100);
      }
    }
    expect(bounced).toBe(true);
  });

  it('platform: no collision when x is outside the range or when moving up', () => {
    const outside = new Simulation(base({ start: [200, 100], platforms: [[50, 150, 200, 0.5]] }));
    run(outside, 120);
    expect(outside.state.mechanicsUsed.has('bounce')).toBe(false);
    const fromBelow = new Simulation(base({ start: [100, 300], platforms: [[50, 150, 200, 0.5]] }));
    fromBelow.state.vy = -400; // moving up through the platform
    run(fromBelow, 40);
    expect(fromBelow.state.mechanicsUsed.has('bounce')).toBe(false);
  });

  it('fan accelerates only while the orb centre is inside its box (checked at step start)', () => {
    const inside = new Simulation(base({ start: [100, 100], fans: [[50, 50, 150, 150, 300, 0]] }));
    inside.step();
    expect(inside.state.vx).toBeCloseTo(300 * DT, 12);
    const outside = new Simulation(base({ start: [100, 100], fans: [[200, 50, 300, 150, 300, 0]] }));
    outside.step();
    expect(outside.state.vx).toBe(0);
  });

  it('fans have no effect while the orb is on a rope', () => {
    const sim = new Simulation(base({ start: [100, 100], ropes: [['A', 100, 50]], fans: [[0, 0, 360, 540, 900, 0]] }));
    run(sim, 30);
    expect(sim.state.px).toBeCloseTo(100, 9);
  });

  it('bubble captures once, rises at 180 u/s, pop keeps (0,-180)', () => {
    const sim = new Simulation(base({ start: [100, 100], bubbles: [[100, 140, 15]] }));
    let captured = -1;
    for (let i = 0; i < 120 && captured < 0; i++) { sim.step(); if (sim.state.mode === 'bubble') captured = sim.state.tick; }
    expect(captured).toBeGreaterThan(0);
    expect(sim.state.vy).toBe(BUBBLE_SPEED);
    const y0 = sim.state.py;
    sim.step();
    expect(sim.state.py).toBeCloseTo(y0 + BUBBLE_SPEED * DT, 12);
    expect(sim.queue('pop')).toBe(true);
    sim.step();
    expect(sim.state.mode).toBe('free');
    expect(sim.state.vy).toBeCloseTo(BUBBLE_SPEED + GRAVITY * DT, 12);
    // falls back through the same bubble: no second capture
    run(sim, 200);
    expect(sim.state.bubbleUsed).toEqual([true]);
    expect(sim.state.mode).toBe('free');
  });

  it('pop is ignored when the orb is not in a bubble', () => {
    const sim = new Simulation(base({}));
    expect(sim.queue('pop')).toBe(false);
  });

  it('portal teleports once with velocity preserved', () => {
    const sim = new Simulation(base({ start: [100, 100], portals: [[100, 150, 12, 250, 60]] }));
    let ported = false;
    for (let i = 0; i < 200 && !ported; i++) {
      sim.step();
      if (sim.events.some((e) => e.type === 'portal')) {
        ported = true;
        expect([sim.state.px, sim.state.py]).toEqual([250, 60]);
        expect(sim.state.vy).toBeGreaterThan(0);
      }
    }
    expect(ported).toBe(true);
    // falling past the entry again (x differs) never re-triggers
    expect(sim.state.portalUsed).toEqual([true]);
  });

  it('hazard: fail when centre distance <= r + 10', () => {
    const r = replay(base({ start: [100, 100], hazards: [[100, 200, 10]] }), []);
    expect([r.outcome, r.failReason]).toEqual(['fail', 'hazard']);
  });

  it('bounds: leaving 10..350 × 10..530 fails', () => {
    const r = replay(base({}), []);
    expect([r.outcome, r.failReason]).toEqual(['fail', 'bounds']);
  });

  it('timeout after 600 steps (ticks 0..599)', () => {
    const r = replay(base({ ropes: [['A', 180, 50]] }), []);
    expect([r.outcome, r.failReason, r.endTick]).toEqual(['fail', 'timeout', TIMEOUT_TICKS - 1]);
  });

  it('stars are collected once and counted', () => {
    const sim = new Simulation(base({ start: [100, 100], stars: [[100, 110, 8]] }));
    sim.step();
    expect(sim.starCount).toBe(1);
    const evs = sim.events.filter((e) => e.type === 'star').length;
    expect(evs).toBe(1);
    sim.step();
    expect(sim.events.filter((e) => e.type === 'star').length).toBe(0);
  });

  it('stars are evaluated before the goal on the winning step', () => {
    const sim = new Simulation(base({ start: [100, 100], goal: [100, 101, 20], stars: [[100, 100, 1]] }));
    sim.step();
    expect(sim.state.outcome).toBe('win');
    expect(sim.starCount).toBe(1);
  });

  it('a round ends once: further steps and inputs do nothing', () => {
    const sim = new Simulation(LEVELS[0].data);
    sim.queue('cut:A');
    run(sim, 1000);
    const snapshot = JSON.stringify({ ...sim.state, mechanicsUsed: [...sim.state.mechanicsUsed] });
    sim.step();
    expect(sim.events).toEqual([]);
    expect(sim.queue('pop')).toBe(false);
    expect(JSON.stringify({ ...sim.state, mechanicsUsed: [...sim.state.mechanicsUsed] })).toBe(snapshot);
  });

  it('reset restores tick, ropes, stars and devices', () => {
    const sim = new Simulation(LEVELS[7].data);
    sim.queue('cut:A');
    run(sim, 150);
    sim.reset();
    expect(sim.state.tick).toBe(0);
    expect(sim.state.ropes).toEqual(['A']);
    expect(sim.state.starsCollected).toEqual([false, false, false]);
    expect(sim.state.bubbleUsed).toEqual([false]);
    expect([sim.state.px, sim.state.py]).toEqual(LEVELS[7].data.start);
  });

  it('is deterministic: identical inputs give bit-identical traces', () => {
    for (const lvl of LEVELS) {
      const a = new Simulation(lvl.data), b = new Simulation(lvl.data);
      const ev = new Map(lvl.solution.map(([t, x]) => [t, x]));
      for (let i = 0; i < 700; i++) {
        for (const s of [a, b]) { const x = ev.get(s.state.tick); if (x) s.queue(x); s.step(); }
        expect(a.state.px).toBe(b.state.px);
        expect(a.state.py).toBe(b.state.py);
      }
    }
  });
});
