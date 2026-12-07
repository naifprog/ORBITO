import type { LevelData, TimedAction } from '../core/types.ts';

export interface CatalogEntry {
  /** Stable id used by saves (O01–O10 are the original GDD levels). */
  id: string;
  /** 1-based position in the campaign. */
  n: number;
  /** Design revision: bumped when a level is redesigned, so saved best times from the old design are not compared with the new one. */
  rev?: number;
  name: [ar: string, en: string];
  /** The clearly-harder "challenge" level of its group of five. */
  boss: boolean;
  /** Mechanic introduced by this level (shows a one-time tip), if any. */
  intro: string | null;
  data: LevelData;
  /** Reference solution (QA; also drives the free hint). */
  solution: TimedAction[];
  expect: { winTick: number; stars: number };
  difficulty: {
    score: number;
    tightest3: number | null;
    tightestWin: number | null;
    mechanics: string[];
    orderTrap: boolean;
    naiveFails: boolean;
    decoys: number;
  };
}
