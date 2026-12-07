import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, SKINS, TRAILS, earned, skinOf, trailOf } from '../../src/game/progression.ts';
import { defaultSave } from '../../src/storage/save.ts';
import { LEVELS } from '../../src/levels/campaign.ts';
import { STRINGS } from '../../src/i18n/strings.ts';

const full = (stars: (boss: boolean, i: number) => number) => {
  const d = defaultSave();
  LEVELS.forEach((l, i) => { const s = stars(l.boss, i); if (s > 0) d.best[l.id] = { stars: s, tick: 100 }; });
  return d;
};

describe('achievements', () => {
  it('a fresh save has none; every achievement and reward has AR and EN text', () => {
    expect(earned(defaultSave(), LEVELS).size).toBe(0);
    for (const a of ACHIEVEMENTS) for (const loc of ['ar', 'en'] as const) {
      expect((STRINGS[loc] as Record<string, string>)[`ach.${a.id}`], `${loc} ach.${a.id}`).toBeTruthy();
      expect((STRINGS[loc] as Record<string, string>)[`ach.${a.id}.d`], `${loc} ach.${a.id}.d`).toBeTruthy();
    }
    for (const x of [...SKINS.map((s) => `skin.${s.id}`), ...TRAILS.map((s) => `trail.${s.id}`)]) for (const loc of ['ar', 'en'] as const) expect((STRINGS[loc] as Record<string, string>)[x], `${loc} ${x}`).toBeTruthy();
  });

  it('every reward is unlocked by an existing achievement', () => {
    const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
    for (const r of [...SKINS, ...TRAILS]) if (r.unlock) expect(ids.has(r.unlock)).toBe(true);
  });

  it('campaign, 300 stars and all 20 challenges mastered', () => {
    const all3 = full(() => 3);
    all3.improved = 10;
    expect([...earned(all3, LEVELS)].sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort());
    const no3 = full((boss) => (boss ? 2 : 3));
    const got = earned(no3, LEVELS);
    expect(got.has('campaign')).toBe(true);
    expect(got.has('challenge-master')).toBe(false);
    expect(got.has('stars-300')).toBe(false);
    const half = full((_, i) => (i < 50 ? 3 : 0));
    const h = earned(half, LEVELS);
    expect(h.has('five-sectors')).toBe(true);
    expect(h.has('stars-100')).toBe(true);
    expect(h.has('stars-200')).toBe(false);
    expect(h.has('campaign')).toBe(false);
  });

  it('locked or unknown cosmetics fall back to the defaults', () => {
    const none = new Set<string>();
    expect(skinOf('solar', none).id).toBe('violet');
    expect(skinOf('nope', none).id).toBe('violet');
    expect(skinOf('solar', new Set(['campaign'])).id).toBe('solar');
    expect(trailOf('aurora', none).id).toBe('classic');
    expect(trailOf('aurora', new Set(['challenge-master'])).id).toBe('aurora');
  });
});
