/** Tiny DOM helpers and original inline SVG icons (no icon fonts, no network). */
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
  logo: `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" focusable="false">
    <defs><radialGradient id="lg" cx="40%" cy="35%" r="65%"><stop offset="0" stop-color="#F1ECFF"/><stop offset=".5" stop-color="#B097F4"/><stop offset="1" stop-color="#7A5FD6"/></radialGradient></defs>
    <ellipse cx="104" cy="112" rx="54" ry="54" fill="rgba(40,50,90,.12)"/>
    <ellipse cx="100" cy="100" rx="88" ry="32" fill="none" stroke="#6474B2" stroke-width="7" transform="rotate(-24 100 100)"/>
    <circle cx="100" cy="100" r="52" fill="url(#lg)"/>
    <path d="M100 72a28 28 0 0 1 26 18" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".8"/>
    <path d="M167 66l5 10 11 1.5-8 7.5 2 11-10-5.5-10 5.5 2-11-8-7.5 11-1.5z" fill="#E8B64F" stroke="#A87A1F" stroke-width="2" stroke-linejoin="round"/>
    <rect x="22" y="150" width="56" height="12" rx="6" fill="#E69F78"/>
  </svg>`,
};

export function starsRow(n: number, total = 3): HTMLElement {
  const row = h('span', { class: 'stars' });
  for (let i = 0; i < total; i++) row.append(svg(i < n ? ICON.starOn : ICON.starOff));
  return row;
}
