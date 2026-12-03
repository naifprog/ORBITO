/**
 * Canvas 2D renderer. Pure presentation: reads simulation state, never changes it.
 * All art is drawn procedurally (original shapes). Every element has a distinct shape
 * or symbol in addition to its colour: star = 5-point star, hazard = spiked disc with ✕,
 * goal = ringed reactor, bubble = glossy circle, portal = dashed swirl + matching exit ring,
 * fan = zone with direction chevrons, platform = slab with up-chevrons, anchor = hexagon with letter.
 */
import { BALL_R, WORLD_H, WORLD_W, type SimState } from '../core/sim';
import type { LevelData } from '../core/types';
import type { HintState } from './hint';

export const COLORS = {
  sky: '#E4EFFB',
  orb: '#B097F4',
  orbDeep: '#7A5FD6',
  platform: '#E69F78',
  platformDeep: '#B96A45',
  reactor: '#6474B2',
  reactorDeep: '#3F4C86',
  star: '#E8B64F',
  starDeep: '#A87A1F',
  rope: '#3D4566',
  hazard: '#C8474F',
  hazardDeep: '#8A2830',
  fan: 'rgba(86, 170, 210, 0.16)',
  fanArrow: 'rgba(40, 120, 165, 0.75)',
  portal: '#4E9C8F',
  hint: '#F2A33A',
  shadow: 'rgba(40, 50, 90, 0.16)',
} as const;

export interface FadingRope { ax: number; ay: number; bx: number; by: number; born: number; id: string }
export interface Particle { x: number; y: number; vx: number; vy: number; born: number; life: number; color: string; size: number }

export interface RenderExtras {
  time: number; // seconds, real time, animation only
  hint: HintState | null;
  fading: FadingRope[];
  particles: Particle[];
  reducedMotion: boolean;
  trail: { x: number; y: number; t: number }[];
}

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  scale = 1;
  ox = 0;
  oy = 0;
  cssW = 0;
  cssH = 0;
  private dpr = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
  }

  /** Fit the 360×540 world into the given CSS box (letterboxed, centred). */
  resize(cssW: number, cssH: number, dpr: number): void {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = Math.min(3, Math.max(1, dpr));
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
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.cssW, this.cssH);
    c.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * this.ox, this.dpr * this.oy);

    this.drawBackdrop(ex.time, ex.reducedMotion);
    const hintAction = ex.hint?.action ?? null;
    const cueAlpha = ex.hint ? (ex.hint.cue === 'now' ? 1 : ex.hint.cue === 'soon' ? 0.25 + 0.5 * ex.hint.intensity : 0.35) : 0;

    level.fans.forEach((f) => this.drawFan(f, ex.time, ex.reducedMotion));
    level.platforms.forEach((p) => this.drawPlatform(p));
    level.portals.forEach((p, i) => this.drawPortal(p, s.portalUsed[i], ex.time, ex.reducedMotion));
    level.hazards.forEach((h) => this.drawHazard(h[0], h[1], h[2], ex.time, ex.reducedMotion));
    this.drawGoal(level.goal[0], level.goal[1], level.goal[2], ex.time, ex.reducedMotion);
    level.stars.forEach((st, i) => { if (!s.starsCollected[i]) this.drawStar(st[0], st[1], st[2], ex.time + i, ex.reducedMotion); });
    level.bubbles.forEach((b, i) => {
      if (!s.bubbleUsed[i]) this.drawBubble(b[0], b[1], b[2], hintAction === 'pop' ? cueAlpha : 0, ex.time);
    });

    // fading cut ropes
    for (const f of ex.fading) {
      const k = Math.min(1, (ex.time - f.born) / 0.45);
      const len = 1 - k;
      c.globalAlpha = 1 - k;
      this.drawChain(f.ax, f.ay, f.ax + (f.bx - f.ax) * len * 0.5, f.ay + (f.by - f.ay) * len * 0.5 + k * 12, 0);
      c.globalAlpha = 1;
    }

    // ropes (anchor -> orb)
    for (const r of level.ropes) {
      if (!s.ropes.includes(r[0])) continue;
      const glow = hintAction === `cut:${r[0]}` ? cueAlpha : 0;
      this.drawChain(r[1], r[2], s.px, s.py, glow);
    }
    for (const r of level.ropes) this.drawAnchor(r[1], r[2], r[0], s.ropes.includes(r[0]));

    // orb
    this.drawOrb(s.px, s.py, ex.time, ex.reducedMotion);
    if (s.mode === 'bubble' && s.activeBubble >= 0) {
      this.drawBubble(s.px, s.py, level.bubbles[s.activeBubble][2], hintAction === 'pop' ? cueAlpha : 0, ex.time);
    }

    // particles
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

    // swipe trail
    if (ex.trail.length > 1) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (let i = 1; i < ex.trail.length; i++) {
        const a = ex.trail[i - 1], b = ex.trail[i];
        const age = ex.time - b.t;
        if (age > 0.25) continue;
        c.strokeStyle = `rgba(255,255,255,${0.85 * (1 - age / 0.25)})`;
        c.lineWidth = 4 * (1 - age / 0.25) + 1;
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
    }
  }

  private drawBackdrop(time: number, still: boolean): void {
    const c = this.ctx;
    const g = c.createLinearGradient(0, 0, 0, WORLD_H);
    g.addColorStop(0, '#EEF5FD');
    g.addColorStop(1, COLORS.sky);
    c.fillStyle = g;
    roundRect(c, 0, 0, WORLD_W, WORLD_H, 18);
    c.fill();
    // floating geometric islands (decorative, deterministic)
    const shapes: [number, number, number, number][] = [[40, 470, 26, 3], [318, 70, 18, 6], [300, 480, 22, 4], [28, 200, 14, 5], [335, 300, 12, 3]];
    for (const [x, y, r, n] of shapes) {
      const bob = still ? 0 : Math.sin(time * 0.6 + x) * 3;
      c.fillStyle = 'rgba(100, 116, 178, 0.07)';
      polygon(c, x, y + bob, r, n, time * (still ? 0 : 0.05));
      c.fill();
    }
    c.strokeStyle = 'rgba(100, 116, 178, 0.18)';
    c.lineWidth = 1.5;
    roundRect(c, 0.75, 0.75, WORLD_W - 1.5, WORLD_H - 1.5, 18);
    c.stroke();
  }

  private drawFan(f: [number, number, number, number, number, number], time: number, still: boolean): void {
    const c = this.ctx;
    const [x1, y1, x2, y2, ax, ay] = f;
    c.fillStyle = COLORS.fan;
    roundRect(c, x1, y1, x2 - x1, y2 - y1, 8);
    c.fill();
    c.setLineDash([5, 5]);
    c.strokeStyle = 'rgba(40, 120, 165, 0.35)';
    c.lineWidth = 1;
    roundRect(c, x1, y1, x2 - x1, y2 - y1, 8);
    c.stroke();
    c.setLineDash([]);
    const ang = Math.atan2(ay, ax);
    const ux = Math.cos(ang), uy = Math.sin(ang);
    // animated chevrons along the flow direction
    const spacing = 26;
    const off = still ? 0 : (time * 40) % spacing;
    c.save();
    c.beginPath();
    c.rect(x1, y1, x2 - x1, y2 - y1);
    c.clip();
    c.strokeStyle = COLORS.fanArrow;
    c.lineWidth = 2.5;
    c.lineCap = 'round';
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
    const span = Math.hypot(x2 - x1, y2 - y1);
    const px = -uy, py = ux;
    const rows = Math.max(1, Math.floor((Math.abs(px) * (x2 - x1) + Math.abs(py) * (y2 - y1)) / 30));
    for (let r = 0; r < rows; r++) {
      const lat = (r - (rows - 1) / 2) * 30;
      for (let d = -span / 2 - spacing; d < span / 2 + spacing; d += spacing) {
        const t = d + off;
        const bx = cx + ux * t + px * lat, by = cy + uy * t + py * lat;
        c.beginPath();
        c.moveTo(bx - ux * 5 + px * 6, by - uy * 5 + py * 6);
        c.lineTo(bx + ux * 2, by + uy * 2);
        c.lineTo(bx - ux * 5 - px * 6, by - uy * 5 - py * 6);
        c.stroke();
      }
    }
    c.restore();
    // fan housing on the upwind edge
    const hx = ax > 0 ? x1 : ax < 0 ? x2 : cx;
    const hy = ay > 0 ? y1 : ay < 0 ? y2 : cy;
    c.fillStyle = '#5C6A8E';
    c.beginPath();
    c.arc(hx, hy, 9, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#DDE6F5';
    const spin = still ? 0 : time * 12;
    for (let k = 0; k < 3; k++) {
      const a = spin + (k * Math.PI * 2) / 3;
      c.beginPath();
      c.ellipse(hx + Math.cos(a) * 4, hy + Math.sin(a) * 4, 4, 1.8, a, 0, Math.PI * 2);
      c.fill();
    }
  }

  private drawPlatform(p: [number, number, number, number]): void {
    const c = this.ctx;
    const [x0, x1, y] = p;
    c.fillStyle = COLORS.shadow;
    roundRect(c, x0 + 3, y + 4, x1 - x0, 9, 4.5);
    c.fill();
    c.fillStyle = COLORS.platformDeep;
    roundRect(c, x0, y + 2, x1 - x0, 8, 4);
    c.fill();
    c.fillStyle = COLORS.platform;
    roundRect(c, x0, y, x1 - x0, 7, 3.5);
    c.fill();
    // bounce chevrons
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 1.5;
    for (let x = x0 + 14; x < x1 - 8; x += 22) {
      c.beginPath();
      c.moveTo(x - 4, y + 5);
      c.lineTo(x, y + 2);
      c.lineTo(x + 4, y + 5);
      c.stroke();
    }
  }

  private drawPortal(p: [number, number, number, number, number], used: boolean, time: number, still: boolean): void {
    const c = this.ctx;
    const [x, y, r, ex, ey] = p;
    c.globalAlpha = used ? 0.35 : 1;
    // link line (subtle, shows where it leads)
    c.setLineDash([3, 6]);
    c.strokeStyle = 'rgba(78, 156, 143, 0.35)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(ex, ey);
    c.stroke();
    c.setLineDash([]);
    for (const [cx, cy, entry] of [[x, y, true], [ex, ey, false]] as const) {
      const rot = still ? 0 : time * (entry ? 2 : -2);
      const g = c.createRadialGradient(cx, cy, 2, cx, cy, r);
      g.addColorStop(0, entry ? 'rgba(78,156,143,0.55)' : 'rgba(78,156,143,0.2)');
      g.addColorStop(1, 'rgba(78,156,143,0.05)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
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
      // symbol: entry = inward spiral, exit = outward dot ring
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

  private drawHazard(x: number, y: number, r: number, time: number, still: boolean): void {
    const c = this.ctx;
    const rot = still ? 0 : time * 0.8;
    c.fillStyle = COLORS.shadow;
    spikes(c, x + 3, y + 4, r, 12, rot);
    c.fill();
    c.fillStyle = COLORS.hazardDeep;
    spikes(c, x, y, r, 12, rot);
    c.fill();
    c.fillStyle = COLORS.hazard;
    c.beginPath();
    c.arc(x, y, r * 0.72, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#FFF';
    c.lineWidth = 3;
    c.lineCap = 'round';
    const k = r * 0.3;
    c.beginPath();
    c.moveTo(x - k, y - k); c.lineTo(x + k, y + k);
    c.moveTo(x + k, y - k); c.lineTo(x - k, y + k);
    c.stroke();
  }

  private drawGoal(x: number, y: number, r: number, time: number, still: boolean): void {
    const c = this.ctx;
    c.fillStyle = COLORS.shadow;
    c.beginPath();
    c.arc(x + 3, y + 4, r + 6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = COLORS.reactorDeep;
    c.beginPath();
    c.arc(x, y, r + 6, 0, Math.PI * 2);
    c.fill();
    const g = c.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, '#E9ECFF');
    g.addColorStop(0.45, '#9AA6E0');
    g.addColorStop(1, COLORS.reactor);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    // rotating segment ring
    const rot = still ? 0 : time * 1.2;
    c.strokeStyle = '#E9ECFF';
    c.lineWidth = 2.5;
    for (let k = 0; k < 4; k++) {
      const a = rot + (k * Math.PI) / 2;
      c.beginPath();
      c.arc(x, y, r + 3, a, a + 0.9);
      c.stroke();
    }
    // core
    const pulse = still ? 0 : Math.sin(time * 4) * 1.2;
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.arc(x, y, 4 + pulse, 0, Math.PI * 2);
    c.fill();
  }

  private drawStar(x: number, y: number, r: number, time: number, still: boolean): void {
    const c = this.ctx;
    const rot = still ? 0 : Math.sin(time * 2) * 0.2;
    const R = r + 3; // drawn slightly larger than the logical radius for legibility
    c.fillStyle = COLORS.shadow;
    star(c, x + 2, y + 3, R, rot);
    c.fill();
    c.fillStyle = COLORS.star;
    c.strokeStyle = COLORS.starDeep;
    c.lineWidth = 1.5;
    star(c, x, y, R, rot);
    c.fill();
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.beginPath();
    c.arc(x - R * 0.2, y - R * 0.25, R * 0.18, 0, Math.PI * 2);
    c.fill();
  }

  private drawBubble(x: number, y: number, r: number, glow: number, time: number): void {
    const c = this.ctx;
    if (glow > 0) {
      c.fillStyle = `rgba(242, 163, 58, ${0.45 * glow})`;
      c.beginPath();
      c.arc(x, y, r + 8 + Math.sin(time * 12) * 2 * glow, 0, Math.PI * 2);
      c.fill();
    }
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.7, 'rgba(180,215,250,0.25)');
    g.addColorStop(1, 'rgba(120,170,230,0.45)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(80,130,200,0.8)';
    c.lineWidth = 1.5;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.95)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, r * 0.72, -2.6, -1.9);
    c.stroke();
  }

  private drawChain(ax: number, ay: number, bx: number, by: number, glow: number): void {
    const c = this.ctx;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.5) return;
    if (glow > 0) {
      c.strokeStyle = `rgba(242, 163, 58, ${0.75 * glow})`;
      c.lineWidth = 10;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(ax, ay);
      c.lineTo(bx, by);
      c.stroke();
    }
    c.strokeStyle = COLORS.rope;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(ax, ay);
    c.lineTo(bx, by);
    c.stroke();
    // links
    const n = Math.max(2, Math.floor(len / 7));
    const ang = Math.atan2(by - ay, bx - ax);
    c.fillStyle = '#5A6488';
    for (let i = 1; i < n; i++) {
      const k = i / n;
      c.beginPath();
      c.ellipse(ax + (bx - ax) * k, ay + (by - ay) * k, 3.2, 1.9, ang + (i % 2 ? 0 : Math.PI / 2) * 0.0, 0, Math.PI * 2);
      c.fill();
    }
  }

  private drawAnchor(x: number, y: number, id: string, active: boolean): void {
    const c = this.ctx;
    c.globalAlpha = active ? 1 : 0.45;
    c.fillStyle = COLORS.shadow;
    polygon(c, x + 2, y + 3, 10, 6, Math.PI / 6);
    c.fill();
    c.fillStyle = '#4B557A';
    polygon(c, x, y, 10, 6, Math.PI / 6);
    c.fill();
    c.fillStyle = '#FFFFFF';
    c.font = '700 10px "Noto Sans Arabic", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.direction = 'ltr';
    c.fillText(id, x, y + 0.5);
    c.globalAlpha = 1;
  }

  private drawOrb(x: number, y: number, time: number, still: boolean): void {
    const c = this.ctx;
    c.fillStyle = COLORS.shadow;
    c.beginPath();
    c.arc(x + 3, y + 4, BALL_R, 0, Math.PI * 2);
    c.fill();
    const glow = c.createRadialGradient(x, y, BALL_R * 0.5, x, y, BALL_R * 2);
    glow.addColorStop(0, 'rgba(176,151,244,0.45)');
    glow.addColorStop(1, 'rgba(176,151,244,0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(x, y, BALL_R * 2, 0, Math.PI * 2);
    c.fill();
    const g = c.createRadialGradient(x - 3, y - 4, 1, x, y, BALL_R);
    g.addColorStop(0, '#F1ECFF');
    g.addColorStop(0.45, COLORS.orb);
    g.addColorStop(1, COLORS.orbDeep);
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, BALL_R, 0, Math.PI * 2);
    c.fill();
    // energy swirl
    const rot = still ? 0 : time * 3;
    c.strokeStyle = 'rgba(255,255,255,0.75)';
    c.lineWidth = 1.4;
    c.beginPath();
    c.arc(x, y, BALL_R * 0.55, rot, rot + 2.2);
    c.stroke();
  }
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

function polygon(c: CanvasRenderingContext2D, x: number, y: number, r: number, n: number, rot: number): void {
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i * Math.PI * 2) / n;
    if (i === 0) c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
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
