import { describe, expect, it } from 'vitest';
import { SaveStore, sanitize, migrateV1, defaultSave, SAVE_KEY, QA_SAVE_KEY, LEGACY_SAVE_KEY, type KV } from '../../src/storage/save.ts';

class Mem implements KV {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

// A small campaign order for the tests (the real one is src/levels/campaign.ts).
const IDS = ['O01', 'O02', 'O06', 'O05', 'O04', 'O09', 'O07', 'L008', 'L009', 'O03', 'L011', 'L012'];

describe('save v2', () => {
  it('defaults', () => {
    expect(defaultSave()).toEqual({ version: 2, highestUnlocked: 1, best: {}, tips: [], settings: { locale: 'ar', sound: true, haptics: true, motion: true, skin: 'violet', trail: 'classic' }, improved: 0 });
  });

  it('round-trips through storage (survives reopen)', () => {
    const kv = new Mem();
    const a = new SaveStore(kv, IDS);
    a.recordWin(0, 'O01', 3, 108);
    a.updateSettings({ locale: 'en', sound: false });
    a.markTip('cut');
    const b = new SaveStore(kv, IDS);
    expect(b.data.highestUnlocked).toBe(2);
    expect(b.data.best.O01).toEqual({ stars: 3, tick: 108 });
    expect(b.data.settings).toEqual({ locale: 'en', sound: false, haptics: true, motion: true, skin: 'violet', trail: 'classic' });
    expect(b.data.tips).toEqual(['cut']);
    expect(kv.getItem(SAVE_KEY)).not.toBeNull();
  });

  it('repairs corrupt data to safe defaults', () => {
    const kv = new Mem();
    kv.setItem(SAVE_KEY, '{not json');
    expect(new SaveStore(kv, IDS).data).toEqual(defaultSave());
    expect(sanitize({ version: 3 }, IDS)).toEqual(defaultSave());
    expect(sanitize(null, IDS)).toEqual(defaultSave());
    const fixed = sanitize({ version: 2, highestUnlocked: 999, best: { O01: { stars: 9, tick: 1 }, X: { stars: 1, tick: 1 }, O02: { stars: 2, tick: 50 } }, tips: ['cut', 7, 'BAD TIP', 'cut'], settings: { locale: 'fr', sound: 'yes', haptics: false, motion: 0 } }, IDS);
    expect(fixed.highestUnlocked).toBe(IDS.length);
    expect(fixed.best).toEqual({ O02: { stars: 2, tick: 50 } });
    expect(fixed.tips).toEqual(['cut']);
    expect(fixed.settings).toEqual({ locale: 'ar', sound: true, haptics: false, motion: true, skin: 'violet', trail: 'classic' });
    expect(sanitize({ version: 2, highestUnlocked: -3 }, IDS).highestUnlocked).toBe(1);
    expect(sanitize({ version: 2, highestUnlocked: 2.5 }, IDS).highestUnlocked).toBe(1);
  });

  it('a cleared level always implies the next one (in campaign order) is unlocked', () => {
    expect(sanitize({ version: 2, highestUnlocked: 1, best: { O04: { stars: 1, tick: 100 } } }, IDS).highestUnlocked).toBe(6);
  });

  it('never lowers progress and gives no duplicate rewards on replay', () => {
    const s = new SaveStore(new Mem(), IDS);
    expect(s.recordWin(0, 'O01', 2, 120)).toEqual({ newBest: true, unlocked: 2 });
    expect(s.recordWin(0, 'O01', 2, 120)).toEqual({ newBest: false, unlocked: null });
    expect(s.recordWin(0, 'O01', 1, 90)).toEqual({ newBest: false, unlocked: null });
    expect(s.data.best.O01).toEqual({ stars: 2, tick: 120 });
    expect(s.recordWin(0, 'O01', 3, 130)).toEqual({ newBest: true, unlocked: null });
    s.recordWin(4, 'O04', 3, 141);
    expect(s.data.highestUnlocked).toBe(6);
    s.recordWin(1, 'O02', 3, 127);
    expect(s.data.highestUnlocked).toBe(6);
    expect(s.totalStars()).toBe(9);
  });

  it('the last level does not unlock beyond the campaign', () => {
    const s = new SaveStore(new Mem(), IDS);
    s.data.highestUnlocked = IDS.length;
    expect(s.recordWin(IDS.length - 1, 'L012', 3, 162).unlocked).toBeNull();
    expect(s.data.highestUnlocked).toBe(IDS.length);
  });

  it('locked levels report locked; levels unlock strictly in order', () => {
    const s = new SaveStore(new Mem(), IDS);
    expect(s.isUnlocked(1)).toBe(true);
    expect(s.isUnlocked(2)).toBe(false);
    expect(s.isUnlocked(0)).toBe(false);
    for (let i = 0; i < IDS.length - 1; i++) {
      expect(s.isUnlocked(i + 2)).toBe(false);
      s.recordWin(i, IDS[i], 1, 100);
      expect(s.isUnlocked(i + 2)).toBe(true);
    }
  });

  it('reset keeps settings and clears progress and tips', () => {
    const s = new SaveStore(new Mem(), IDS);
    s.updateSettings({ locale: 'en' });
    s.recordWin(0, 'O01', 3, 108);
    s.markTip('cut');
    s.resetProgress();
    expect(s.data.highestUnlocked).toBe(1);
    expect(s.data.best).toEqual({});
    expect(s.data.tips).toEqual([]);
    expect(s.data.settings.locale).toBe('en');
  });

  it('QA save is separate from the player save', () => {
    const kv = new Mem();
    const qa = new SaveStore(kv, IDS, QA_SAVE_KEY, null);
    qa.recordWin(0, 'O01', 3, 108);
    expect(new SaveStore(kv, IDS).data.highestUnlocked).toBe(1);
    expect(kv.getItem(SAVE_KEY)).toBeNull();
  });

  it('works without storage (private mode)', () => {
    const s = new SaveStore(null, IDS);
    expect(s.recordWin(0, 'O01', 3, 108).unlocked).toBe(2);
    expect(s.persist()).toBe(false);
  });
});

describe('migration from v1 (10 levels, original order)', () => {
  it('keeps records and settings, never reduces reachable levels, leaves the v1 key intact', () => {
    const kv = new Mem();
    const v1 = { version: 1, highestUnlocked: 4, best: { O01: { stars: 3, tick: 108 }, O02: { stars: 2, tick: 127 }, O03: { stars: 3, tick: 120 } }, settings: { locale: 'en', sound: false, haptics: true } };
    kv.setItem(LEGACY_SAVE_KEY, JSON.stringify(v1));
    const s = new SaveStore(kv, IDS);
    expect(s.migrated).toBe(true);
    expect(s.data.version).toBe(2);
    expect(s.data.best).toEqual(v1.best);
    expect(s.data.settings).toEqual({ locale: 'en', sound: false, haptics: true, motion: true, skin: 'violet', trail: 'classic' });
    // O03 is now level 10: clearing it unlocks level 11; 4 levels were reachable before.
    expect(s.data.highestUnlocked).toBe(11);
    expect(kv.getItem(LEGACY_SAVE_KEY)).toBe(JSON.stringify(v1));
    expect(JSON.parse(kv.getItem(SAVE_KEY)!).version).toBe(2);
    // second load reads v2 and does not migrate again
    expect(new SaveStore(kv, IDS).migrated).toBe(false);
  });

  it('ignores corrupt or foreign v1 data', () => {
    expect(migrateV1({ version: 2 }, IDS)).toBeNull();
    expect(migrateV1(null, IDS)).toBeNull();
    const m = migrateV1({ version: 1, highestUnlocked: 50, best: { L011: { stars: 3, tick: 1 }, O05: { stars: 4, tick: 1 } } }, IDS)!;
    expect(m.best).toEqual({});
    expect(m.highestUnlocked).toBe(10);
    const kv = new Mem();
    kv.setItem(LEGACY_SAVE_KEY, '{oops');
    expect(new SaveStore(kv, IDS).data).toEqual(defaultSave());
  });
});

describe('save recovery', () => {
  it('restores from the backup mirror when the main copy is damaged, and keeps the damaged text', async () => {
    const { BACKUP_SUFFIX, CORRUPT_SUFFIX } = await import('../../src/storage/save.ts');
    const kv = new Mem();
    const a = new SaveStore(kv, IDS);
    a.recordWin(0, 'O01', 3, 108);
    a.recordWin(1, 'O02', 2, 140);
    expect(kv.getItem(SAVE_KEY + BACKUP_SUFFIX)).toBe(kv.getItem(SAVE_KEY));
    kv.setItem(SAVE_KEY, '{"version":2,"highestUnl'); // cut off mid-write
    const b = new SaveStore(kv, IDS);
    expect(b.recovered).toBe(true);
    expect(b.data.highestUnlocked).toBe(3);
    expect(b.data.best.O02).toEqual({ stars: 2, tick: 140 });
    expect(kv.getItem(SAVE_KEY + CORRUPT_SUFFIX)).toBe('{"version":2,"highestUnl');
    expect(JSON.parse(kv.getItem(SAVE_KEY)!).highestUnlocked).toBe(3);
  });

  it('a damaged save with no backup starts fresh but still keeps the damaged text', async () => {
    const { CORRUPT_SUFFIX } = await import('../../src/storage/save.ts');
    const kv = new Mem();
    kv.setItem(SAVE_KEY, 'garbage');
    const s = new SaveStore(kv, IDS);
    expect(s.recovered).toBe(false);
    expect(s.data).toEqual(defaultSave());
    expect(kv.getItem(SAVE_KEY + CORRUPT_SUFFIX)).toBe('garbage');
  });

  it('a non-object JSON main copy is treated as damaged', () => {
    const kv = new Mem();
    const a = new SaveStore(kv, IDS);
    a.recordWin(0, 'O01', 3, 108);
    kv.setItem(SAVE_KEY, '42');
    expect(new SaveStore(kv, IDS).data.best.O01).toEqual({ stars: 3, tick: 108 });
  });

  it('a redesigned level (new rev) keeps earned stars; the old time no longer blocks a new record', () => {
    const kv = new Mem();
    const st = new SaveStore(kv, IDS);
    st.recordWin(0, 'O01', 3, 100); // rev 1 record, very fast
    // rev 2: a slower 3★ is a new best on the new design
    expect(st.recordWin(0, 'O01', 3, 180, 2).newBest).toBe(true);
    expect(st.data.best.O01).toEqual({ stars: 3, tick: 180, rev: 2 });
    // fewer stars on the new design never lower the record
    expect(st.recordWin(0, 'O01', 1, 90, 2).newBest).toBe(false);
    expect(st.data.best.O01.stars).toBe(3);
    // the rev survives a reload; junk revs are dropped
    expect(new SaveStore(kv, IDS).data.best.O01).toEqual({ stars: 3, tick: 180, rev: 2 });
    expect(sanitize({ version: 2, highestUnlocked: 1, best: { O01: { stars: 2, tick: 5, rev: 'x' } } }, IDS).best.O01).toEqual({ stars: 2, tick: 5 });
    // an old record with 3★ is kept when the new design is only won with 2★
    st.recordWin(1, 'O02', 3, 120);
    expect(st.recordWin(1, 'O02', 2, 110, 2).newBest).toBe(false);
    expect(st.data.best.O02).toEqual({ stars: 3, tick: 120 });
  });
});

describe('cosmetics and the improvement counter', () => {
  it('keeps valid cosmetic ids, drops junk, counts only real improvements', () => {
    const kv = new Mem();
    const s = new SaveStore(kv, IDS);
    s.updateSettings({ skin: 'aqua', trail: 'comet' });
    s.recordWin(0, 'O01', 2, 150); // first clear: not an improvement
    s.recordWin(0, 'O01', 2, 160); // slower: nothing
    s.recordWin(0, 'O01', 3, 170); // more stars: improvement
    s.recordWin(0, 'O01', 3, 140); // faster: improvement
    expect(s.data.improved).toBe(2);
    const back = new SaveStore(kv, IDS);
    expect(back.data.settings.skin).toBe('aqua');
    expect(back.data.settings.trail).toBe('comet');
    expect(back.data.improved).toBe(2);
    const bad = sanitize({ version: 2, highestUnlocked: 1, best: {}, improved: -3, settings: { skin: '<img>', trail: 42 } }, IDS);
    expect(bad.settings.skin).toBe('violet');
    expect(bad.settings.trail).toBe('classic');
    expect(bad.improved).toBe(0);
  });
});
