/**
 * Target difficulty curve (measured score from src/levels/analysis.ts), fitted to the
 * measurement's real scale: untimed levels ≈1–2.6, one gentle timed action ≈3.5–4.5, every
 * extra precise action ≈+2–3. 20 groups of 5: each group is harder on average than the
 * previous one and contains one challenge ("boss") level clearly harder than its siblings.
 */
export const GROUP = 5;
const BASE = [1.3, 1.8, 2.6, 3.5, 4.3, 5.0, 5.7, 6.4, 7.1, 7.8, 8.5, 9.2, 9.9, 10.6, 11.3, 12.0, 12.7, 13.4, 14.1, 14.8];

export function regularTarget(group: number, pos: number): number {
  return BASE[Math.min(group, BASE.length - 1)] + (pos - 1.5) * 0.2;
}

export function bossTarget(group: number): number {
  return BASE[Math.min(group, BASE.length - 1)] * 1.3 + 2.6;
}

export function targetScore(index: number, boss: boolean): number {
  const g = Math.floor(index / GROUP);
  return boss ? bossTarget(g) : regularTarget(g, index % GROUP);
}
