/**
 * Level builder (design tool). `npm run levels:build [ids or numbers, comma separated]`
 *
 * For every authored spec in specs.ts:
 *  1. apply the layout and the devices placed on the traced trajectory (lib.withAuto);
 *  2. simulate the intended plan and place the reactor on the trajectory after the last
 *     action — the flight distance (where on the path) and the reactor size are tuning knobs;
 *  3. optionally add "guard" hazards beside the path and "trap" mines on the path of the
 *     obvious move (everything as fast as possible);
 *  4. place stars on the trajectory (seeded, deterministic);
 *  5. keep only candidates that win with 3★, use every action, have no timing window below
 *     `minWindow` ticks (never luck), and fail when the player does nothing;
 *  6. among those, keep the one whose measured difficulty is closest to the level's target
 *     on the curve (tools/levelgen/curve.ts);
 *  7. write src/levels/catalog.ts. Deterministic: two runs produce the same file.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { replay, BALL_R } from '../../src/core/sim.ts';
import type { Hazard, LevelData, TimedAction } from '../../src/core/types.ts';
import { analyze, findShortcut, type Analysis } from '../../src/levels/analysis.ts';
import { SPECS, type Spec } from './specs.ts';
import { GROUP, targetScore } from './curve.ts';
import { genSpec, type GenOpts, type Mech } from './gen.ts';
import { LATE_NAMES } from './names.ts';
import { inSafe, planOf, r1, trace, withAuto, type P } from './lib.ts';
import { centerSolution } from './center.ts';

function rng(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

export interface Built { spec: Spec; data: LevelData; solution: TimedAction[]; analysis: Analysis; target: number }

/**
 * v0.3 quality rules, used by tools/levelgen/patch.ts: reject designs where fewer actions than the
 * reference earn 3★ (a pointless control). Off for a plain rebuild so v0.2 output stays reproducible.
 */
export const STRICT = { noShortcut: false, floors: null as null | ((g: number, boss: boolean) => [win: number, three: number]) };

function goalCandidates(spec: Spec, P: P[], lastAct: number, data: LevelData): number[] {
  const after = lastAct + 10;
  const end = Math.min(P.length - 1, spec.goalBy ?? 2000);
  const okGoal = (t: number) => {
    const p = P[t];
    if (!inSafe(p.x, p.y, 32)) return false;
    for (let k = 0; k <= lastAct + 1 && k < P.length; k++) if (Math.hypot(P[k].x - p.x, P[k].y - p.y) < 46) return false;
    if (Math.hypot(spec.layout.start[0] - p.x, spec.layout.start[1] - p.y) < 60) return false;
    for (const r of data.ropes) if (Math.hypot(r[1] - p.x, r[2] - p.y) < 40) return false;
    for (const h of data.hazards) if (Math.hypot(h[0] - p.x, h[1] - p.y) < h[2] + (h[5] ? Math.hypot(h[3] ?? 0, h[4] ?? 0) : 0) + 36) return false;
    for (const q of data.portals) if (Math.hypot(q[3] - p.x, q[4] - p.y) < 40 || Math.hypot(q[0] - p.x, q[1] - p.y) < 40) return false;
    return true;
  };
  const fr = spec.goal !== undefined ? [spec.goal] : [0.25, 0.45, 0.65, 0.85];
  const out: number[] = [];
  for (const f of fr) {
    const g = Math.round(after + f * (end - after));
    for (let d = 0; d < P.length; d++) {
      const hit = [g - d, g + d].find((t) => t > after && t <= end && okGoal(t));
      if (hit !== undefined) { if (!out.includes(hit)) out.push(hit); break; }
    }
  }
  return out;
}

export function buildOne(spec: Spec, index: number): Built {
  const target = targetScore(index, !!spec.boss);
  if (spec.fixed) {
    return { spec, data: spec.fixed.data, solution: spec.fixed.solution, analysis: analyze(spec.fixed.data, spec.fixed.solution), target };
  }
  const plan = planOf(spec);
  const lastAct = Math.max(0, ...plan.map((e) => e[0]));
  const base = withAuto(spec);
  const tr = trace(base, plan);
  const P = tr.path;
  if (P.length < lastAct + 20) throw new Error(`${spec.id}: trajectory ends at ${tr.end} (${tr.reason}) before/just after the last action ${lastAct}`);
  const gts = goalCandidates(spec, P, lastAct, base);
  if (!gts.length) throw new Error(`${spec.id}: no valid reactor position on the trajectory (path ${P.length} ticks, ${tr.reason})`);

  const rand = rng(spec.id);
  const radii = spec.goalR ?? [16, 18, 20, 22, 24, 26, 28, 30];
  let best: { d: LevelData; a: Analysis; err: number; sol: TimedAction[] } | null = null;
  const reasons = new Map<string, number>();
  const why = (r: string) => reasons.set(r, (reasons.get(r) ?? 0) + 1);

  for (const gT of gts) {
    const gx = r1(P[gT].x), gy = r1(P[gT].y);
    const firstEntry = (gr: number) => P.findIndex((p) => Math.hypot(p.x - gx, p.y - gy) < gr);
    const winT = firstEntry(20) < 0 ? gT : firstEntry(20);

    const hazards: Hazard[] = [...base.hazards];
    const clear = (x: number, y: number, r: number, margin: number) => {
      for (let k = 0; k <= winT && k < P.length; k++) if (Math.hypot(P[k].x - x, P[k].y - y) < r + BALL_R + margin) return false;
      return Math.hypot(gx - x, gy - y) > r + 40 && inSafe(x, y, r + 4) && !hazards.some((h) => Math.hypot(h[0] - x, h[1] - y) < h[2] + r + 20);
    };
    for (const [f, side, gap, r] of spec.guards ?? []) {
      const p = P[Math.max(1, Math.min(winT - 1, Math.round(f * winT)))];
      const sp = Math.hypot(p.vx, p.vy) || 1;
      const off = gap + r + BALL_R;
      const hx = r1(p.x + side * (-p.vy / sp) * off), hy = r1(p.y + side * (p.vx / sp) * off);
      if (clear(hx, hy, r, gap * 0.6)) hazards.push([hx, hy, r]);
    }
    if (spec.traps) {
      const naive: TimedAction[] = plan.map((e, i) => [i, e[1]]);
      const nt = trace({ ...base, hazards, goal: [gx, gy, 20] }, naive, 900).path;
      let placed = 0;
      for (let t = 24; t < nt.length && placed < spec.traps; t += 3) {
        const p = nt[t];
        if (!clear(p.x, p.y, 13, 14)) continue;
        hazards.push([r1(p.x), r1(p.y), 13]);
        placed++;
        t += 36;
      }
    }
    const data: LevelData = { ...base, hazards };

    const starAt = (t: number, o: number): [number, number, number] => {
      const p = P[t];
      const sp = Math.hypot(p.vx, p.vy) || 1;
      return [r1(p.x + (-p.vy / sp) * o), r1(p.y + (p.vx / sp) * o), 8];
    };
    const starOk = (st: [number, number, number][], gr: number) => {
      for (let i = 0; i < st.length; i++) {
        const [x, y] = st[i];
        if (!inSafe(x, y, 14)) return false;
        if (Math.hypot(x - gx, y - gy) < gr + 22) return false;
        if (Math.hypot(x - spec.layout.start[0], y - spec.layout.start[1]) < 24) return false;
        if (hazards.some((h) => !h[5] && Math.hypot(h[0] - x, h[1] - y) < h[2] + 16)) return false;
        if (data.ropes.some((r) => Math.hypot(r[1] - x, r[2] - y) < 22)) return false;
        for (let j = 0; j < i; j++) if (Math.hypot(x - st[j][0], y - st[j][1]) < 32) return false;
      }
      return true;
    };
    const finalize = (stars: [number, number, number][], gr: number) => {
      const d: LevelData = { ...data, goal: [gx, gy, gr], stars };
      const res = replay({ ...d, timeLimit: 2400 }, plan);
      if (res.outcome !== 'win') { why(`no win (${res.failReason ?? res.outcome})`); return null; }
      if (res.stars !== 3) { why('stars missed'); return null; }
      if (res.rejected.length) { why('won before the last action'); return null; }
      d.timeLimit = Math.max(600, Math.ceil((res.endTick + 360) / 60) * 60);
      return d;
    };
    const consider = (d: LevelData) => {
      const a0 = analyze(d, plan);
      // Only plausible candidates pay for re-centring (the measured difficulty is the centred one).
      if (best && Math.abs(a0.score - target) > best.err + 3) { why('far from target'); return; }
      const sol = centerSolution(d, plan);
      const a = sol === plan ? a0 : analyze(d, sol);
      if (replay(d, sol).rejected.length) { why('won before the last action'); return; }
      if (a.tightestWin < (spec.minWindow ?? 12) || a.tightest3 < (spec.min3 ?? 8)) { why('window too tight'); if (process.env.LG_DEBUG) console.log('tight', a.windows.map((w) => `${w.action}:${w.win ? w.win[1] - w.win[0] + 1 : 0}/${w.three ? w.three[1] - w.three[0] + 1 : 0}${w.timed ? '' : '~'}`).join(' ')); return; }
      if (replay(d, []).outcome === 'win') { why('wins idle'); return; }
      const err = Math.abs(a.score - target);
      if (best && err >= best.err - 1e-9) return;
      if (STRICT.noShortcut && findShortcut(d, sol)) { why('shortcut'); return; }
      best = { d, a, err, sol };
    };

    if (spec.stars) {
      const gr = radii[Math.floor(radii.length / 2)];
      const st = spec.stars.map(([t, o = 0]) => starAt(Math.min(t, Math.max(5, winT - 3)), o));
      const d = finalize(st, gr);
      if (d) consider(d);
      continue;
    }
    const tries = spec.tries ?? 14;
    let made = 0;
    for (let k = 0; k < tries * 8 && made < tries; k++) {
      const gr = radii[Math.floor(rand() * radii.length)];
      const e = firstEntry(gr);
      const hi = (e < 0 ? winT : e) - 3;
      const sx = spec.layout.start[0], sy = spec.layout.start[1];
      const valid: number[] = [];
      for (let t = 4; t <= hi; t++) if (Math.hypot(P[t].x - sx, P[t].y - sy) >= 24) valid.push(t);
      if (valid.length < 12) { why('path too short for stars'); continue; }
      const ts = [0, 1, 2].map((j) => valid[Math.floor(((j + rand()) / 3) * valid.length)]);
      const off = [0, 1, 2].map(() => (rand() < 0.5 ? 0 : (rand() < 0.5 ? -1 : 1) * (3 + Math.floor(rand() * 7))));
      const st = ts.map((t, j) => starAt(t, off[j]));
      if (!starOk(st, gr)) { why('star layout'); continue; }
      const d = finalize(st, gr);
      if (!d) continue;
      made++;
      consider(d);
    }
  }
  if (!best) throw new Error(`${spec.id}: no candidate passed (${[...reasons].map(([k, v]) => `${k}×${v}`).join(', ')})`);
  const b = best as { d: LevelData; a: Analysis; sol: TimedAction[] };
  return { spec, data: b.d, solution: b.sol, analysis: b.a, target };
}

function line(b: Built, i: number): string {
  const a = b.analysis;
  return `${String(i + 1).padStart(3)} ${b.spec.id} ${b.spec.boss ? 'BOSS' : '    '} score ${a.score.toFixed(2).padStart(5)} target ${b.target.toFixed(2).padStart(5)} win@${a.winTick} r=${b.data.goal[2]} t3=${a.tightest3} tw=${a.tightestWin} ${a.mechanics.join(',')}${a.orderTrap ? ' ORDER' : ''}${a.naiveFails ? ' NAIVE' : ''}${a.decoys ? ` DECOY${a.decoys}` : ''}`;
}

/** Palettes for generated designs, per sector (0-based). Sectors 1–5 are mostly authored. */
export const PALETTE: Mech[][] = [
  ['fan', 'platform', 'portal', 'hazard'],
  ['fan', 'bubble', 'platform', 'portal'],
  ['fan', 'switch', 'bubble', 'platform'],
  ['fan', 'crystal', 'platform', 'bubble', 'switch'],
  ['fan', 'mine', 'bubble', 'crystal', 'switch'],
  ['portal', 'bubble', 'fan', 'platform', 'hazard'],
  ['fan', 'switch', 'mine', 'hazard', 'bubble', 'platform'],
  ['bubble', 'crystal', 'portal', 'switch', 'mine', 'fan'],
  ['fan', 'switch', 'bubble', 'portal', 'platform', 'crystal', 'mine', 'hazard'],
  ['fan', 'switch', 'bubble', 'portal', 'platform', 'crystal', 'mine', 'hazard'],
];

export function mechsOfSpec(s: Spec): Mech[] {
  const m = new Set<Mech>();
  for (const f of s.layout.fans ?? []) m.add((f[6] ?? 0) > 0 ? 'switch' : 'fan');
  for (const st of s.script ?? []) if ('put' in st) m.add(st.put); else if ('fan' in st) m.add('switch');
  for (const a of s.auto ?? []) m.add(a.kind === 'platform' ? (a.crystal ? 'crystal' : 'platform') : a.kind);
  if (s.guards?.length) m.add('hazard');
  if (!m.size) m.add('fan');
  return [...m];
}

function genOpts(g: number, mechs: Mech[], boss: boolean, ropes?: number, require: Mech[] = []): GenOpts {
  const d = Math.max(1, Math.floor(g / 4)) + (boss ? 2 : 0);
  const r = ropes ?? Math.min(3, 1 + Math.floor(g / 6));
  return { mechs, require, devices: [d, d + 1], ropes: [Math.max(1, r - 1), r], timedCuts: Math.min(0.95, 0.35 + g * 0.04), traps: g >= 12 ? 1 : undefined };
}

const tol = (t: number) => Math.max(0.7, 0.1 * t);
/** Fairness floor per group: the narrowest timing window (ticks at 120 Hz) to win / to earn 3★. */
export const windows = (g: number): [win: number, three: number] => (g < 4 ? [30, 20] : g < 8 ? [24, 16] : g < 14 ? [20, 13] : [16, 11]);
/** The mechanic each sector is about: generated levels there always use it. */
export const KEY: (Mech | null)[] = [null, 'fan', 'switch', 'crystal', 'mine', 'portal', 'switch', 'bubble', 'mine', null];

/** Best generated design for a slot: closest to `target` (never below `min`). */
export function generate(slot: number, id: string, name: [string, string], mechs: Mech[], boss: boolean, target: number, max: number, ropes?: number, require: Mech[] = [], attempt = 0): Built | null {
  const g = Math.floor(slot / GROUP);
  let best: Built | null = null;
  const errOf = (b: Built) => Math.abs(b.analysis.score - target) + (b.analysis.score > max ? 100 : 0);
  for (let k = 0; k < (boss ? 220 : 140); k++) {
    const spec = genSpec(id, name, attempt ? `${id}/r${attempt}/${k}` : `${id}/${k}`, genOpts(g, mechs, boss, ropes, require), boss);
    [spec.minWindow, spec.min3] = STRICT.floors ? STRICT.floors(g, boss) : windows(g);
    try {
      const b = buildOne(spec, slot);
      if (!best || errOf(b) < errOf(best)) best = b;
      if (errOf(best) < 0.3) break;
    } catch { /* design rejected by the builder: try the next seed */ }
  }
  return best && best.analysis.score <= max ? best : null;
}

interface GroupResult { g: number; built: Built[]; lines: string[]; failed: number }

export function buildGroup(g: number, attempt = 0, minMean = 0): GroupResult {
  const lines: string[] = [];
  let failed = 0;
  const pick = (slot: number, boss: boolean, target: number, max: number): { b: Built | null; note: string } => {
    const spec = SPECS[slot];
    let note = '';
    if (spec) {
      try {
        if (!spec.fixed) [spec.minWindow, spec.min3] = windows(g);
        const a = buildOne(spec, slot);
        const sc = a.analysis.score;
        // Originals are kept verbatim; a mechanic's introduction stays the authored teaching level.
        const ok = spec.fixed || (sc <= max && (boss ? sc >= target - tol(target) : spec.intro ? true : Math.abs(sc - target) <= tol(target)));
        if (ok) return { b: a, note };
        note = `authored ${sc.toFixed(2)} off-curve`;
      } catch (e) { note = (e as Error).message.slice(0, 60); }
    }
    const id = spec?.id ?? `L${String(slot + 1).padStart(3, '0')}`;
    const name = spec?.name ?? LATE_NAMES[slot - 50];
    const sector = Math.floor(slot / 10);
    // A repair widens an authored slot to its whole sector palette so it can reach a harder target.
    const mechs = spec && !attempt ? mechsOfSpec(spec) : [...new Set([...(spec ? mechsOfSpec(spec) : []), ...PALETTE[sector]])];
    const key = KEY[sector];
    const require = key && mechs.includes(key) ? [key] : [];
    const b = generate(slot, id, name, mechs, boss, target, max, spec?.layout.ropes?.length, require, attempt);
    if (b) { b.spec.intro = spec?.intro; note = `generated${note ? ` (${note})` : ''}`; }
    return { b, note };
  };
  // The challenge level first: as close to its target as the generator fairly reaches...
  const bossSlot = g * GROUP + GROUP - 1;
  const boss = pick(bossSlot, true, targetScore(bossSlot, true) + attempt, Infinity);
  const bs = boss.b?.analysis.score ?? 0;
  // ...then its four siblings, all clearly easier than it.
  const cap = boss.b ? Math.min(bs / 1.25, bs - 1.0) - 0.05 : Infinity;
  const group: Built[] = [];
  for (let p = 0; p < GROUP - 1; p++) {
    const slot = g * GROUP + p;
    // A repair attempt raises the siblings just enough to keep the group above the previous one.
    const sum = group.reduce((a, b) => a + b.analysis.score, 0);
    const need = minMean ? (GROUP * (minMean + 0.2) - bs - sum) / (GROUP - 1 - p) : 0;
    const target = Math.min(Math.max(targetScore(slot, false), need), cap - 0.3);
    const r = pick(slot, false, target, cap);
    if (!r.b) { failed++; lines.push(`${String(slot + 1).padStart(3)} ERROR ${r.note || 'no design reached the target'}`); continue; }
    group.push(r.b);
    lines.push(line(r.b, slot) + (r.note ? `  [${r.note}]` : ''));
  }
  if (!boss.b) { failed++; lines.push(`${String(bossSlot + 1).padStart(3)} ERROR ${boss.note || 'no design'}`); }
  else { group.push(boss.b); lines.push(line(boss.b, bossSlot) + (boss.note ? `  [${boss.note}]` : '')); }
  return { g, built: group, lines, failed };
}

const PARTS = 4;
const partFile = (i: number) => `tools/levelgen/.part-${i}.json`;

async function main(): Promise<void> {
  const arg = process.argv[2];
  if (arg === '--part') {
    const i = Number(process.argv[3]);
    const res: GroupResult[] = [];
    for (let g = i; g < 100 / GROUP; g += PARTS) res.push(buildGroup(g));
    writeFileSync(partFile(i), JSON.stringify(res));
    return;
  }
  if (arg !== '--merge') {
    const { spawn } = await import('node:child_process');
    await Promise.all(Array.from({ length: PARTS }, (_, i) => new Promise<void>((done, fail) => {
      const ch = spawn(process.execPath, [process.argv[1], '--part', String(i)], { stdio: ['ignore', 'inherit', 'ignore'] });
      ch.on('exit', (code) => (code === 0 ? done() : fail(new Error(`part ${i} exited with ${code}`))));
    })));
  }
  const groups: GroupResult[] = [];
  for (let i = 0; i < PARTS; i++) groups.push(...(JSON.parse(readFileSync(partFile(i), 'utf8')) as GroupResult[]));
  groups.sort((a, b) => a.g - b.g);
  // Parts built before re-centring existed are re-centred here (idempotent for newer parts).
  for (const gr of groups) for (const b of gr.built) {
    if (b.spec.fixed) continue;
    const sol = centerSolution(b.data, b.solution);
    if (sol === b.solution) continue;
    b.solution = sol;
    b.analysis = analyze(b.data, sol);
    const i = gr.lines.findIndex((l) => l.includes(` ${b.spec.id} `));
    if (i >= 0) gr.lines[i] = gr.lines[i].replace(/score +[\d.]+/, `score ${b.analysis.score.toFixed(2).padStart(5)}`) + '  [re-centred]';
  }
  const out: Built[] = [];
  let failed = 0;
  let prevMean = 0;
  const repaired = new Map<number, GroupResult>();
  const verdict = (gr: GroupResult) => {
    const mean = gr.built.reduce((s, b) => s + b.analysis.score, 0) / Math.max(1, gr.built.length);
    const boss = gr.built[gr.built.length - 1];
    const others = Math.max(...gr.built.slice(0, -1).map((b) => b.analysis.score));
    const bossOk = !!boss?.spec.boss && boss.analysis.score >= Math.max(1.25 * others, others + 1.0);
    return { mean, bossOk, ok: !gr.failed && gr.built.length === GROUP && bossOk && mean > prevMean };
  };
  for (let gr of groups) {
    let v = verdict(gr);
    // Repair: rebuild a failing group with fresh seeds, a harder challenge level and siblings
    // raised just enough to keep the curve rising (deterministic: same inputs, same result).
    for (let attempt = 1; !v.ok && attempt <= 4; attempt++) {
      console.error(`group ${gr.g + 1}: repair attempt ${attempt}`);
      const again = buildGroup(gr.g, attempt, prevMean);
      const v2 = verdict(again);
      console.error(`  mean ${v2.mean.toFixed(2)} boss ${v2.bossOk} failed ${again.failed}`);
      if (v2.ok || (!gr.failed && !again.failed && v2.mean > v.mean) || (gr.failed > again.failed)) { gr = again; v = v2; repaired.set(gr.g, gr); }
    }
    for (const l of gr.lines) console.log(l);
    failed += gr.failed;
    out.push(...gr.built);
    console.log(`   group ${gr.g + 1}: mean ${v.mean.toFixed(2)}${v.mean <= prevMean ? '  ✗ NOT ABOVE PREVIOUS' : ''}${v.bossOk ? '' : '  ✗ BOSS NOT CLEARLY HARDER'}`);
    if (v.mean <= prevMean || !v.bossOk) failed++;
    prevMean = v.mean;
  }
  // Keep repaired groups so a later --merge does not redo them.
  if (repaired.size) for (let i = 0; i < PARTS; i++) {
    const res = (JSON.parse(readFileSync(partFile(i), 'utf8')) as GroupResult[]).map((x) => repaired.get(x.g) ?? x);
    writeFileSync(partFile(i), JSON.stringify(res));
  }
  if (out.length !== 100) failed++;
  if (failed) { console.error(`\n${failed} problem(s) — catalog not written`); process.exitCode = 1; }
  else writeCatalog(out);
}

function writeCatalog(all: Built[]): void {
  const lines = all.map((b, i) => {
    const a = b.analysis;
    const entry = {
      id: b.spec.id, n: i + 1, name: b.spec.name, boss: !!b.spec.boss, intro: b.spec.intro ?? null,
      data: b.data, solution: b.solution,
      expect: { winTick: a.winTick, stars: 3 },
      difficulty: {
        score: a.score,
        tightest3: Number.isFinite(a.tightest3) ? a.tightest3 : null,
        tightestWin: Number.isFinite(a.tightestWin) ? a.tightestWin : null,
        mechanics: a.mechanics, orderTrap: a.orderTrap, naiveFails: a.naiveFails, decoys: a.decoys,
      },
    };
    return `  ${JSON.stringify(entry)},`;
  });
  writeFileSync('src/levels/catalog.ts', `/* AUTO-GENERATED by tools/levelgen/build.ts from tools/levelgen/specs.ts — do not edit by hand. */
import type { CatalogEntry } from './catalog-types.ts';

export const CATALOG: CatalogEntry[] = [
${lines.join('\n')}
];
`);
  console.log(`\nwrote src/levels/catalog.ts (${all.length} levels)`);
}

if (process.argv[1]?.endsWith('build.ts')) void main();
