/** Tiny DOM helpers and original inline SVG icons (no icon fonts, no network). */
import markSvg from '../../assets/brand/orbito-mark.svg?raw';
import wordmarkSvg from '../../assets/brand/orbito-wordmark.svg?raw';

type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string | null | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== false) el.append(c);
  return el;
}

export function svg(markup: string, cls = ''): HTMLElement {
  const span = document.createElement('span');
  span.setAttribute('aria-hidden', 'true');
  if (cls) span.className = cls;
  span.style.display = 'inline-flex';
  span.innerHTML = markup;
  return span;
}

const S = (body: string, vb = '0 0 24 24') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" focusable="false">${body}</svg>`;

export const ICON = {
  back: S('<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  pause: S('<rect x="6" y="5" width="4" height="14" rx="1.5" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.5" fill="currentColor"/>'),
  restart: S('<path d="M19 12a7 7 0 1 1-2.05-4.95" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M19 4v4.5h-4.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  hint: S('<path d="M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z" fill="#F2C14E" stroke="currentColor" stroke-width="1.6"/><rect x="9" y="17.5" width="6" height="2.4" rx="1.2" fill="currentColor"/>'),
  lock: S('<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.4"/>'),
  starOn: S('<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" fill="#E8B64F" stroke="#A87A1F" stroke-width="1.3" stroke-linejoin="round"/>'),
  starOff: S('<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" fill="none" stroke="#8C96B5" stroke-width="1.6" stroke-dasharray="2 1.6" stroke-linejoin="round"/>'),
  settings: S('<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19.4 13.5l1.6 1.2-1.8 3.2-1.9-.7a7 7 0 0 1-1.6.9l-.3 2H10.6l-.3-2a7 7 0 0 1-1.6-.9l-1.9.7L5 14.7l1.6-1.2a7 7 0 0 1 0-1.9L5 10.3l1.8-3.2 1.9.7a7 7 0 0 1 1.6-.9l.3-2h3.6l.3 2a7 7 0 0 1 1.6.9l1.9-.7 1.8 3.2-1.6 1.2a7 7 0 0 1 0 1.9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  grid: S('<rect x="4" y="4" width="6.5" height="6.5" rx="2" fill="currentColor"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2" fill="currentColor"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2" fill="currentColor"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" fill="currentColor"/>'),
  play: S('<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/>'),
  next: S('<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  flare: S('<path d="M12 2l2.4 6.2L21 9.3l-5 4.3 1.6 6.6L12 16.6l-5.6 3.6L8 13.6 3 9.3l6.6-1.1z" fill="#FF9F5A" stroke="#FFD36E" stroke-width="1.2" stroke-linejoin="round"/><circle cx="12" cy="11.5" r="2.4" fill="#FFF4D6"/>'),
  trophy: S('<path d="M7 4h10v4a5 5 0 0 1-10 0z" fill="#FFD36E" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M7 6H4.5a2.5 2.5 0 0 0 2.8 3.6M17 6h2.5a2.5 2.5 0 0 1-2.8 3.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 13v3.5M8.5 20h7l-1-3.5h-5z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>'),
  check: S('<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  mark: markSvg,
  wordmark: wordmarkSvg,
};

export function starsRow(n: number, total = 3): HTMLElement {
  const row = h('span', { class: 'stars' });
  for (let i = 0; i < total; i++) row.append(svg(i < n ? ICON.starOn : ICON.starOff));
  return row;
}
