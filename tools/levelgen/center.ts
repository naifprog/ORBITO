/**
 * Re-centre reference solutions: each timed action (and the actions after it, which a player
 * times relative to it) is moved to the middle of its 3★ window, so the reference — and the
 * free hint built on it — sits in the fairest spot, not on the edge of a window.
 * `node tools/levelgen/center.ts` rewrites src/levels/catalog.ts in place (re-analysed).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { LevelData, TimedAction } from '../../src/core/types.ts';
import { analyze } from '../../src/levels/analysis.ts';
import type { CatalogEntry } from '../../src/levels/catalog-types.ts';

export function centerSolution(level: LevelData, solution: TimedAction[]): TimedAction[] {
  let sol = solution;
  let changed = false;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (let k = 0; k < sol.length; k++) {
      const w = analyze(level, sol).windows[k];
      if (!w.timed || !w.three) continue;
      const m = Math.round((w.three[0] + w.three[1]) / 2);
      if (!m) continue;
      const next = sol.map((e, j): TimedAction => (j >= k ? [e[0] + m, e[1]] : e));
      const a = analyze(level, next);
      if (a.stars === 3 && next.every((e) => e[0] >= 0)) { sol = next; moved = changed = true; }
    }
    if (!moved) break;
  }
  return changed ? sol : solution;
}

export function recenterEntry(e: CatalogEntry): CatalogEntry {
  const solution = centerSolution(e.data, e.solution);
  if (JSON.stringify(solution) === JSON.stringify(e.solution)) return e;
  const a = analyze(e.data, solution);
  return {
    ...e, solution,
    expect: { winTick: a.winTick, stars: 3 },
    difficulty: {
      score: a.score,
      tightest3: Number.isFinite(a.tightest3) ? a.tightest3 : null,
      tightestWin: Number.isFinite(a.tightestWin) ? a.tightestWin : null,
      mechanics: a.mechanics, orderTrap: a.orderTrap, naiveFails: a.naiveFails, decoys: a.decoys,
    },
  };
}

if (process.argv[1]?.endsWith('center.ts')) {
  const { CATALOG } = await import('../../src/levels/catalog.ts');
  const path = 'src/levels/catalog.ts';
  const out = CATALOG.map((e) => {
    const r = recenterEntry(e);
    if (r !== e) console.log(`${e.id}: ${JSON.stringify(e.solution)} -> ${JSON.stringify(r.solution)}  score ${e.difficulty.score.toFixed(2)} -> ${r.difficulty.score.toFixed(2)}`);
    return r;
  });
  const src = readFileSync(path, 'utf8');
  const head = src.slice(0, src.indexOf('export const CATALOG'));
  writeFileSync(path, `${head}export const CATALOG: CatalogEntry[] = [\n${out.map((e) => `  ${JSON.stringify(e)},`).join('\n')}\n];\n`);
}
