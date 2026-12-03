/**
 * Versioned local save. Schema v1 (GDD):
 *   {version:1, highestUnlocked:1, best:{}, settings:{locale:"ar", sound:true, haptics:true}}
 * `best[levelId] = {stars, tick}`. Corrupt values are repaired to safe defaults;
 * progress is never lowered by a valid update. QA mode uses a separate key.
 */
export type Locale = 'ar' | 'en';

export interface SaveData {
  version: 1;
  highestUnlocked: number;
  best: Record<string, { stars: number; tick: number }>;
  settings: { locale: Locale; sound: boolean; haptics: boolean };
}

export const LEVEL_COUNT = 10;
export const SAVE_KEY = 'orbito.save.v1';
export const QA_SAVE_KEY = 'orbito.qa.save.v1';

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function defaultSave(): SaveData {
  return { version: 1, highestUnlocked: 1, best: {}, settings: { locale: 'ar', sound: true, haptics: true } };
}

const LEVEL_ID = /^O(0[1-9]|10)$/;

/** Validate and repair any parsed value into a SaveData. */
export function sanitize(raw: unknown): SaveData {
  const out = defaultSave();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return out;
  const hu = r.highestUnlocked;
  if (typeof hu === 'number' && Number.isInteger(hu)) out.highestUnlocked = Math.min(LEVEL_COUNT, Math.max(1, hu));
  if (r.best && typeof r.best === 'object') {
    for (const [k, v] of Object.entries(r.best as Record<string, unknown>)) {
      if (!LEVEL_ID.test(k) || !v || typeof v !== 'object') continue;
      const { stars, tick } = v as Record<string, unknown>;
      if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 0 || stars > 3) continue;
      if (typeof tick !== 'number' || !Number.isInteger(tick) || tick < 0 || tick > 100000) continue;
      out.best[k] = { stars, tick };
    }
  }
  const s = r.settings as Record<string, unknown> | undefined;
  if (s && typeof s === 'object') {
    if (s.locale === 'ar' || s.locale === 'en') out.settings.locale = s.locale;
    if (typeof s.sound === 'boolean') out.settings.sound = s.sound;
    if (typeof s.haptics === 'boolean') out.settings.haptics = s.haptics;
  }
  // A cleared level always unlocks the next one, even if highestUnlocked was damaged.
  for (const k of Object.keys(out.best)) {
    const n = Number(k.slice(1));
    out.highestUnlocked = Math.max(out.highestUnlocked, Math.min(LEVEL_COUNT, n + 1));
  }
  return out;
}

export class SaveStore {
  data: SaveData;
  constructor(private kv: KV | null, readonly key: string = SAVE_KEY) {
    this.data = this.load();
  }

  load(): SaveData {
    try {
      const txt = this.kv?.getItem(this.key);
      return txt ? sanitize(JSON.parse(txt)) : defaultSave();
    } catch {
      return defaultSave();
    }
  }

  /** Single setItem of the full document (atomic per key in Web Storage); verified by reading back. */
  persist(): boolean {
    if (!this.kv) return false;
    try {
      const txt = JSON.stringify(this.data);
      this.kv.setItem(this.key, txt);
      return this.kv.getItem(this.key) === txt;
    } catch {
      return false;
    }
  }

  /**
   * Record a completed level. Returns {newBest, unlocked} — replays never add duplicate rewards:
   * only an improvement (more stars, or same stars faster) updates the record.
   */
  recordWin(levelIndex: number, levelId: string, stars: number, tick: number): { newBest: boolean; unlocked: number | null } {
    const prev = this.data.best[levelId];
    let newBest = false;
    if (!prev || stars > prev.stars || (stars === prev.stars && tick < prev.tick)) {
      this.data.best[levelId] = { stars, tick };
      newBest = true;
    }
    let unlocked: number | null = null;
    const next = levelIndex + 2; // levelIndex is 0-based; the last level unlocks nothing
    if (next <= LEVEL_COUNT && next > this.data.highestUnlocked) {
      this.data.highestUnlocked = next;
      unlocked = next;
    }
    this.persist();
    return { newBest, unlocked };
  }

  isUnlocked(levelNumber: number): boolean {
    return levelNumber >= 1 && levelNumber <= this.data.highestUnlocked;
  }

  updateSettings(patch: Partial<SaveData['settings']>): void {
    this.data.settings = { ...this.data.settings, ...patch };
    this.persist();
  }

  /** Reset progress (keeps settings). */
  resetProgress(): void {
    this.data = { ...defaultSave(), settings: this.data.settings };
    this.persist();
  }
}
