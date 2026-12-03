import { describe, expect, it } from 'vitest';
import { STRINGS } from '../../src/i18n/strings';
import { setLocale, t } from '../../src/i18n/i18n';
import { LEVELS } from '../../src/levels/levels';

describe('i18n', () => {
  it('Arabic and English have the same keys, all non-empty', () => {
    const ar = Object.keys(STRINGS.ar).sort();
    const en = Object.keys(STRINGS.en).sort();
    expect(en).toEqual(ar);
    for (const loc of ['ar', 'en'] as const) for (const v of Object.values(STRINGS[loc])) expect(v.trim()).not.toBe('');
  });

  it('every level has a name in both languages', () => {
    for (const l of LEVELS) {
      expect(STRINGS.ar).toHaveProperty(l.nameKey);
      expect(STRINGS.en).toHaveProperty(l.nameKey);
    }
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
