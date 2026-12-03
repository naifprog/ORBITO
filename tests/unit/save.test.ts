import { describe, expect, it } from 'vitest';
import { SaveStore, sanitize, defaultSave, SAVE_KEY, QA_SAVE_KEY, type KV } from '../../src/storage/save';

class Mem implements KV {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

describe('save', () => {
  it('defaults match the GDD schema', () => {
    expect(defaultSave()).toEqual({ version: 1, highestUnlocked: 1, best: {}, settings: { locale: 'ar', sound: true, haptics: true } });
  });

  it('round-trips through storage (survives reopen)', () => {
    const kv = new Mem();
    const a = new SaveStore(kv);
    a.recordWin(0, 'O01', 3, 108);
    a.updateSettings({ locale: 'en', sound: false });
    const b = new SaveStore(kv);
    expect(b.data.highestUnlocked).toBe(2);
    expect(b.data.best.O01).toEqual({ stars: 3, tick: 108 });
    expect(b.data.settings).toEqual({ locale: 'en', sound: false, haptics: true });
  });

  it('repairs corrupt data to safe defaults', () => {
    const kv = new Mem();
    kv.setItem(SAVE_KEY, '{not json');
    expect(new SaveStore(kv).data).toEqual(defaultSave());
    expect(sanitize({ version: 2 })).toEqual(defaultSave());
    expect(sanitize(null)).toEqual(defaultSave());
    const fixed = sanitize({ version: 1, highestUnlocked: 99, best: { O01: { stars: 9, tick: 1 }, X: { stars: 1, tick: 1 }, O02: { stars: 2, tick: 50 } }, settings: { locale: 'fr', sound: 'yes', haptics: false } });
    expect(fixed.highestUnlocked).toBe(10);
    expect(fixed.best).toEqual({ O02: { stars: 2, tick: 50 } });
    expect(fixed.settings).toEqual({ locale: 'ar', sound: true, haptics: false });
    expect(sanitize({ version: 1, highestUnlocked: -3 }).highestUnlocked).toBe(1);
    expect(sanitize({ version: 1, highestUnlocked: 2.5 }).highestUnlocked).toBe(1);
  });

  it('a cleared level always implies the next one is unlocked', () => {
    expect(sanitize({ version: 1, highestUnlocked: 1, best: { O04: { stars: 1, tick: 100 } } }).highestUnlocked).toBe(5);
  });

  it('never lowers progress and gives no duplicate rewards on replay', () => {
    const s = new SaveStore(new Mem());
    expect(s.recordWin(0, 'O01', 2, 120)).toEqual({ newBest: true, unlocked: 2 });
    expect(s.recordWin(0, 'O01', 2, 120)).toEqual({ newBest: false, unlocked: null });
    expect(s.recordWin(0, 'O01', 1, 90)).toEqual({ newBest: false, unlocked: null });
    expect(s.data.best.O01).toEqual({ stars: 2, tick: 120 });
    expect(s.recordWin(0, 'O01', 3, 130)).toEqual({ newBest: true, unlocked: null });
    s.recordWin(4, 'O05', 3, 141);
    expect(s.data.highestUnlocked).toBe(6);
    s.recordWin(1, 'O02', 3, 127);
    expect(s.data.highestUnlocked).toBe(6);
  });

  it('level 10 does not unlock beyond 10 (and never reports unlocking itself)', () => {
    const s = new SaveStore(new Mem());
    s.data.highestUnlocked = 10;
    expect(s.recordWin(9, 'O10', 3, 162).unlocked).toBeNull();
    expect(s.data.highestUnlocked).toBe(10);
    const qa = new SaveStore(new Mem());
    expect(qa.recordWin(9, 'O10', 3, 162).unlocked).toBeNull();
  });

  it('locked levels report locked', () => {
    const s = new SaveStore(new Mem());
    expect(s.isUnlocked(1)).toBe(true);
    expect(s.isUnlocked(2)).toBe(false);
    expect(s.isUnlocked(0)).toBe(false);
    expect(s.isUnlocked(11)).toBe(false);
  });

  it('reset keeps settings and clears progress', () => {
    const s = new SaveStore(new Mem());
    s.updateSettings({ locale: 'en' });
    s.recordWin(0, 'O01', 3, 108);
    s.resetProgress();
    expect(s.data.highestUnlocked).toBe(1);
    expect(s.data.best).toEqual({});
    expect(s.data.settings.locale).toBe('en');
  });

  it('QA save is separate from the player save', () => {
    const kv = new Mem();
    const qa = new SaveStore(kv, QA_SAVE_KEY);
    qa.recordWin(0, 'O01', 3, 108);
    expect(new SaveStore(kv).data.highestUnlocked).toBe(1);
    expect(kv.getItem(SAVE_KEY)).toBeNull();
  });

  it('works without storage (private mode)', () => {
    const s = new SaveStore(null);
    expect(s.recordWin(0, 'O01', 3, 108).unlocked).toBe(2);
    expect(s.persist()).toBe(false);
  });
});
