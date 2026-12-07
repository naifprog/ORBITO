/**
 * Canvas 2D renderer. Pure presentation: reads simulation state, never changes it.
 * All art is drawn procedurally (original shapes) in the Orbito identity: a night sky per
 * sector, a violet orb with its own orbit ring, a cyan reactor, gold stars and anchors.
 * Every element has a distinct shape or symbol in addition to its colour: star = 5-point star,
 * hazard = spiked disc with ✕, mine = spiked disc on a dotted sweep track, goal = ringed reactor,
 * bubble = glossy circle, portal = swirl + matching exit ring, fan = zone with chevrons and a
 * round housing (switch fans: power symbol, dim and dashed when off), platform = slab with
 * up-chevrons, crystal = faceted glass slab, anchor = gold ring with its letter.
 */
import { BALL_R, WORLD_H, WORLD_W, hazardPos, type SimState } from '../core/sim.ts';
import type { Fan, Hazard, LevelData, Platform, Portal } from '../core/types.ts';
import type { HintState } from './hint.ts';

export const COLORS = {
  orb: '#A77DFF',
  orbLight: '#E6DAFF',
  orbDeep: '#5630C8',
  ring: '#4FF0DA',
  platform: '#FF9F6B',
  platformDeep: '#C2643A',
  crystal: '#8CF3FF',
  reactor: '#4FF0DA',
  reactorDeep: '#137A86',
  star: '#FFD36E',
  starDeep: '#B9852A',
  rope: '#F4E6C8',
  ropeDeep: '#B9A57E',
  anchor: '#FFD36E',
  hazard: '#FF4D6A',
  hazardDeep: '#8E1D33',
  mine: '#FF6BD0',
  mineDeep: '#7E1F68',
  portal: '#5CF2C8',
  hint: '#FFB84D',
  ink: '#140F3D',
} as const;

export const DEFAULT_THEME: [string, string, string] = ['#2A2470', '#120E3A', '#8E7BFF'];

export interface FadingRope { ax: number; ay: number; bx: number; by: number; born: number; id: string }
export interface Particle { x: number; y: number; vx: number; vy: number; born: number; life: number; color: string; size: number }

export interface RenderExtras {
  time: number; // seconds, real time, animation only
  hint: HintState | null;
  fading: FadingRope[];
  particles: Particle[];
  reducedMotion: boolean;
  trail: { x: number; y: number; t: number }[];
  theme?: [top: string, bottom: string, accent: string];
  /** cosmetic orb colours [light, mid, deep, glow rgb, ring] and motion trail (never affect play) */
  skin?: [string, string, string, string, string];
  trailStyle?: { rgb: string; length: number };
  /** sector index (0–9): picks the sector's backdrop motif */
  motif?: number;
  /** 0..1 screen shake after a failure */
  shake?: number;
  /** 0..1 reactor charge-up after a win */
  charge?: number;
  /** hint step 2: predicted orb path after the suggested action (world units) */
  hintPath?: [number, number][] | null;
  /** 0..1 remaining reading pause before a moving level starts (1 = just opened) */
  countdown?: number;
}

/** World position of a fan's housing (its toggle button for switch fans). */
export function fanButton(f: Fan): { x: number; y: number } {
  const [x1, y1, x2, y2, ax, ay] = f;
  const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
  // Housing on the upwind edge, pulled inside the zone so it is always on screen.
  const x = ax > 0 ? x1 + 14 : ax < 0 ? x2 - 14 : cx;
  const y = ay > 0 ? y1 + 14 : ay < 0 ? y2 - 14 : cy;
  return { x: Math.max(16, Math.min(WORLD_W - 16, x)), y: Math.max(16, Math.min(WORLD_H - 16, y)) };
}
export const FAN_BUTTON_R = 13;

/** Deterministic star field (x, y, r, phase). */
const SKY: [number, number, number, number][] = (() => {
  const out: [number, number, number, number][] = [];
  let h = 0x9e3779b9;
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  for (let i = 0; i < 70; i++) out.push([rnd() * WORLD_W, rnd() * WORLD_H, 0.5 + rnd() * 1.3, rnd() * 6.28]);
  return out;
})();

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  scale = 1;
  ox = 0;
  oy = 0;
  cssW = 0;
  cssH = 0;
  private dpr = 1;
  /** Pre-rendered static backdrop (gradient, nebulae, frame) at device resolution. */
  private bg: HTMLCanvasElement | null = null;
  private bgKey = '';

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
  }

  /** Fit the 360×540 world into the given CSS box (letterboxed, centred). */
  resize(cssW: number, cssH: number, dpr: number): void {
    this.cssW = cssW;
    this.cssH = cssH;
    // 2× is visually indistinguishable on phones and halves the fill cost of 3× screens.
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.scale = Math.min(cssW / WORLD_W, cssH / WORLD_H);
    this.ox = (cssW - WORLD_W * this.scale) / 2;
    this.oy = (cssH - WORLD_H * this.scale) / 2;
  }

  /** CSS pixel (relative to canvas) -> world units. */
  toWorld(x: number, y: number): { x: number; y: number } {
    return { x: (x - this.ox) / this.scale, y: (y - this.oy) / this.scale };
  }

  draw(level: LevelData, s: SimState, ex: RenderExtras): void {
    const c = this.ctx;
    const theme = ex.theme ?? DEFAULT_THEME;
    const still = ex.reducedMotion;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.cssW, this.cssH);
    let sx = 0, sy = 0;
    if (ex.shake && !still) {
      sx = Math.sin(ex.time * 70) * 4 * ex.shake;
      sy = Math.cos(ex.time * 53) * 3 * ex.shake;
    }
    c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * (this.ox + sx), this.dpr * (this.oy + sy));

    this.drawBackdrop(theme, ex.time, still, ex.motif ?? -1);
    const hintAction = ex.hint?.action ?? null;
    const cueAlpha = ex.hint ? (ex.hint.cue === 'now' ? 1 : ex.hint.cue === 'soon' ? 0.25 + 0.5 * ex.hint.intensity : 0.35) : 0;

    level.fans.forEach((f, i) => this.drawFan(f, s.fanOn[i] ?? true, hintAction === `fan:${i}` ? cueAlpha : 0, ex.time, still));
    level.platforms.forEach((p, i) => { if (!s.platformBroken[i]) this.drawPlatform(p, ex.time, still); });
    level.portals.forEach((p, i) => this.drawPortal(p, s.portalUsed[i], ex.time, still));
    level.hazards.forEach((h) => this.drawHazard(h, s.tick, ex.time, still));
    this.drawGoal(level.goal[0], level.goal[1], level.goal[2], ex.time, still, ex.charge ?? 0);
    level.stars.forEach((st, i) => { if (!s.starsCollected[i]) this.drawStar(st[0], st[1], st[2], ex.time + i * 1.7, still); });
    level.bubbles.forEach((b, i) => {
      if (!s.bubbleUsed[i]) this.drawBubble(b[0], b[1], b[2], hintAction === 'pop' ? cueAlpha : 0, ex.time);
    });

    // fading cut ropes
    for (const f of ex.fading) {
      const k = Math.min(1, (ex.time - f.born) / 0.45);
      const len = 1 - k;
      c.globalAlpha = 1 - k;
      this.drawRope(f.ax, f.ay, f.ax + (f.bx - f.ax) * len * 0.5, f.ay + (f.by - f.ay) * len * 0.5 + k * 12, 0, ex.time);
      c.globalAlpha = 1;
    }
    for (const r of level.ropes) {
      if (!s.ropes.includes(r[0])) continue;
      this.drawRope(r[1], r[2], s.px, s.py, hintAction === `cut:${r[0]}` ? cueAlpha : 0, ex.time);
    }
    for (const r of level.ropes) this.drawAnchor(r[1], r[2], r[0], s.ropes.includes(r[0]));

    if (ex.hintPath && ex.hintPath.length > 1) this.drawHintPath(ex.hintPath, ex.time, still);
    this.drawOrb(s.px, s.py, s.vx, s.vy, ex.time, still, ex.skin ?? DEFAULT_SKIN, ex.trailStyle ?? DEFAULT_TRAIL);
    if (ex.countdown && ex.countdown > 0) this.drawCountdown(s.px, s.py, ex.countdown);
    if (s.mode === 'bubble' && s.activeBubble >= 0) {
      this.drawBubble(s.px, s.py, level.bubbles[s.activeBubble][2], hintAction === 'pop' ? cueAlpha : 0, ex.time);
    }

    // particles (additive glow)
    c.globalCompositeOperation = 'lighter';
    for (const p of ex.particles) {
      const k = (ex.time - p.born) / p.life;
      if (k < 0 || k > 1) continue;
      const dt = ex.time - p.born;
      c.globalAlpha = 1 - k;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x + p.vx * dt, p.y + p.vy * dt + 60 * dt * dt, p.size * (1 - k * 0.5), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';

    // swipe trail (a blade of light)
    if (ex.trail.length > 1) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (let i = 1; i < ex.trail.length; i++) {
        const a = ex.trail[i - 1], b = ex.trail[i];
        const age = ex.time - b.t;
        if (age > 0.25) continue;
        const k = 1 - age / 0.25;
        c.strokeStyle = `rgba(160, 255, 240, ${0.35 * k})`;
        c.lineWidth = 9 * k + 2;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.strokeStyle = `rgba(255, 255, 255, ${0.95 * k})`;
        c.lineWidth = 3 * k + 1;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      }
    }
  }

  private drawBackdrop(theme: [string, string, string], time: number, still: boolean, motif: number): void {
    const c = this.ctx;
    const pxScale = this.dpr * this.scale;
    const key = `${theme.join()}|${motif}|${pxScale.toFixed(4)}`;
    if (key !== this.bgKey || !this.bg) {
      this.bg = this.paintBackdrop(theme, pxScale, motif);
      this.bgKey = key;
    }
    c.drawImage(this.bg, -2, -2, WORLD_W + 4, WORLD_H + 4);
    // twinkling star field (cheap: 70 tiny squares)
    c.fillStyle = '#FFFFFF';
    for (const [x, y, r, ph] of SKY) {
      c.globalAlpha = still ? 0.45 : 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(time * 1.3 + ph));
      c.fillRect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
    }
    c.globalAlpha = 1;
  }

  /** The static part of the backdrop, painted once per theme/size into an offscreen canvas. */
  private paintBackdrop([top, bottom, accent]: [string, string, string], pxScale: number, motif = -1): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil((WORLD_W + 4) * pxScale));
    cv.height = Math.max(1, Math.ceil((WORLD_H + 4) * pxScale));
    const c = cv.getContext('2d')!;
    c.setTransform(cv.width / (WORLD_W + 4), 0, 0, cv.height / (WORLD_H + 4), 2 * cv.width / (WORLD_W + 4), 2 * cv.height / (WORLD_H + 4));
    c.save();
    roundRect(c, 0, 0, WORLD_W, WORLD_H, 22);
    c.clip();
    const g = c.createLinearGradient(0, 0, 0, WORLD_H);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fillRect(0, 0, WORLD_W, WORLD_H);
    // nebula clouds
    for (const [x, y, r, a] of [[60, 120, 170, 0.18], [300, 380, 190, 0.14], [200, 520, 150, 0.1]] as const) {
      const n = c.createRadialGradient(x, y, 0, x, y, r);
      n.addColorStop(0, withAlpha(accent, a));
      n.addColorStop(1, withAlpha(accent, 0));
      c.fillStyle = n;
      c.fillRect(0, 0, WORLD_W, WORLD_H);
    }
    paintMotif(c, motif, accent);
    c.restore();
    c.strokeStyle = withAlpha(accent, 0.35);
    c.lineWidth = 1.5;
    roundRect(c, 0.75, 0.75, WORLD_W - 1.5, WORLD_H - 1.5, 22);
    c.stroke();
    return cv;
  }

  private drawFan(f: Fan, on: boolean, glow: number, time: number, still: boolean): void {
    const c = this.ctx;
    const [x1, y1, x2, y2, ax, ay, mode = 0] = f;
    const sw = mode > 0;
    c.fillStyle = on ? 'rgba(95, 214, 240, 0.12)' : 'rgba(160, 170, 210, 0.05)';
    roundRect(c, x1, y1, x2 - x1, y2 - y1, 10);
    c.fill();
    c.setLineDash(on ? [6, 5] : [3, 6]);
    c.strokeStyle = on ? 'rgba(95, 214, 240, 0.45)' : 'rgba(160, 170, 210, 0.3)';
    c.lineWidth = 1.2;
    roundRect(c, x1, y1, x2 - x1, y2 - y1, 10);
    c.stroke();
    c.setLineDash([]);
    const ang = Math.atan2(ay, ax);
    const ux = Math.cos(ang), uy = Math.sin(ang);
    if (on) {
      const spacing = 26;
      const off = still ? 0 : (time * 46) % spacing;
      c.save();
      c.beginPath();
      c.rect(x1, y1, x2 - x1, y2 - y1);
      c.clip();
      c.strokeStyle = 'rgba(140, 236, 255, 0.75)';
      c.lineWidth = 2.4;
      c.lineCap = 'round';
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
      const span = Math.hypot(x2 - x1, y2 - y1);
      const px = -uy, py = ux;
      const rows = Math.max(1, Math.floor((Math.abs(px) * (x2 - x1) + Math.abs(py) * (y2 - y1)) / 30));
      c.beginPath(); // all chevrons in one path: one stroke per fan
      for (let r = 0; r < rows; r++) {
        const lat = (r - (rows - 1) / 2) * 30;
        for (let d = -span / 2 - spacing; d < span / 2 + spacing; d += spacing) {
          const t = d + off;
          const bx = cx + ux * t + px * lat, by = cy + uy * t + py * lat;
          c.moveTo(bx - ux * 5 + px * 6, by - uy * 5 + py * 6);
          c.lineTo(bx + ux * 2, by + uy * 2);
          c.lineTo(bx - ux * 5 - px * 6, by - uy * 5 - py * 6);
        }
      }
      c.stroke();
      c.restore();
    }
    // housing / switch button
    const { x: hx, y: hy } = fanButton(f);
    if (glow > 0) {
      c.fillStyle = withAlpha(COLORS.hint, 0.5 * glow);
      c.beginPath();
      c.arc(hx, hy, FAN_BUTTON_R + 7 + Math.sin(time * 12) * 2 * glow, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = sw ? (on ? '#1B6E80' : '#3A3F66') : '#2A3A66';
    c.strokeStyle = sw ? (on ? '#8CF3FF' : '#8C93C4') : 'rgba(140, 236, 255, 0.6)';
    c.lineWidth = sw ? 2.4 : 1.5;
    c.beginPath();
    c.arc(hx, hy, sw ? FAN_BUTTON_R : 10, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    if (sw) {
      // power symbol
      c.strokeStyle = on ? '#FFFFFF' : '#B8BEE6';
      c.lineWidth = 2.2;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(hx, hy + 0.5, 6, -Math.PI / 2 + 0.7, -Math.PI / 2 - 0.7 + Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.moveTo(hx, hy - 7.5);
      c.lineTo(hx, hy - 1.5);
      c.stroke();
    } else {
      c.fillStyle = '#DDF8FF';
      const spin = still ? 0 : time * 12;
      for (let k = 0; k < 3; k++) {
        const a = spin + (k * Math.PI * 2) / 3;
        c.beginPath();
        c.ellipse(hx + Math.cos(a) * 4, hy + Math.sin(a) * 4, 4, 1.8, a, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  private drawPlatform(p: Platform, time: number, still: boolean): void {
    const c = this.ctx;
    const [x0, x1, y, , kind = 0] = p;
    if (kind === 1) {
      // crystal: faceted translucent glass with a shimmer
      const g = c.createLinearGradient(x0, y, x1, y + 8);
      g.addColorStop(0, 'rgba(140, 243, 255, 0.85)');
      g.addColorStop(0.5, 'rgba(200, 250, 255, 0.55)');
      g.addColorStop(1, 'rgba(110, 200, 255, 0.85)');
      c.fillStyle = 'rgba(140, 243, 255, 0.18)';
      roundRect(c, x0 - 3, y - 3, x1 - x0 + 6, 14, 6);
      c.fill();
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(x0, y + 4);
      c.lineTo(x0 + 6, y);
      c.lineTo(x1 - 6, y);
      c.lineTo(x1, y + 4);
      c.lineTo(x1 - 6, y + 8);
      c.lineTo(x0 + 6, y + 8);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 1;
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.6)';
      for (let x = x0 + 12; x < x1 - 8; x += 16) {
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + 5, y + 8); c.stroke();
      }
      const sh = still ? 0.5 : (time * 0.6) % 1;
      const sx = x0 + (x1 - x0) * sh;
      c.fillStyle = 'rgba(255,255,255,0.7)';
      c.fillRect(sx - 1.5, y + 1, 3, 6);
      return;
    }
    c.fillStyle = 'rgba(255, 159, 107, 0.18)';
    roundRect(c, x0 - 3, y - 3, x1 - x0 + 6, 15, 7);
    c.fill();
    c.fillStyle = COLORS.platformDeep;
    roundRect(c, x0, y + 2, x1 - x0, 8, 4);
    c.fill();
    c.fillStyle = COLORS.platform;
    roundRect(c, x0, y, x1 - x0, 7, 3.5);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = 1.5;
    for (let x = x0 + 14; x < x1 - 8; x += 22) {
      c.beginPath();
      c.moveTo(x - 4, y + 5);
      c.lineTo(x, y + 2);
      c.lineTo(x + 4, y + 5);
      c.stroke();
    }
  }

  private drawPortal(p: Portal, used: boolean, time: number, still: boolean): void {
    const c = this.ctx;
    const [x, y, r, ex, ey] = p;
    c.globalAlpha = used ? 0.35 : 1;
    c.setLineDash([3, 6]);
    c.strokeStyle = 'rgba(92, 242, 200, 0.3)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(ex, ey);
    c.stroke();
    c.setLineDash([]);
    for (const [cx, cy, entry] of [[x, y, true], [ex, ey, false]] as const) {
      const rot = still ? 0 : time * (entry ? 2 : -2);
      const g = c.createRadialGradient(cx, cy, 2, cx, cy, r + 6);
      g.addColorStop(0, entry ? 'rgba(92,242,200,0.55)' : 'rgba(92,242,200,0.25)');
      g.addColorStop(1, 'rgba(92,242,200,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(cx, cy, r + 6, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = COLORS.portal;
      c.lineWidth = 3;
      c.setLineDash(entry ? [8, 5] : [3, 4]);
      c.lineDashOffset = -rot * 6;
      c.beginPath();
      c.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.lineDashOffset = 0;
      c.lineWidth = 2;
      c.beginPath();
      for (let a = 0; a < Math.PI * 3; a += 0.2) {
        const rr = (entry ? 1 - a / (Math.PI * 3) : a / (Math.PI * 3)) * (r - 6);
        const px = cx + Math.cos(a + rot) * rr, py = cy + Math.sin(a + rot) * rr;
        if (a === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  private drawHazard(h: Hazard, tick: number, time: number, still: boolean): void {
    const c = this.ctx;
    const mine = !!h[5];
    const [x, y] = hazardPos(h, tick);
    const r = h[2];
    if (mine) {
      // sweep track: shows the whole path of the mine, so its motion is always readable
      const dx = h[3] ?? 0, dy = h[4] ?? 0;
      c.strokeStyle = 'rgba(255, 107, 208, 0.35)';
      c.setLineDash([2, 5]);
      c.lineWidth = 2;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(h[0] - dx, h[1] - dy);
      c.lineTo(h[0] + dx, h[1] + dy);
      c.stroke();
      c.setLineDash([]);
      for (const k of [-1, 1]) {
        c.fillStyle = 'rgba(255, 107, 208, 0.5)';
        c.beginPath();
        c.arc(h[0] + dx * k, h[1] + dy * k, 2.5, 0, Math.PI * 2);
        c.fill();
      }
    }
    const main = mine ? COLORS.mine : COLORS.hazard;
    const deep = mine ? COLORS.mineDeep : COLORS.hazardDeep;
    const glow = c.createRadialGradient(x, y, r * 0.4, x, y, r * 1.8);
    glow.addColorStop(0, withAlpha(main, 0.45));
    glow.addColorStop(1, withAlpha(main, 0));
    c.fillStyle = glow;
    c.beginPath();
    c.arc(x, y, r * 1.8, 0, Math.PI * 2);
    c.fill();
    const rot = still ? 0 : time * (mine ? -1.6 : 0.8);
    c.fillStyle = deep;
    spikes(c, x, y, r, mine ? 8 : 12, rot);
    c.fill();
    c.fillStyle = main;
    c.beginPath();
    c.arc(x, y, r * 0.7, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#FFF';
    c.lineWidth = 2.6;
    c.lineCap = 'round';
    const k = r * 0.28;
    c.beginPath();
    c.moveTo(x - k, y - k); c.lineTo(x + k, y + k);
    c.moveTo(x + k, y - k); c.lineTo(x - k, y + k);
    c.stroke();
  }

  private drawGoal(x: number, y: number, r: number, time: number, still: boolean, charge: number): void {
    const c = this.ctx;
    const pulse = still ? 0 : Math.sin(time * 3) * 0.5 + 0.5;
    const halo = c.createRadialGradient(x, y, r * 0.5, x, y, r * 2.4 + charge * 30);
    halo.addColorStop(0, withAlpha(COLORS.reactor, 0.35 + 0.15 * pulse + 0.4 * charge));
    halo.addColorStop(1, withAlpha(COLORS.reactor, 0));
    c.fillStyle = halo;
    c.beginPath();
    c.arc(x, y, r * 2.4 + charge * 30, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0D2E46';
    c.beginPath();
    c.arc(x, y, r + 6, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = COLORS.reactorDeep;
    c.lineWidth = 2;
    c.stroke();
    const g = c.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.35, '#B6FFF4');
    g.addColorStop(1, '#1AA8A8');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    const rot = still ? 0 : time * (1.2 + charge * 6);
    c.strokeStyle = '#E8FFFC';
    c.lineWidth = 2.5;
    c.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const a = rot + (k * Math.PI) / 2;
      c.beginPath();
      c.arc(x, y, r + 3, a, a + 0.9);
      c.stroke();
    }
    c.strokeStyle = withAlpha('#E8FFFC', 0.5);
    c.lineWidth = 1.2;
    for (let k = 0; k < 3; k++) {
      const a = -rot * 1.4 + (k * Math.PI * 2) / 3;
      c.beginPath();
      c.arc(x, y, r * 0.62, a, a + 1.2);
      c.stroke();
    }
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.arc(x, y, 3.5 + pulse * 1.4 + charge * 4, 0, Math.PI * 2);
    c.fill();
  }

  private drawStar(x: number, y: number, r: number, time: number, still: boolean): void {
    const c = this.ctx;
    const rot = still ? 0 : Math.sin(time * 2) * 0.2;
    const R = r + 3; // drawn slightly larger than the logical radius for legibility
    const glow = c.createRadialGradient(x, y, 1, x, y, R * 2.2);
    glow.addColorStop(0, 'rgba(255, 211, 110, 0.5)');
    glow.addColorStop(1, 'rgba(255, 211, 110, 0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(x, y, R * 2.2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = COLORS.star;
    c.strokeStyle = COLORS.starDeep;
    c.lineWidth = 1.3;
    star(c, x, y, R, rot);
    c.fill();
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.beginPath();
    c.arc(x - R * 0.2, y - R * 0.25, R * 0.18, 0, Math.PI * 2);
    c.fill();
  }

  private drawBubble(x: number, y: number, r: number, glow: number, time: number): void {
    const c = this.ctx;
    if (glow > 0) {
      c.fillStyle = withAlpha(COLORS.hint, 0.45 * glow);
      c.beginPath();
      c.arc(x, y, r + 8 + Math.sin(time * 12) * 2 * glow, 0, Math.PI * 2);
      c.fill();
    }
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.45)');
    g.addColorStop(0.7, 'rgba(150,200,255,0.12)');
    g.addColorStop(1, 'rgba(150,210,255,0.45)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(190,225,255,0.9)';
    c.lineWidth = 1.5;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.95)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, r * 0.72, -2.6, -1.9);
    c.stroke();
  }

  private drawRope(ax: number, ay: number, bx: number, by: number, glow: number, time: number): void {
    const c = this.ctx;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.5) return;
    c.lineCap = 'round';
    if (glow > 0) {
      c.strokeStyle = withAlpha(COLORS.hint, 0.75 * glow);
      c.lineWidth = 10 + Math.sin(time * 12) * 2 * glow;
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
    }
    c.strokeStyle = COLORS.ropeDeep;
    c.lineWidth = 3.4;
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
    c.strokeStyle = COLORS.rope;
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
    // braid marks
    const n = Math.max(2, Math.floor(len / 6));
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    c.strokeStyle = COLORS.ropeDeep;
    c.lineWidth = 1;
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const px = ax + (bx - ax) * k, py = ay + (by - ay) * k;
      c.beginPath();
      c.moveTo(px - uy * 1.6 - ux * 1.2, py + ux * 1.6 - uy * 1.2);
      c.lineTo(px + uy * 1.6 + ux * 1.2, py - ux * 1.6 + uy * 1.2);
      c.stroke();
    }
  }

  private drawAnchor(x: number, y: number, id: string, active: boolean): void {
    const c = this.ctx;
    c.globalAlpha = active ? 1 : 0.4;
    c.fillStyle = 'rgba(255, 211, 110, 0.25)';
    c.beginPath();
    c.arc(x, y, 14, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = COLORS.anchor;
    c.beginPath();
    c.arc(x, y, 10, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = COLORS.ink;
    c.beginPath();
    c.arc(x, y, 6.6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#FFE7A8';
    c.font = '700 9px "Noto Sans Arabic", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.direction = 'ltr';
    c.fillText(id, x, y + 0.5);
    c.globalAlpha = 1;
  }

  /** Dotted preview of where the orb will go (hint step 2). Drawn faintly so the puzzle stays readable. */
  private drawHintPath(pts: [number, number][], time: number, still: boolean): void {
    const c = this.ctx;
    c.save();
    c.strokeStyle = withAlpha(COLORS.hint, 0.7);
    c.lineWidth = 2;
    c.setLineDash([2, 6]);
    c.lineDashOffset = still ? 0 : -time * 24;
    c.lineCap = 'round';
    c.beginPath();
    pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
    const [ex, ey] = pts[pts.length - 1];
    c.setLineDash([]);
    c.fillStyle = withAlpha(COLORS.hint, 0.85);
    c.beginPath();
    c.arc(ex, ey, 3.5, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  /** Reading pause before a moving level starts: a ring around the orb that closes. */
  private drawCountdown(x: number, y: number, k: number): void {
    const c = this.ctx;
    c.save();
    c.strokeStyle = withAlpha(COLORS.hint, 0.9);
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(x, y, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    c.stroke();
    c.restore();
  }

  private drawOrb(x: number, y: number, vx: number, vy: number, time: number, still: boolean,
    [light, mid, deep, glowRgb, ring]: [string, string, string, string, string], trail: { rgb: string; length: number }): void {
    const c = this.ctx;
    // motion streak (cosmetic trail)
    const sp = Math.hypot(vx, vy);
    if (!still && sp > 60) {
      const k = Math.min(1, sp / 600);
      const tx = x - (vx / sp) * 26 * k * trail.length, ty = y - (vy / sp) * 26 * k * trail.length;
      const g = c.createLinearGradient(x, y, tx, ty);
      g.addColorStop(0, `rgba(${trail.rgb},0.45)`);
      g.addColorStop(1, `rgba(${trail.rgb},0)`);
      c.strokeStyle = g;
      c.lineWidth = BALL_R * 1.6;
      c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(tx, ty); c.stroke();
    }
    const glow = c.createRadialGradient(x, y, BALL_R * 0.5, x, y, BALL_R * 2.6);
    glow.addColorStop(0, `rgba(${glowRgb},0.6)`);
    glow.addColorStop(1, `rgba(${glowRgb},0)`);
    c.fillStyle = glow;
    c.beginPath();
    c.arc(x, y, BALL_R * 2.6, 0, Math.PI * 2);
    c.fill();
    // orbit ring, back half
    const tilt = -0.35;
    const spin = still ? 0 : time * 2.2;
    c.strokeStyle = withAlpha(ring, 0.55);
    c.lineWidth = 1.8;
    c.beginPath();
    c.ellipse(x, y, BALL_R * 1.75, BALL_R * 0.55, tilt, Math.PI, Math.PI * 2);
    c.stroke();
    const g = c.createRadialGradient(x - 3, y - 4, 1, x, y, BALL_R);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.3, light);
    g.addColorStop(0.7, mid);
    g.addColorStop(1, deep);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, BALL_R, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(x, y, BALL_R * 0.62, -2.6, -1.4);
    c.stroke();
    // orbit ring, front half + a travelling spark
    c.strokeStyle = ring;
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(x, y, BALL_R * 1.75, BALL_R * 0.55, tilt, 0, Math.PI);
    c.stroke();
    const a = spin % (Math.PI * 2);
    const ex = Math.cos(a) * BALL_R * 1.75, ey = Math.sin(a) * BALL_R * 0.55;
    const px = x + ex * Math.cos(tilt) - ey * Math.sin(tilt), py = y + ex * Math.sin(tilt) + ey * Math.cos(tilt);
    if (Math.sin(a) > 0 || still) {
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(px, py, 1.8, 0, Math.PI * 2);
      c.fill();
    }
  }
}

const DEFAULT_SKIN: [string, string, string, string, string] = [COLORS.orbLight, COLORS.orb, COLORS.orbDeep, '167,125,255', COLORS.ring];
const DEFAULT_TRAIL = { rgb: '167,125,255', length: 1 };

function withAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(1, a))})`;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

function star(c: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot - Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    if (i === 0) c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
}

function spikes(c: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, rot: number): void {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n;
    const rr = i % 2 ? r * 0.8 : r;
    if (i === 0) c.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
}

/**
 * Each sector's own backdrop motif: faint (≤ 0.16 alpha) so the puzzle stays readable,
 * painted once into the cached backdrop, so it costs nothing per frame.
 */
export const MOTIFS = ['orbits', 'streams', 'circuit', 'crystals', 'minefield', 'twin', 'storm', 'spiral', 'halo', 'reactor'] as const;

function paintMotif(c: CanvasRenderingContext2D, motif: number, accent: string): void {
  if (motif < 0 || motif >= MOTIFS.length) return;
  const W = WORLD_W, H = WORLD_H;
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const line = (a: number, w = 1.2) => { c.strokeStyle = withAlpha(accent, a); c.lineWidth = w; };
  switch (MOTIFS[motif]) {
    case 'orbits': { // tilted orbit ellipses around a far planet
      line(0.13);
      for (const r of [70, 120, 175, 235]) { c.beginPath(); c.ellipse(W * 0.72, H * 0.22, r, r * 0.38, -0.35, 0, Math.PI * 2); c.stroke(); }
      c.fillStyle = withAlpha(accent, 0.16); c.beginPath(); c.arc(W * 0.72, H * 0.22, 16, 0, Math.PI * 2); c.fill();
      break;
    }
    case 'streams': { // soft wind streamlines
      line(0.12, 1.6);
      for (let k = 0; k < 9; k++) {
        const y0 = 40 + k * 58;
        c.beginPath();
        for (let x = -10; x <= W + 10; x += 10) { const y = y0 + Math.sin(x / 48 + k * 1.3) * 12; if (x === -10) c.moveTo(x, y); else c.lineTo(x, y); }
        c.stroke();
      }
      break;
    }
    case 'circuit': { // circuit traces with nodes
      line(0.12, 1.4);
      c.fillStyle = withAlpha(accent, 0.18);
      for (let k = 0; k < 11; k++) {
        const x = (k * 97) % W, y = 30 + ((k * 173) % (H - 60));
        const x2 = x + (k % 2 ? 60 : -60), y2 = y + 40;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y); c.lineTo(x2, y2); c.stroke();
        c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.arc(x2, y2, 3, 0, Math.PI * 2); c.fill();
      }
      break;
    }
    case 'crystals': { // faceted crystal silhouettes rising from the floor and hanging from the ceiling
      c.fillStyle = withAlpha(accent, 0.09);
      line(0.16);
      const shard = (x: number, base: number, h: number, w: number) => {
        c.beginPath(); c.moveTo(x - w, base); c.lineTo(x - w * 0.4, base - h); c.lineTo(x + w * 0.2, base - h * 1.12); c.lineTo(x + w, base); c.closePath(); c.fill(); c.stroke();
      };
      for (const [x, h, w] of [[30, 70, 16], [62, 42, 11], [300, 85, 18], [334, 50, 12], [180, 30, 9]]) shard(x, H + 2, h, w);
      for (const [x, h, w] of [[110, -44, 12], [250, -60, 14]]) shard(x, -2, h, w);
      break;
    }
    case 'minefield': { // faint warning dots in a loose hex grid
      c.fillStyle = withAlpha(accent, 0.12);
      for (let row = 0; row < 12; row++) for (let col = 0; col < 8; col++) {
        const x = col * 50 + (row % 2 ? 25 : 0), y = row * 48 + 18;
        if ((row * 7 + col * 3) % 5 === 0) { c.beginPath(); c.arc(x, y, 2.4, 0, Math.PI * 2); c.fill(); }
      }
      line(0.1, 6);
      c.setLineDash([14, 14]);
      c.beginPath(); c.moveTo(-10, H - 14); c.lineTo(W + 10, H - 14); c.stroke();
      c.setLineDash([]);
      break;
    }
    case 'twin': { // two moons and an observatory arc
      c.fillStyle = withAlpha(accent, 0.14);
      c.beginPath(); c.arc(W * 0.22, H * 0.16, 26, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(W * 0.8, H * 0.1, 15, 0, Math.PI * 2); c.fill();
      line(0.12);
      for (const r of [140, 158]) { c.beginPath(); c.arc(W / 2, H + 40, r, Math.PI * 1.08, Math.PI * 1.92); c.stroke(); }
      break;
    }
    case 'storm': { // diagonal storm bands and a lightning fork
      line(0.09, 10);
      for (let k = -2; k < 7; k++) { c.beginPath(); c.moveTo(k * 70, 0); c.lineTo(k * 70 + 160, H); c.stroke(); }
      line(0.16, 1.6);
      c.beginPath(); c.moveTo(290, 0); c.lineTo(270, 70); c.lineTo(292, 80); c.lineTo(262, 170); c.stroke();
      break;
    }
    case 'spiral': { // nebula spiral arms
      line(0.12, 2);
      for (let arm = 0; arm < 3; arm++) {
        c.beginPath();
        for (let t = 0; t < 5.5; t += 0.08) {
          const r = 12 + t * 34, a = t + arm * (Math.PI * 2 / 3);
          const x = W / 2 + Math.cos(a) * r, y = H * 0.45 + Math.sin(a) * r * 0.8;
          if (t === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.stroke();
      }
      break;
    }
    case 'halo': { // a golden halo with rays
      line(0.15, 2);
      c.beginPath(); c.arc(W / 2, H * 0.3, 120, 0, Math.PI * 2); c.stroke();
      line(0.08, 1.2);
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        c.beginPath(); c.moveTo(W / 2 + Math.cos(a) * 130, H * 0.3 + Math.sin(a) * 130); c.lineTo(W / 2 + Math.cos(a) * 170, H * 0.3 + Math.sin(a) * 170); c.stroke();
      }
      break;
    }
    case 'reactor': { // reactor core: nested hexagons and a glow from below
      const g = c.createRadialGradient(W / 2, H + 30, 0, W / 2, H + 30, 230);
      g.addColorStop(0, withAlpha(accent, 0.22));
      g.addColorStop(1, withAlpha(accent, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      line(0.13, 1.4);
      for (const r of [60, 100, 145]) {
        c.beginPath();
        for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI * 2 + Math.PI / 6; const x = W / 2 + Math.cos(a) * r, y = H + 10 + Math.sin(a) * r; if (k === 0) c.moveTo(x, y); else c.lineTo(x, y); }
        c.stroke();
      }
      break;
    }
  }
  c.restore();
}
