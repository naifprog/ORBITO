/**
 * Versioned local save.
 *
 * Schema v2 (100-level campaign):
 *   {version:2, highestUnlocked:1, best:{}, tips:[], settings:{locale:"ar", sound:true, haptics:true, motion:true}}
 * `best[levelId] = {stars, tick}` keyed by stable level ids (O01–O10 kept from v1, L008…L100).
 * `highestUnlocked` is a 1-based campaign position; levels unlock strictly in order.
 * Corrupt values are repaired to safe defaults; progress is never lowered by a valid update.
 * A v1 save (10 levels) is migrated once: records and settings are kept and every level
 * that was reachable stays reachable. QA mode uses separate keys.
 */
export type Locale = 'ar' | 'en';

/** `skin` / `trail`: cosmetic choices (ids from src/game/progression.ts; an unknown or locked id shows the default) */
export interface Settings { locale: Locale; sound: boolean; haptics: boolean; motion: boolean; skin: string; trail: string }

export interface SaveData {
  version: 2;
  highestUnlocked: number;
  /** `rev`: design revision the record was made on (absent = 1); a redesigned level keeps its stars but not its old time */
  best: Record<string, { stars: number; tick: number; rev?: number }>;
  /** mechanic tips already shown */
  tips: string[];
  settings: Settings;
  /** how many times a level's record was improved (achievements) */
  improved: number;
}

export const SAVE_KEY = 'orbito.save.v2';
export const QA_SAVE_KEY = 'orbito.qa.save.v2';
export const LEGACY_SAVE_KEY = 'orbito.save.v1';
export const BACKUP_SUFFIX = '.bak';
export const CORRUPT_SUFFIX = '.corrupt';
export const LEGACY_QA_SAVE_KEY = 'orbito.qa.save.v1';

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function defaultSave(): SaveData {
  return { version: 2, highestUnlocked: 1, best: {}, tips: [], settings: { locale: 'ar', sound: true, haptics: true, motion: true, skin: 'violet', trail: 'classic' }, improved: 0 };
}

const TIP = /^[a-z-]{1,24}$/;
const COSMETIC = /^[a-z-]{1,16}$/;

function readBest(raw: unknown, ids: readonly string[], out: SaveData): void {
  if (!raw || typeof raw !== 'object') return;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ids.includes(k) || !v || typeof v !== 'object') continue;
    const { stars, tick, rev } = v as Record<string, unknown>;
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 0 || stars > 3) continue;
    if (typeof tick !== 'number' || !Number.isInteger(tick) || tick < 0 || tick > 1_000_000) continue;
    out.best[k] = typeof rev === 'number' && Number.isInteger(rev) && rev > 1 && rev < 1000 ? { stars, tick, rev } : { stars, tick };
  }
}

function readSettings(raw: unknown, out: SaveData): void {
  const s = raw as Record<string, unknown> | undefined;
  if (!s || typeof s !== 'object') return;
  if (s.locale === 'ar' || s.locale === 'en') out.settings.locale = s.locale;
  if (typeof s.sound === 'boolean') out.settings.sound = s.sound;
  if (typeof s.haptics === 'boolean') out.settings.haptics = s.haptics;
  if (typeof s.motion === 'boolean') out.settings.motion = s.motion;
  if (typeof s.skin === 'string' && COSMETIC.test(s.skin)) out.settings.skin = s.skin;
  if (typeof s.trail === 'string' && COSMETIC.test(s.trail)) out.settings.trail = s.trail;
}

/** Every cleared level unlocks the one after it, even if highestUnlocked was damaged. */
function closeUnlocks(out: SaveData, ids: readonly string[]): void {
  for (const k of Object.keys(out.best)) {
    const n = ids.indexOf(k) + 1;
    out.highestUnlocked = Math.max(out.highestUnlocked, Math.min(ids.length, n + 1));
  }
}

/** Validate and repair any parsed value into a v2 SaveData for the given campaign order. */
export function sanitize(raw: unknown, ids: readonly string[]): SaveData {
  const out = defaultSave();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  if (r.version !== 2) return out;
  const hu = r.highestUnlocked;
  if (typeof hu === 'number' && Number.isInteger(hu)) out.highestUnlocked = Math.min(ids.length, Math.max(1, hu));
  readBest(r.best, ids, out);
  if (Array.isArray(r.tips)) out.tips = [...new Set(r.tips.filter((x): x is string => typeof x === 'string' && TIP.test(x)))];
  readSettings(r.settings, out);
  const im = r.improved;
  if (typeof im === 'number' && Number.isInteger(im) && im >= 0 && im <= 1_000_000) out.improved = im;
  closeUnlocks(out, ids);
  return out;
}

/**
 * Migrate a v1 save (levels O01–O10 in the original order). Records and settings carry over;
 * the number of reachable levels never shrinks, and every cleared level unlocks its successor.
 */
export function migrateV1(raw: unknown, ids: readonly string[]): SaveData | null {
  if (!raw || typeof raw !== 'object' || (raw as Record<string, unknown>).version !== 1) return null;
  const r = raw as Record<string, unknown>;
  const out = defaultSave();
  readBest(r.best, ids.filter((id) => /^O(0[1-9]|10)$/.test(id)), out);
  readSettings(r.settings, out);
  const hu = r.highestUnlocked;
  if (typeof hu === 'number' && Number.isInteger(hu)) out.highestUnlocked = Math.min(10, ids.length, Math.max(1, hu));
  closeUnlocks(out, ids);
  return out;
}

export class SaveStore {
  data: SaveData;
  /** true when this load migrated an older save */
  readonly migrated: boolean = false;

  constructor(private kv: KV | null, readonly ids: readonly string[], readonly key: string = SAVE_KEY, legacyKey: string | null = LEGACY_SAVE_KEY) {
    const txt = this.read(key);
    if (txt === null && legacyKey) {
      const old = this.read(legacyKey);
      const m = old === null ? null : migrateV1(this.parse(old), ids);
      if (m) {
        this.data = m;
        this.migrated = true;
        this.persist(); // the v1 key is left untouched (rollback-safe)
        return;
      }
    }
    const parsed = txt === null ? null : this.parse(txt);
    if (txt !== null && parsed !== null && typeof parsed === 'object') { this.data = sanitize(parsed, ids); return; }
    // Main copy missing or unreadable (e.g. the app was killed mid-write, or storage was damaged):
    // fall back to the mirror written after every successful save, and keep the damaged text aside.
    const bak = this.read(key + BACKUP_SUFFIX);
    const pb = bak === null ? null : this.parse(bak);
    const fromBak = pb !== null && typeof pb === 'object' ? pb : null;
    if (txt !== null) { try { this.kv?.setItem(key + CORRUPT_SUFFIX, txt); } catch { /* storage full */ } }
    this.data = fromBak !== null ? sanitize(fromBak, ids) : defaultSave();
    this.recovered = txt !== null && fromBak !== null;
    if (txt !== null) this.persist();
  }

  /** true when the main copy was unreadable and progress was restored from the backup mirror */
  readonly recovered: boolean = false;

  get levelCount(): number {
    return this.ids.length;
  }

  private read(k: string): string | null {
    try { return this.kv?.getItem(k) ?? null; } catch { return null; }
  }

  private parse(txt: string): unknown {
    try { return JSON.parse(txt); } catch { return null; }
  }

  /** Single setItem of the full document (atomic per key in Web Storage); verified by reading back. */
  persist(): boolean {
    if (!this.kv) return false;
    try {
      const txt = JSON.stringify(this.data);
      this.kv.setItem(this.key, txt);
      const ok = this.kv.getItem(this.key) === txt;
      // mirror only a verified write, so the backup is always a complete, readable document
      if (ok) { try { this.kv.setItem(this.key + BACKUP_SUFFIX, txt); } catch { /* storage full: main copy is still good */ } }
      return ok;
    } catch {
      return false;
    }
  }

  /**
   * Record a completed level. Returns {newBest, unlocked} — replays never add duplicate rewards:
   * only an improvement (more stars, or same stars faster) updates the record.
   */
  recordWin(levelIndex: number, levelId: string, stars: number, tick: number, rev = 1): { newBest: boolean; unlocked: number | null } {
    const prev = this.data.best[levelId];
    let newBest = false;
    const rec = (st: number) => (rev > 1 ? { stars: st, tick, rev } : { stars: st, tick });
    if (prev && (prev.rev ?? 1) !== rev) {
      // the level was redesigned: its old time means nothing now, but stars already earned are never taken away
      if (stars >= prev.stars) { this.data.best[levelId] = rec(stars); newBest = true; }
    } else if (!prev || stars > prev.stars || (stars === prev.stars && tick < prev.tick)) {
      this.data.best[levelId] = rec(stars);
      newBest = true;
      if (prev) this.data.improved++;
    }
    let unlocked: number | null = null;
    const next = levelIndex + 2; // levelIndex is 0-based; the last level unlocks nothing
    if (next <= this.levelCount && next > this.data.highestUnlocked) {
      this.data.highestUnlocked = next;
      unlocked = next;
    }
    this.persist();
    return { newBest, unlocked };
  }

  isUnlocked(levelNumber: number): boolean {
    return levelNumber >= 1 && levelNumber <= this.data.highestUnlocked;
  }

  totalStars(): number {
    return Object.values(this.data.best).reduce((s, b) => s + b.stars, 0);
  }

  markTip(tip: string): void {
    if (this.data.tips.includes(tip)) return;
    this.data.tips.push(tip);
    this.persist();
  }

  updateSettings(patch: Partial<Settings>): void {
    this.data.settings = { ...this.data.settings, ...patch };
    this.persist();
  }

  /** Reset progress (keeps settings). */
  resetProgress(): void {
    this.data = { ...defaultSave(), settings: this.data.settings };
    this.persist();
  }
}
