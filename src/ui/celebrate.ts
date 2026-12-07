/**
 * Win celebrations, drawn on a short-lived canvas over the result dialog (pointer-events: none).
 *  - challenge: a ring of sparks in the sector colour;
 *  - sector: fireworks in the sector colour, longer;
 *  - finale (#100): fireworks in all ten sector colours, then a slow golden rain.
 * With reduced motion nothing moves: a static glow is shown instead. Purely visual.
 */
export type CelebrationKind = 'challenge' | 'sector' | 'finale';

interface Spark { x: number; y: number; vx: number; vy: number; life: number; born: number; color: string; size: number }

const DURATION: Record<CelebrationKind, number> = { challenge: 1.6, sector: 3.2, finale: 6.5 };

export function celebrate(host: HTMLElement, kind: CelebrationKind, colors: string[], reducedMotion: boolean): () => void {
  const cv = document.createElement('canvas');
  cv.className = `celebration ${kind}${reducedMotion ? ' still' : ''}`;
  cv.dataset.testid = 'celebration';
  cv.dataset.kind = kind;
  cv.setAttribute('aria-hidden', 'true');
  host.appendChild(cv);
  if (reducedMotion) {
    cv.style.background = `radial-gradient(circle at 50% 40%, ${colors[0]}55, transparent 60%)`;
    return () => cv.remove();
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = host.clientWidth || window.innerWidth, H = host.clientHeight || window.innerHeight;
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d');
  if (!c) return () => cv.remove();
  c.scale(dpr, dpr);
  const sparks: Spark[] = [];
  let t = 0, last = performance.now(), raf = 0, nextBurst = 0, bursts = 0;
  const burst = (x: number, y: number, n: number, color: string, speed: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const sp = speed * (0.6 + Math.random() * 0.5);
      sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.7, born: t, color, size: 1.6 + Math.random() * 2 });
    }
  };
  const pick = (k: number) => colors[k % colors.length];
  if (kind === 'challenge') burst(W / 2, H * 0.36, 48, pick(0), 190);
  const total = DURATION[kind];
  const step = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    if (kind !== 'challenge' && t >= nextBurst && t < total - 1.2) {
      const n = kind === 'finale' ? 70 : 46;
      burst(W * (0.2 + Math.random() * 0.6), H * (0.15 + Math.random() * 0.35), n, pick(bursts), kind === 'finale' ? 230 : 180);
      bursts++;
      nextBurst = t + (kind === 'finale' ? 0.32 : 0.55);
    }
    if (kind === 'finale' && t > 3.2 && t < total - 0.8) {
      for (let i = 0; i < 3; i++) sparks.push({ x: Math.random() * W, y: -6, vx: (Math.random() - 0.5) * 20, vy: 60 + Math.random() * 60, life: 2.4, born: t, color: '#FFD36E', size: 1.4 + Math.random() * 1.4 });
    }
    c.clearRect(0, 0, W, H);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      const age = t - p.born;
      if (age > p.life) { sparks.splice(i, 1); continue; }
      p.vy += 140 * dt;
      p.vx *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      c.globalAlpha = Math.max(0, 1 - age / p.life);
      c.fillStyle = p.color;
      c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    c.globalAlpha = 1;
    if (t < total || sparks.length) raf = requestAnimationFrame(step);
    else cv.remove();
  };
  raf = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(raf); cv.remove(); };
}
