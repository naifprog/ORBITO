/**
 * The 100-level campaign: the generated catalog (tools/levelgen) in play order, grouped in
 * ten sectors of ten levels. Level ids are stable and are what the save file stores.
 */
import { CATALOG } from './catalog.ts';
import type { CatalogEntry } from './catalog-types.ts';
import type { Locale } from '../storage/save.ts';

export type Level = CatalogEntry;
export const LEVELS: readonly Level[] = CATALOG;
export const LEVEL_IDS: readonly string[] = CATALOG.map((l) => l.id);
export const SECTOR_SIZE = 10;

export interface Sector {
  index: number;
  name: [ar: string, en: string];
  /** backdrop palette: [top, bottom, accent] */
  theme: [string, string, string];
}

export const SECTORS: readonly Sector[] = [
  { index: 0, name: ['المدار الأول', 'First Orbit'], theme: ['#2A2470', '#120E3A', '#8E7BFF'] },
  { index: 1, name: ['حدائق الرياح', 'Wind Gardens'], theme: ['#16446B', '#0B1C3A', '#5FD6F0'] },
  { index: 2, name: ['محطة المفاتيح', 'Switch Station'], theme: ['#23405E', '#0E1730', '#FFC75A'] },
  { index: 3, name: ['كهوف البلّور', 'Crystal Caverns'], theme: ['#143F5C', '#0A1630', '#7FF0FF'] },
  { index: 4, name: ['الألغام الطافية', 'Drift Mines'], theme: ['#4A1E4E', '#1A0B26', '#FF7A8A'] },
  { index: 5, name: ['المرصد المزدوج', 'Twin Observatory'], theme: ['#1E3566', '#0C1233', '#4FF0DA'] },
  { index: 6, name: ['حزام العاصفة', 'Storm Belt'], theme: ['#2E2F55', '#11122A', '#9FB4FF'] },
  { index: 7, name: ['قلب السديم', 'Nebula Core'], theme: ['#4B1F66', '#170A2E', '#FF8BD8'] },
  { index: 8, name: ['هالة النخبة', 'Elite Halo'], theme: ['#4A3A12', '#1A1206', '#FFD36E'] },
  { index: 9, name: ['المفاعل الأعظم', 'Grand Reactor'], theme: ['#5A1A22', '#1C070C', '#FF9F5A'] },
];

export const sectorOf = (index: number): Sector => SECTORS[Math.floor(index / SECTOR_SIZE)];
export const levelName = (l: Level, loc: Locale): string => l.name[loc === 'ar' ? 0 : 1];
export const sectorName = (s: Sector, loc: Locale): string => s.name[loc === 'ar' ? 0 : 1];
