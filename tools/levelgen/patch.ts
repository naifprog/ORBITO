/**
 * Targeted level repair (v0.3). Rebuilds only the given campaign slots and keeps every other level
 * byte-for-byte, under stricter rules than the v0.2 build:
 *  - no shortcut: fewer actions than the reference must never earn 3★ (analysis.findShortcut);
 *  - fairness floors on the narrowest timing windows (regular ≥ 16 / 12 ticks, challenge ≥ 13 / 10);
 *  - a regular level stays near its old difficulty and clearly below its challenge level;
 *  - a challenge level stays ≥ 1.25× and ≥ +1.0 above its siblings; #100 must be the hardest level.
 *
 *   node tools/levelgen/patch.ts --slots 22,24 --out /tmp/p1.json     build (one process per batch)
 *   node tools/levelgen/patch.ts --apply /tmp/p1.json /tmp/p2.json    verify every rule, then write the catalog
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { CATALOG } from '../../src/levels/catalog.ts';
import type { CatalogEntry } from '../../src/levels/catalog-types.ts';
import { analyze, findShortcut } from '../../src/levels/analysis.ts';
import { replay } from '../../src/core/sim.ts';
import { SPECS } from './specs.ts';
import { buildOne, generate, STRICT, windows, mechsOfSpec, PALETTE, KEY, type Built } from './build.ts';
import { GROUP } from './curve.ts';
import type { Mech } from './gen.ts';

export const FLOOR_REGULAR: [number, number] = [16, 12];
export const FLOOR_BOSS: [number, number] = [13, 10];
const floors = (g: number, boss: boolean): [number, number] => {
  const [w, t] = windows(g);
  const [fw, ft] = boss ? FLOOR_BOSS : FLOOR_REGULAR;
  return [Math.max(w, fw), Math.max(t, ft)];
};

function toEntry(b: Built, cur: CatalogEntry): CatalogEntry {
  const a = b.analysis;
  return {
    id: cur.id, n: cur.n, rev: (cur.rev ?? 1) + 1, name: cur.name, boss: cur.boss, intro: cur.intro,
    data: b.data, solution: b.solution, expect: { winTick: a.winTick, stars: 3 },
    difficulty: {
      score: a.score, tightest3: Number.isFinite(a.tightest3) ? a.tightest3 : null, tightestWin: Number.isFinite(a.tightestWin) ? a.tightestWin : null,
      mechanics: a.mechanics, orderTrap: a.orderTrap, naiveFails: a.naiveFails, decoys: a.decoys,
    },
  };
}

/** --range n:min:max overrides the score band of a slot (used to keep group means rising after a batch). */
const RANGE: Record<number, [number, number]> = {};
/** --seed-offset k: try other generator seeds (parallel workers on the same slot) */
let SEED_OFFSET = 0;

function rebuild(n: number): CatalogEntry {
  const idx = n - 1, cur = CATALOG[idx], g = Math.floor(idx / GROUP);
  const sib = CATALOG.slice(g * GROUP, g * GROUP + GROUP);
  const bossScore = sib[GROUP - 1].difficulty.score;
  const others = Math.max(...sib.slice(0, -1).map((l) => l.difficulty.score));
  let target: number, max: number, min: number;
  const finale = n === 100;
  if (cur.boss) {
    min = Math.max(1.25 * others, others + 1.0) + 0.05;
    if (finale) min = Math.max(min, Math.max(...CATALOG.slice(0, 99).map((l) => l.difficulty.score)) + 1.0);
    target = Math.max(cur.difficulty.score, min + 0.3);
    max = Infinity;
  } else {
    max = Math.min(bossScore / 1.25, bossScore - 1.0) - 0.05;
    target = Math.min(cur.difficulty.score, max - 0.3);
    min = target - Math.max(0.7, 0.1 * target);
  }
  const o = RANGE[n];
  if (o) { [min, max] = o; target = (min + Math.min(max, min + 1.5)) / 2; }
  const sector = Math.floor(idx / 10);
  const spec = SPECS[idx];
  const ok = (b: Built | null): boolean => !!b && b.analysis.score <= max && b.analysis.score >= min && !findShortcut(b.data, b.solution);
  // 1. the authored design, if it has one, under the strict rules
  if (spec && !spec.fixed) {
    [spec.minWindow, spec.min3] = floors(g, cur.boss);
    try { const b = buildOne(spec, idx); if (ok(b)) { console.error(`#${n} authored ${b.analysis.score}`); return toEntry(b, cur); } } catch { /* fall through */ }
  }
  // 2. generated designs from the sector palette (the finale uses every mechanic)
  const mechs: Mech[] = finale ? ['fan', 'switch', 'bubble', 'portal', 'platform', 'crystal', 'mine', 'hazard']
    : [...new Set([...(spec ? mechsOfSpec(spec) : []), ...PALETTE[sector]])];
  const require: Mech[] = finale ? ['switch', 'bubble', 'crystal', 'mine'] : KEY[sector] && mechs.includes(KEY[sector]!) ? [KEY[sector]!] : [];
  for (let attempt = 1; attempt <= 6; attempt++) {
    const b = generate(idx, cur.id, cur.name, mechs, cur.boss, target + (cur.boss || o ? (attempt - 1) * 0.5 : 0), max, cur.data.ropes.length, require, attempt + 10 + SEED_OFFSET);
    if (b && ok(b)) { console.error(`#${n} generated (attempt ${attempt}) ${b.analysis.score}`); return toEntry(b, cur); }
    console.error(`#${n} attempt ${attempt}: ${b ? `score ${b.analysis.score} (need ${min.toFixed(2)}–${max.toFixed(2)})` : 'no design'}`);
  }
  throw new Error(`#${n}: no design met the rules`);
}

function verify(cat: CatalogEntry[]): string[] {
  const errs: string[] = [];
  let prev = 0;
  for (let g = 0; g < cat.length / GROUP; g++) {
    const grp = cat.slice(g * GROUP, g * GROUP + GROUP);
    const mean = grp.reduce((s, l) => s + l.difficulty.score, 0) / GROUP;
    const o = Math.max(...grp.slice(0, -1).map((l) => l.difficulty.score)), b = grp[GROUP - 1].difficulty.score;
    if (!(mean > prev)) errs.push(`group ${g + 1}: mean ${mean.toFixed(2)} not above ${prev.toFixed(2)}`);
    if (!(b >= Math.max(1.25 * o, o + 1.0))) errs.push(`group ${g + 1}: challenge ${b} not clearly above ${o}`);
    prev = mean;
  }
  const top = Math.max(...cat.slice(0, 99).map((l) => l.difficulty.score));
  if (!(cat[99].difficulty.score > top)) errs.push(`#100 (${cat[99].difficulty.score}) is not the hardest (${top})`);
  for (const l of cat) {
    const r = replay(l.data, l.solution);
    if (r.outcome !== 'win' || r.stars !== 3) errs.push(`${l.id}: reference does not win 3★`);
  }
  return errs;
}

function write(cat: CatalogEntry[]): void {
  writeFileSync('src/levels/catalog.ts', `/* AUTO-GENERATED by tools/levelgen/build.ts from tools/levelgen/specs.ts, then repaired by tools/levelgen/patch.ts — do not edit by hand. */
import type { CatalogEntry } from './catalog-types.ts';

export const CATALOG: CatalogEntry[] = [
${cat.map((e) => `  ${JSON.stringify(e)},`).join('\n')}
];
`);
}

const args = process.argv.slice(2);
if (args[0] === '--slots') {
  STRICT.noShortcut = true;
  STRICT.floors = floors;
  const slots = args[1].split(',').map(Number);
  const so = args.indexOf('--seed-offset');
  if (so > 0) SEED_OFFSET = Number(args[so + 1]);
  for (let i = 0; i < args.length; i++) if (args[i] === '--range') { const [n, lo, hi] = args[i + 1].split(':').map(Number); RANGE[n] = [lo, hi]; }
  const out = args[args.indexOf('--out') + 1];
  const res: CatalogEntry[] = [];
  for (const n of slots) {
    try { res.push(rebuild(n)); } catch (e) { console.error((e as Error).message); }
    writeFileSync(out, JSON.stringify(res));
  }
} else if (args[0] === '--apply') {
  const cat = CATALOG.map((e) => ({ ...e }));
  for (const f of args.slice(1)) for (const e of JSON.parse(readFileSync(f, 'utf8')) as CatalogEntry[]) cat[e.n - 1] = e;
  const errs = verify(cat);
  if (errs.length) { console.error(errs.join('\n')); console.error('catalog NOT written'); process.exitCode = 1; }
  else { write(cat); console.log('catalog written'); }
  void analyze;
}
