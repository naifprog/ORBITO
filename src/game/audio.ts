/**
 * Original sound effects synthesised at runtime with the Web Audio API (no audio files,
 * no network, no background music). Created lazily on the first user gesture.
 */
import { nativeBuzz } from '../platform/native.ts';
export type Sfx = 'cut' | 'star' | 'bounce' | 'bubble' | 'pop' | 'portal' | 'win' | 'fail' | 'tap' | 'shatter' | 'switchOn' | 'switchOff' | 'unlock';

export class Audio {
  enabled = true;
  private ctx: AudioContext | null = null;

  private context(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
        ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try { this.ctx = new AC(); } catch { return null; }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    return this.ctx;
  }

  /** Call from a user gesture so iOS/Android allow audio. */
  unlock(): void { this.context(); }

  suspend(): void { void this.ctx?.suspend().catch(() => undefined); }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number): void {
    const ctx = this.context();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain: number, freq: number): void {
    const ctx = this.context();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start();
  }

  play(s: Sfx): void {
    if (!this.enabled) return;
    switch (s) {
      case 'cut': this.noise(0.12, 0.5, 2400); this.tone(900, 0.08, 'triangle', 0.08, 0, 500); break;
      case 'star': this.tone(1046, 0.12, 'sine', 0.15); this.tone(1568, 0.18, 'sine', 0.12, 0.06); break;
      case 'bounce': this.tone(220, 0.14, 'sine', 0.2, 0, 330); break;
      case 'bubble': this.tone(400, 0.25, 'sine', 0.12, 0, 800); break;
      case 'pop': this.noise(0.06, 0.4, 1600); this.tone(1200, 0.05, 'square', 0.05); break;
      case 'portal': this.tone(300, 0.3, 'sawtooth', 0.05, 0, 1200); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.14, i * 0.09)); break;
      case 'fail': this.tone(300, 0.35, 'triangle', 0.14, 0, 120); break;
      case 'tap': this.tone(660, 0.05, 'sine', 0.06); break;
      case 'shatter': this.noise(0.22, 0.45, 5200); this.tone(2093, 0.12, 'triangle', 0.06); this.tone(2637, 0.1, 'triangle', 0.05, 0.04); break;
      case 'switchOn': this.tone(520, 0.07, 'square', 0.05); this.tone(780, 0.09, 'sine', 0.08, 0.05); break;
      case 'switchOff': this.tone(620, 0.07, 'square', 0.05); this.tone(390, 0.09, 'sine', 0.08, 0.05); break;
      case 'unlock': [784, 988, 1318].forEach((f, i) => this.tone(f, 0.16, 'sine', 0.1, 0.35 + i * 0.07)); break;
    }
  }
}

export class Haptics {
  enabled = true;
  buzz(ms: number | number[]): void {
    if (!this.enabled) return;
    if (nativeBuzz(ms)) return;
    try { (navigator as Navigator & { vibrate?: (p: number | number[]) => boolean }).vibrate?.(ms); } catch { /* unsupported */ }
  }
}
