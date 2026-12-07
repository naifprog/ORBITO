/**
 * Achievements and cosmetic rewards. Everything here is derived from the save (records, the
 * "improved" counter) and is purely cosmetic: skins and trails change colours only, never the
 * physics, the timing or the stars. No currency, no shop, nothing to buy.
 */
import type { SaveData } from '../storage/save.ts';

export interface LevelRef { id: string; boss: boolean }

export interface Achievement {
  id: string;
  /** progress toward the goal: [current, target] */
  progress(d: SaveData, levels: readonly LevelRef[]): [number, number];
}

const stars = (d: SaveData) => Object.values(d.best).reduce((s, b) => s + b.stars, 0);
const sectorCleared = (d: SaveData, levels: readonly LevelRef[], k: number) =>
  levels.slice(k * 10, k * 10 + 10).filter((l) => d.best[l.id]).length;

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-orbit', progress: (d, L) => [Math.min(1, L.filter((l) => d.best[l.id]).length), 1] },
  { id: 'first-challenge', progress: (d, L) => [Math.min(1, L.filter((l) => l.boss && d.best[l.id]).length), 1] },
  { id: 'sector', progress: (d, L) => [Math.min(1, Array.from({ length: 10 }, (_, k) => sectorCleared(d, L, k)).filter((n) => n === 10).length), 1] },
  { id: 'five-sectors', progress: (d, L) => [Array.from({ length: 10 }, (_, k) => sectorCleared(d, L, k)).filter((n) => n === 10).length, 5] },
  { id: 'stars-100', progress: (d) => [Math.min(100, stars(d)), 100] },
  { id: 'stars-200', progress: (d) => [Math.min(200, stars(d)), 200] },
  { id: 'improve', progress: (d) => [Math.min(1, d.improved), 1] },
  { id: 'improve-10', progress: (d) => [Math.min(10, d.improved), 10] },
  { id: 'campaign', progress: (d, L) => [L.filter((l) => d.best[l.id]).length, L.length] },
  { id: 'challenge-master', progress: (d, L) => { const b = L.filter((l) => l.boss); return [b.filter((l) => d.best[l.id]?.stars === 3).length, b.length]; } },
  { id: 'stars-300', progress: (d, L) => [stars(d), L.length * 3] },
];

export const isDone = (a: Achievement, d: SaveData, levels: readonly LevelRef[]): boolean => {
  const [n, of] = a.progress(d, levels);
  return n >= of;
};

export const earned = (d: SaveData, levels: readonly LevelRef[]): Set<string> =>
  new Set(ACHIEVEMENTS.filter((a) => isDone(a, d, levels)).map((a) => a.id));

/** Orb colours: [light, mid, deep, glow rgb, ring]. */
export interface Skin { id: string; unlock: string | null; colors: [string, string, string, string, string] }
export const SKINS: Skin[] = [
  { id: 'violet', unlock: null, colors: ['#E6DAFF', '#A77DFF', '#5630C8', '167,125,255', '#4FF0DA'] },
  { id: 'aqua', unlock: 'first-challenge', colors: ['#C9FFF7', '#4FF0DA', '#138C86', '79,240,218', '#FFD36E'] },
  { id: 'ember', unlock: 'five-sectors', colors: ['#FFE0C4', '#FF9F5A', '#B0461A', '255,159,90', '#FFE9A8'] },
  { id: 'rose', unlock: 'improve-10', colors: ['#FFD6F0', '#FF8BD8', '#A3307F', '255,139,216', '#9FB4FF'] },
  { id: 'solar', unlock: 'campaign', colors: ['#FFF4CC', '#FFD36E', '#B4801A', '255,211,110', '#FFFFFF'] },
  { id: 'nova', unlock: 'stars-300', colors: ['#FFFFFF', '#E8F1FF', '#7F95D6', '200,220,255', '#FF8BD8'] },
];

/** Orb motion trails: streak colour (rgb) and length factor. */
export interface Trail { id: string; unlock: string | null; rgb: string; length: number }
export const TRAILS: Trail[] = [
  { id: 'classic', unlock: null, rgb: '167,125,255', length: 1 },
  { id: 'comet', unlock: 'stars-100', rgb: '79,240,218', length: 1.6 },
  { id: 'flare', unlock: 'stars-200', rgb: '255,159,90', length: 1.4 },
  { id: 'aurora', unlock: 'challenge-master', rgb: '255,139,216', length: 2 },
];

export const skinOf = (id: string, got: Set<string>): Skin => {
  const s = SKINS.find((x) => x.id === id);
  return s && (!s.unlock || got.has(s.unlock)) ? s : SKINS[0];
};
export const trailOf = (id: string, got: Set<string>): Trail => {
  const s = TRAILS.find((x) => x.id === id);
  return s && (!s.unlock || got.has(s.unlock)) ? s : TRAILS[0];
};
