/**
 * The ten v0.1 levels, copied verbatim from the GDD (section 3), with the
 * reference solutions and acceptance values used by the replay tests.
 */
import type { LevelData, TimedAction } from '../core/types.ts';

export interface LevelDef {
  id: string;
  /** i18n key suffix for the level name. */
  nameKey: string;
  data: LevelData;
  solution: TimedAction[];
  /** Acceptance values from the GDD; `mechanics` is the GDD's list (a subset of what the trace records). */
  expect: { winTick: number; stars: number; mechanics: string[] };
}

const none = { fans: [], platforms: [], bubbles: [], portals: [], hazards: [] };

export const LEVELS: LevelDef[] = [
  {
    id: 'O01', nameKey: 'level.O01',
    data: { ...none, start: [180, 100], ropes: [['A', 180, 30]], goal: [180, 368, 20], stars: [[180, 112, 8], [180, 166, 8], [180, 245, 8]] },
    solution: [[0, 'cut:A']],
    expect: { winTick: 108, stars: 3, mechanics: ['cut:A'] },
  },
  {
    id: 'O02', nameKey: 'level.O02',
    data: { ...none, start: [140, 90], ropes: [['A', 140, 25]], goal: [140, 450, 20], stars: [[140, 106, 8], [140, 179, 8], [140, 288, 8]] },
    solution: [[0, 'cut:A']],
    expect: { winTick: 127, stars: 3, mechanics: ['cut:A'] },
  },
  {
    id: 'O03', nameKey: 'level.O03',
    data: { ...none, start: [180, 150], ropes: [['A', 95, 60], ['B', 265, 60]], goal: [294, 337, 20], stars: [[183, 153, 8], [252, 225, 8], [204, 168, 8]] },
    solution: [[0, 'cut:A'], [50, 'cut:B']],
    expect: { winTick: 120, stars: 3, mechanics: ['cut:A', 'cut:B'] },
  },
  {
    id: 'O04', nameKey: 'level.O04',
    data: { ...none, start: [110, 125], ropes: [['A', 180, 45]], goal: [209, 269, 20], stars: [[113, 127, 8], [173, 183, 8], [133, 140, 8]] },
    solution: [[49, 'cut:A']],
    expect: { winTick: 109, stars: 3, mechanics: ['cut:A'] },
  },
  {
    id: 'O05', nameKey: 'level.O05',
    data: { ...none, start: [120, 110], ropes: [['A', 120, 30]], fans: [[85, 220, 230, 295, 350, 0]], platforms: [[70, 180, 300, 0.8]], goal: [190, 179, 20], stars: [[120, 138, 8], [125, 288, 8], [169, 194, 8]] },
    solution: [[0, 'cut:A']],
    expect: { winTick: 141, stars: 3, mechanics: ['bounce', 'fan'] },
  },
  {
    id: 'O06', nameKey: 'level.O06',
    data: { ...none, start: [80, 90], ropes: [['A', 80, 30]], fans: [[30, 120, 300, 360, 420, 0]], goal: [181, 398, 20], stars: [[80, 107, 8], [92, 182, 8], [130, 284, 8]] },
    solution: [[0, 'cut:A']],
    expect: { winTick: 117, stars: 3, mechanics: ['fan'] },
  },
  {
    id: 'O07', nameKey: 'level.O07',
    data: { ...none, start: [90, 100], ropes: [['A', 90, 30]], fans: [[40, 145, 330, 430, 480, 0]], hazards: [[90, 350, 26]], goal: [190, 418, 20], stars: [[90, 121, 8], [101, 206, 8], [141, 315, 8]] },
    solution: [[0, 'cut:A']],
    expect: { winTick: 119, stars: 3, mechanics: ['fan'] },
  },
  {
    id: 'O08', nameKey: 'level.O08',
    data: { ...none, start: [150, 100], ropes: [['A', 150, 30]], fans: [[130, 30, 300, 85, 350, 0]], bubbles: [[150, 205, 20]], goal: [196, 101, 20], stars: [[150, 132, 8], [164, 73, 8], [150, 101, 8]] },
    solution: [[0, 'cut:A'], [123, 'pop']],
    expect: { winTick: 184, stars: 3, mechanics: ['bubble', 'pop'] },
  },
  {
    id: 'O09', nameKey: 'level.O09',
    data: { ...none, start: [100, 90], ropes: [['A', 100, 25]], portals: [[100, 220, 18, 255, 140]], goal: [255, 335, 20], stars: [[100, 105, 8], [100, 169, 8], [255, 221, 8]] },
    solution: [[0, 'cut:A']],
    expect: { winTick: 116, stars: 3, mechanics: ['portal'] },
  },
  {
    id: 'O10', nameKey: 'level.O10',
    data: { ...none, start: [100, 100], ropes: [['A', 55, 35], ['B', 170, 35]], fans: [[45, 200, 340, 340, 230, 0]], platforms: [[60, 245, 340, 0.8]], goal: [261, 208, 20], stars: [[103, 103, 8], [140, 185, 8], [215, 252, 8]] },
    solution: [[0, 'cut:A'], [28, 'cut:B']],
    expect: { winTick: 162, stars: 3, mechanics: ['bounce', 'cut:A', 'cut:B', 'fan'] },
  },
];
