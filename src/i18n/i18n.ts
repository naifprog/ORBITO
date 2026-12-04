import type { Locale } from '../storage/save.ts';
import { STRINGS, type StringKey } from './strings.ts';

let current: Locale = 'ar';

export function setLocale(l: Locale): void {
  current = l;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = l;
    document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
  }
}

export function getLocale(): Locale {
  return current;
}

/** Format a number. Western digits are used in both locales (common in Gulf UIs, consistent with level art). */
export function num(n: number, digits = 0): string {
  return n.toFixed(digits);
}

export function t(key: StringKey, vars: Record<string, string | number> = {}): string {
  const table = STRINGS[current] as Record<string, string>;
  let s = table[key] ?? (STRINGS.en as Record<string, string>)[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, typeof v === 'number' ? num(v) : v);
  return s;
}
