import { describe, expect, it } from 'vitest';
import { STRINGS } from '../../src/i18n/strings.ts';
import { setLocale, t } from '../../src/i18n/i18n.ts';
import { LEVELS, SECTORS } from '../../src/levels/campaign.ts';

describe('i18n', () => {
  it('Arabic and English have the same keys, all non-empty', () => {
    const ar = Object.keys(STRINGS.ar).sort();
    const en = Object.keys(STRINGS.en).sort();
    expect(en).toEqual(ar);
    for (const loc of ['ar', 'en'] as const) for (const v of Object.values(STRINGS[loc])) expect(v.trim()).not.toBe('');
  });

  it('every level and sector has a name in both languages; every mechanic intro has a tip', () => {
    for (const l of LEVELS) { expect(l.name[0]).toMatch(/[\u0600-\u06FF]/); expect(l.name[1]).toMatch(/[A-Za-z]/); }
    for (const s of SECTORS) { expect(s.name[0]).toMatch(/[\u0600-\u06FF]/); expect(s.name[1]).toMatch(/[A-Za-z]/); }
    for (const l of LEVELS) if (l.intro) expect(STRINGS.ar, l.intro).toHaveProperty(`tip.${l.intro}`);
  });

  it('placeholders match between languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(STRINGS.ar) as (keyof typeof STRINGS.ar)[]) expect(ph(STRINGS.en[k])).toEqual(ph(STRINGS.ar[k]));
  });

  it('interpolates values', () => {
    setLocale('en');
    expect(t('levels.level', { n: 3 })).toBe('Level 3');
    setLocale('ar');
    expect(t('levels.level', { n: 3 })).toBe('المرحلة 3');
  });
});
