/**
 * Application shell: screens (home, levels, settings, game), overlays (pause, win, fail,
 * confirm) and wiring between the pure engine, renderer, audio, haptics and save.
 */
import { TICKS_PER_SECOND } from '../core/sim';
import type { Action, TimedAction } from '../core/types';
import { swipeCutsRope } from '../core/geometry';
import { Driver } from '../game/driver';
import { computeHint, isStaticStart, type HintState } from '../game/hint';
import { Renderer, type FadingRope, type Particle, COLORS } from '../game/renderer';
import { Audio, Haptics, type Sfx } from '../game/audio';
import { LEVELS } from '../levels/levels';
import { SaveStore, LEVEL_COUNT, type Locale } from '../storage/save';
import { setLocale, t } from '../i18n/i18n';
import type { StringKey } from '../i18n/strings';
import { h, svg, ICON, starsRow } from './dom';

/** Touch tolerance for rope cutting, in CSS pixels (converted to world units). */
const CUT_TOLERANCE_PX = 14;
/** Extra radius around the orb (CSS px) that counts as tapping the bubble. */
const POP_TOLERANCE_PX = 24;

type Screen = 'home' | 'levels' | 'settings' | 'game';

export interface AppOptions {
  root: HTMLElement;
  store: SaveStore;
  qa: boolean;
}

export class App {
  readonly root: HTMLElement;
  readonly store: SaveStore;
  readonly qa: boolean;
  readonly audio = new Audio();
  readonly haptics = new Haptics();
  screen: Screen = 'home';
  game: GameSession | null = null;
  private overlay: HTMLElement | null = null;
  readonly reducedMotion: boolean;

  constructor(opts: AppOptions) {
    this.root = opts.root;
    this.store = opts.store;
    this.qa = opts.qa;
    this.reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.applySettings();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.game?.onBackground();
        this.audio.suspend();
      }
    });
    // Progress is persisted at the moment it changes (win, settings), never on exit:
    // re-writing a stale copy on pagehide could overwrite newer progress from another tab.
    window.addEventListener('pagehide', () => this.game?.onBackground());
    // Android hardware back / browser back: behave like the in-app back button.
    window.addEventListener('popstate', () => this.handleBack());
    history.pushState({ orbito: true }, '');
    document.addEventListener('pointerdown', () => this.audio.unlock(), { capture: true });
  }

  applySettings(): void {
    const s = this.store.data.settings;
    setLocale(s.locale);
    this.audio.enabled = s.sound;
    this.haptics.enabled = s.haptics;
  }

  sfx(s: Sfx, buzz?: number | number[]): void {
    this.audio.play(s);
    if (buzz) this.haptics.buzz(buzz);
  }

  private handleBack(): void {
    history.pushState({ orbito: true }, '');
    if (this.overlay) return; // dialogs handle their own buttons
    if (this.screen === 'game') this.game?.requestExit();
    else if (this.screen !== 'home') this.showHome();
  }

  private mount(screen: Screen, el: HTMLElement): void {
    if (this.screen === 'game' && screen !== 'game') { this.game?.destroy(); this.game = null; }
    this.closeOverlay();
    this.screen = screen;
    this.root.replaceChildren(el);
    this.root.dataset.screen = screen;
    const first = el.querySelector<HTMLElement>('[data-autofocus]');
    first?.focus({ preventScroll: true });
  }

  // ---------- overlays ----------
  showOverlay(dialog: HTMLElement): void {
    this.closeOverlay();
    const ov = h('div', { class: 'overlay', role: 'presentation' }, dialog);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    this.overlay = ov;
    document.body.append(ov);
    dialog.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }

  closeOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  get hasOverlay(): boolean {
    return this.overlay !== null;
  }

  confirm(message: string): Promise<boolean> {
    return new Promise((resolve) => {
      const done = (v: boolean) => { this.closeOverlay(); resolve(v); };
      const d = h('div', { class: 'dialog', 'data-testid': 'confirm' },
        h('p', {}, message),
        h('div', { class: 'actions' },
          h('button', { class: 'danger', 'data-testid': 'confirm-yes', onclick: () => done(true) }, t('common.yes')),
          h('button', { 'data-testid': 'confirm-no', onclick: () => done(false) }, t('common.no'))));
      this.showOverlay(d);
    });
  }

  // ---------- screens ----------
  showHome(): void {
    const el = h('section', { class: 'screen home', 'data-testid': 'home' },
      svg(ICON.logo, 'logo'),
      h('h1', {}, t('app.title')),
      h('p', {}, t('app.tagline')),
      h('div', { class: 'menu' },
        h('button', { class: 'primary', 'data-testid': 'btn-continue', 'data-autofocus': true, onclick: () => this.continueGame() }, t('home.continue')),
        h('button', { 'data-testid': 'btn-levels', onclick: () => this.showLevels() }, t('home.levels')),
        h('button', { 'data-testid': 'btn-settings', onclick: () => this.showSettings() }, t('home.settings'))),
      h('small', {}, t('home.prototype'), ' ', this.qa ? h('span', { class: 'badge', 'data-testid': 'qa-badge' }, 'QA') : ''));
    this.mount('home', el);
  }

  continueGame(): void {
    const d = this.store.data;
    // First unlocked level without a completion, else the level list.
    for (let n = 1; n <= d.highestUnlocked; n++) {
      if (!d.best[LEVELS[n - 1].id]) { this.startLevel(n - 1); return; }
    }
    this.showLevels();
  }

  showLevels(): void {
    const grid = h('div', { class: 'grid', 'data-testid': 'level-grid' });
    LEVELS.forEach((lvl, i) => {
      const n = i + 1;
      const unlocked = this.store.isUnlocked(n);
      const best = this.store.data.best[lvl.id];
      const label = unlocked
        ? `${t('levels.level', { n })}: ${t(lvl.nameKey as StringKey)}${best ? `، ${t('levels.stars', { n: best.stars })}` : ''}`
        : `${t('levels.level', { n })}: ${t('levels.locked')}`;
      const btn = h('button', {
        class: `level-btn${unlocked ? '' : ' locked'}`,
        'data-testid': `level-${n}`,
        'aria-label': label,
        'aria-disabled': unlocked ? undefined : 'true',
        onclick: () => {
          if (unlocked) this.startLevel(i);
          else { btn.classList.remove('nudge'); void btn.offsetWidth; btn.classList.add('nudge'); }
        },
      },
      h('span', { class: 'n' }, String(n)),
      h('span', { class: 'name' }, unlocked ? t(lvl.nameKey as StringKey) : t('levels.locked')),
      unlocked ? starsRow(best?.stars ?? 0) : svg(ICON.lock));
      grid.append(btn);
    });
    const el = h('section', { class: 'screen', 'data-testid': 'levels' },
      h('div', { class: 'header' },
        h('button', { class: 'icon', 'aria-label': t('common.back'), 'data-testid': 'btn-back', 'data-autofocus': true, onclick: () => this.showHome() }, svg(ICON.back, 'flip-rtl')),
        h('h1', {}, t('levels.title'))),
      h('div', { class: 'scroll' }, grid));
    this.mount('levels', el);
  }

  showSettings(note = ''): void {
    const s = this.store.data.settings;
    const seg = (items: [string, string, boolean, () => void, string][]) =>
      h('div', { class: 'seg', role: 'group' }, ...items.map(([label, , pressed, fn, id]) =>
        h('button', { 'aria-pressed': String(pressed), 'data-testid': id, onclick: fn }, label)));
    const toggle = (key: 'sound' | 'haptics', id: string) => seg([
      [t('settings.on'), 'on', s[key], () => { this.store.updateSettings({ [key]: true }); this.applySettings(); this.showSettings(); }, `${id}-on`],
      [t('settings.off'), 'off', !s[key], () => { this.store.updateSettings({ [key]: false }); this.applySettings(); this.showSettings(); }, `${id}-off`],
    ]);
    const setLang = (l: Locale) => { this.store.updateSettings({ locale: l }); this.applySettings(); this.showSettings(); };
    const noteEl = h('p', { class: 'note', role: 'status', 'data-testid': 'settings-note' }, note);
    const el = h('section', { class: 'screen settings', 'data-testid': 'settings' },
      h('div', { class: 'header' },
        h('button', { class: 'icon', 'aria-label': t('common.back'), 'data-testid': 'btn-back', 'data-autofocus': true, onclick: () => this.showHome() }, svg(ICON.back, 'flip-rtl')),
        h('h1', {}, t('settings.title'))),
      h('div', { class: 'scroll', style: 'display:flex;flex-direction:column;gap:10px' },
        h('div', { class: 'row' }, h('span', {}, t('settings.language')), seg([
          [t('lang.ar'), 'ar', s.locale === 'ar', () => setLang('ar'), 'lang-ar'],
          [t('lang.en'), 'en', s.locale === 'en', () => setLang('en'), 'lang-en'],
        ])),
        h('div', { class: 'row' }, h('span', {}, t('settings.sound')), toggle('sound', 'sound')),
        h('div', { class: 'row' }, h('span', {}, t('settings.haptics')), toggle('haptics', 'haptics')),
        h('button', { class: 'danger', 'data-testid': 'btn-reset', onclick: () => void this.resetFlow() }, t('settings.reset')),
        noteEl,
        this.qa ? h('p', { class: 'note' }, h('span', { class: 'badge' }, t('settings.qa'))) : ''));
    this.mount('settings', el);
  }

  private async resetFlow(): Promise<void> {
    if (!(await this.confirm(t('settings.reset.confirm1')))) return;
    if (!(await this.confirm(t('settings.reset.confirm2')))) return;
    this.store.resetProgress();
    this.showSettings(t('settings.reset.done'));
  }

  startLevel(index: number): void {
    if (index < 0 || index >= LEVELS.length) return;
    if (!this.store.isUnlocked(index + 1)) return; // never open a locked level
    const session = new GameSession(this, index);
    this.mount('game', session.el);
    this.game = session;
    session.mounted();
  }

  /** QA only: open any level regardless of progress (uses the separate QA save). */
  qaOpenLevel(index: number): void {
    if (!this.qa) return;
    const session = new GameSession(this, index);
    this.mount('game', session.el);
    this.game = session;
    session.mounted();
  }
}

/** One play session of one level: owns the driver, renderer and input. */
export class GameSession {
  readonly el: HTMLElement;
  readonly level: (typeof LEVELS)[number];
  readonly driver: Driver;
  private renderer!: Renderer;
  private canvas: HTMLCanvasElement;
  private stage: HTMLElement;
  private starCounter: HTMLElement;
  private toast: HTMLElement;
  private startBar: HTMLElement;
  private startBtn: HTMLButtonElement;
  private srActions: HTMLElement;
  private raf = 0;
  private last = 0;
  private time = 0;
  private hintOn = false;
  private fading: FadingRope[] = [];
  private particles: Particle[] = [];
  private trail: { x: number; y: number; t: number }[] = [];
  private resultHandled = false;
  private ro: ResizeObserver | null = null;
  private gesture: { id: number; last: { x: number; y: number }; cut: boolean } | null = null;
  private toastTimer = 0;
  private destroyed = false;
  private readonly staticStart: boolean;

  constructor(private app: App, readonly index: number) {
    this.level = LEVELS[index];
    this.driver = new Driver(this.level.data);
    this.staticStart = isStaticStart(this.level.data.start, this.level.data.ropes);
    const n = index + 1;
    this.canvas = h('canvas', { 'data-testid': 'canvas', role: 'img', 'aria-label': '' });
    this.toast = h('div', { class: 'toast', 'aria-live': 'polite', 'data-testid': 'toast' });
    this.startBtn = h('button', { class: 'primary', 'data-testid': 'btn-start', onclick: () => this.start() }, t('game.start'));
    const howto = this.level.data.bubbles.length ? `${t('game.howto.cut')} · ${t('game.howto.pop')}` : t('game.howto.cut');
    this.startBar = h('div', { class: 'startbar' }, h('div', { class: 'howto' }, howto), this.startBtn);
    this.srActions = h('div', { class: 'sr-actions' });
    this.stage = h('div', { class: 'stage' }, this.canvas, this.toast, this.startBar, this.srActions);
    this.starCounter = h('span', { class: 'counter', 'data-testid': 'star-counter', 'aria-label': t('game.stars', { n: 0 }) });
    this.el = h('section', { class: 'screen game', 'data-testid': 'game', 'data-level': this.level.id },
      h('div', { class: 'hud' },
        h('button', { class: 'icon', 'aria-label': t('common.back'), 'data-testid': 'btn-game-back', onclick: () => this.requestExit() }, svg(ICON.back, 'flip-rtl')),
        h('div', { class: 'title' },
          h('b', { 'data-testid': 'level-title' }, `${t('game.levelNo', { n })} · ${t(this.level.nameKey as StringKey)}`),
          h('span', { 'data-testid': 'level-goal' }, t('game.goal'))),
        this.starCounter,
        h('button', { class: 'icon', 'aria-label': t('game.hint'), 'data-testid': 'btn-hint', onclick: () => this.toggleHint() }, svg(ICON.hint)),
        h('button', { class: 'icon', 'aria-label': t('game.pause'), 'data-testid': 'btn-pause', onclick: () => this.pause() }, svg(ICON.pause))),
      this.stage);
    this.updateCounter();
    this.updateSrActions();
  }

  mounted(): void {
    this.renderer = new Renderer(this.canvas);
    const fit = () => {
      const r = this.stage.getBoundingClientRect();
      this.renderer.resize(Math.max(1, r.width), Math.max(1, r.height), window.devicePixelRatio || 1);
      this.render();
    };
    this.ro = new ResizeObserver(fit);
    this.ro.observe(this.stage);
    fit();
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onUp);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    clearTimeout(this.toastTimer);
  }

  // ---------- flow ----------
  start(): void {
    if (this.driver.phase !== 'ready') return;
    this.app.audio.unlock();
    this.driver.start();
    this.startBar.hidden = true;
    this.app.sfx('tap');
    this.updateSrActions();
  }

  pause(): void {
    if (this.driver.phase === 'ended') return;
    this.driver.pause();
    this.showPause();
  }

  /** App went to background: freeze on the current tick; resume only via "Continue". */
  onBackground(): void {
    if (this.driver.phase === 'running') {
      this.driver.pause();
      this.showPause();
    }
  }

  private get roundInProgress(): boolean {
    const p = this.driver.phase;
    return (p === 'running' || p === 'paused') && (this.driver.sim.state.tick > 0 || this.driver.log.length > 0);
  }

  async requestExit(): Promise<void> {
    if (this.roundInProgress) {
      this.driver.pause();
      // Declining keeps the round frozen behind the pause menu; nothing is lost.
      if (!(await this.app.confirm(t('confirm.lose')))) { this.showPause(); return; }
    }
    this.app.showLevels();
  }

  async restart(confirm = true): Promise<void> {
    if (confirm && this.roundInProgress) {
      this.driver.pause();
      if (!(await this.app.confirm(t('confirm.lose')))) { this.showPause(); return; }
    }
    this.app.closeOverlay();
    this.driver.restart();
    this.resultHandled = false;
    this.fading = [];
    this.particles = [];
    this.startBar.hidden = false;
    this.updateCounter();
    this.updateSrActions();
    if (this.hintOn) this.showHintToast();
  }

  private showPause(): void {
    const d = h('div', { class: 'dialog', 'data-testid': 'pause' },
      h('h2', {}, t('pause.title')),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', 'data-testid': 'btn-resume', onclick: () => { this.app.closeOverlay(); this.driver.resume(); this.last = performance.now(); } }, t('pause.continue')),
        h('button', { 'data-testid': 'btn-pause-restart', onclick: () => void this.restart() }, t('pause.restart')),
        h('button', { 'data-testid': 'btn-exit', onclick: () => void this.requestExit() }, t('pause.exit'))));
    this.app.showOverlay(d);
  }

  private onEnded(): void {
    if (this.resultHandled) return; // a round can only end once
    this.resultHandled = true;
    const s = this.driver.sim.state;
    const stars = this.driver.sim.starCount;
    if (s.outcome === 'win') {
      // Progress is committed immediately; the overlay below is presentation only.
      const rec = this.app.store.recordWin(this.index, this.level.id, stars, s.endTick);
      this.app.sfx('win', [20, 40, 30]);
      this.burst(s.px, s.py, 26, COLORS.orb);
      this.burst(s.px, s.py, 14, COLORS.star);
      this.el.dataset.result = 'win';
      window.setTimeout(() => { if (!this.destroyed) this.showWin(stars, s.endTick, rec.newBest, rec.unlocked); }, this.app.reducedMotion ? 150 : 650);
    } else {
      this.app.sfx('fail', 60);
      this.el.dataset.result = 'fail';
      const reason = (`fail.${s.failReason}`) as StringKey;
      window.setTimeout(() => { if (!this.destroyed) this.showFail(reason); }, this.app.reducedMotion ? 100 : 450);
    }
  }

  private showWin(stars: number, endTick: number, newBest: boolean, unlocked: number | null): void {
    const last = this.index === LEVEL_COUNT - 1;
    const secs = ((endTick + 1) / TICKS_PER_SECOND).toFixed(2);
    const big = starsRow(stars);
    big.className = 'big-stars';
    big.setAttribute('aria-label', t('win.stars', { n: stars }));
    const d = h('div', { class: 'dialog', 'data-testid': 'win', 'data-stars': stars, 'data-tick': endTick },
      h('h2', {}, last ? t('complete.title') : t('win.title')),
      big,
      h('p', {}, t('win.stars', { n: stars })),
      h('p', {}, t('win.time', { s: secs })),
      newBest ? h('span', { class: 'badge tag' }, t('win.newBest')) : '',
      unlocked ? h('p', { 'data-testid': 'unlocked' }, t('win.unlocked', { n: unlocked })) : '',
      last ? h('p', {}, t('complete.body')) : '',
      h('div', { class: 'actions' },
        last
          ? h('button', { class: 'primary', 'data-testid': 'btn-complete-home', onclick: () => this.app.showHome() }, t('complete.home'))
          : h('button', { class: 'primary', 'data-testid': 'btn-next', onclick: () => this.app.startLevel(this.index + 1) }, t('win.next')),
        h('button', { 'data-testid': 'btn-replay', onclick: () => void this.restart(false) }, t('win.replay')),
        h('button', { 'data-testid': 'btn-win-levels', onclick: () => this.app.showLevels() }, t('win.levels'))));
    this.app.showOverlay(d);
  }

  private showFail(reason: StringKey): void {
    const d = h('div', { class: 'dialog', 'data-testid': 'fail', 'data-reason': this.driver.sim.state.failReason ?? '' },
      h('h2', {}, t('fail.title')),
      h('p', { 'data-testid': 'fail-reason' }, t(reason)),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', 'data-testid': 'btn-retry', onclick: () => void this.restart(false) }, t('fail.retry')),
        h('button', { 'data-testid': 'btn-fail-levels', onclick: () => this.app.showLevels() }, t('win.levels'))));
    this.app.showOverlay(d);
  }

  // ---------- hints ----------
  private hintState(): HintState | null {
    if (!this.hintOn) return null;
    const s = this.driver.sim.state;
    return computeHint(this.level.solution, this.driver.log, s.tick, this.staticStart);
  }

  toggleHint(): void {
    this.hintOn = !this.hintOn;
    if (this.hintOn) this.showHintToast();
    else this.showToast('');
  }

  private showHintToast(): void {
    const hs = this.hintState();
    if (!hs || !hs.action) { this.showToast(t('game.hint.none'), 2500); return; }
    const sol = this.level.solution;
    const idx = sol.findIndex(([, a]) => a === hs.action);
    const timed = idx > 0 || (idx === 0 && !this.staticStart);
    this.showToast(hs.action === 'pop' ? t('game.hint.pop') : timed ? t('game.hint.cutTimed') : t('game.hint.cut'), 3000);
  }

  private showToast(msg: string, ms = 0): void {
    clearTimeout(this.toastTimer);
    this.toast.replaceChildren(msg ? h('span', {}, msg) : '');
    if (ms) this.toastTimer = window.setTimeout(() => this.toast.replaceChildren(), ms);
  }

  // ---------- input ----------
  private pointerWorld(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return this.renderer.toWorld(e.clientX - r.left, e.clientY - r.top);
  }

  private onDown = (e: PointerEvent): void => {
    if (this.gesture && this.gesture.id !== e.pointerId) return; // one finger at a time
    const p = this.pointerWorld(e);
    this.canvas.setPointerCapture?.(e.pointerId);
    this.gesture = { id: e.pointerId, last: p, cut: false };
    this.trail = [{ ...p, t: this.time }];
    if (this.driver.phase === 'ready') {
      this.startBtn.classList.remove('nudge');
      void this.startBtn.offsetWidth;
      this.startBtn.classList.add('nudge');
      return;
    }
    // Pop fires on press (not release) so the timing matches the player's intent.
    const s = this.driver.sim.state;
    if (s.mode === 'bubble' && s.activeBubble >= 0) {
      const r = this.level.data.bubbles[s.activeBubble][2] + POP_TOLERANCE_PX / this.renderer.scale;
      if (Math.hypot(p.x - s.px, p.y - s.py) <= r) this.act('pop');
    }
  };

  private onMove = (e: PointerEvent): void => {
    const g = this.gesture;
    if (!g || g.id !== e.pointerId) return;
    const p = this.pointerWorld(e);
    this.trail.push({ ...p, t: this.time });
    if (this.trail.length > 24) this.trail.shift();
    if (!g.cut && this.driver.phase === 'running') {
      const s = this.driver.sim.state;
      const tol = CUT_TOLERANCE_PX / this.renderer.scale;
      // v0.1: one swipe cuts at most one rope; pick the rope nearest the swipe.
      for (const r of this.level.data.ropes) {
        if (!s.ropes.includes(r[0])) continue;
        if (swipeCutsRope(g.last, p, { x: r[1], y: r[2] }, { x: s.px, y: s.py }, tol, 10)) {
          if (this.act(`cut:${r[0]}`)) { g.cut = true; break; }
        }
      }
    }
    g.last = p;
  };

  private onUp = (e: PointerEvent): void => {
    if (this.gesture?.id === e.pointerId) this.gesture = null;
  };

  /** Send an action to the engine; feedback only if accepted. */
  act(action: Action): boolean {
    const s = this.driver.sim.state;
    const ok = this.driver.input(action);
    if (!ok) return false;
    if (action.startsWith('cut:')) {
      const r = this.level.data.ropes.find((x) => x[0] === action.slice(4))!;
      this.fading.push({ ax: r[1], ay: r[2], bx: s.px, by: s.py, born: this.time, id: r[0] });
    }
    if (this.hintOn) window.setTimeout(() => { if (this.hintOn && !this.destroyed) this.showHintToast(); }, 50);
    return true;
  }

  /** QA hook: schedule actions at exact ticks. */
  schedule(events: TimedAction[]): void {
    this.driver.setSchedule(events);
  }

  // ---------- loop ----------
  private frame = (now: number): void => {
    if (this.destroyed) return;
    const dt = Math.min(0.25, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    const events = this.driver.advance(dt);
    for (const ev of events) {
      switch (ev.type) {
        case 'cut': this.app.sfx('cut', 12); break;
        case 'star': {
          const st = this.level.data.stars[ev.star];
          this.app.sfx('star', 8);
          this.burst(st[0], st[1], 10, COLORS.star);
          this.updateCounter();
          break;
        }
        case 'bounce': this.app.sfx('bounce', 10); break;
        case 'bubble': this.app.sfx('bubble'); this.updateSrActions(); break;
        case 'pop': this.app.sfx('pop', 10); this.burst(this.driver.sim.state.px, this.driver.sim.state.py, 8, '#BFDDF8'); this.updateSrActions(); break;
        case 'portal': this.app.sfx('portal', 10); break;
        default: break;
      }
    }
    if (events.some((e) => e.type === 'cut')) this.updateSrActions();
    if (this.driver.phase === 'ended') this.onEnded();
    this.particles = this.particles.filter((p) => this.time - p.born < p.life);
    this.fading = this.fading.filter((f) => this.time - f.born < 0.5);
    this.render();
    this.raf = requestAnimationFrame(this.frame);
  };

  private render(): void {
    if (!this.renderer) return;
    const s = this.driver.sim.state;
    this.renderer.draw(this.level.data, s, {
      time: this.time,
      hint: this.hintState(),
      fading: this.fading,
      particles: this.app.reducedMotion ? [] : this.particles,
      reducedMotion: this.app.reducedMotion,
      trail: this.trail,
    });
    this.canvas.setAttribute('aria-label', t('a11y.canvas', { state: t(`a11y.state.${s.mode}` as StringKey), stars: this.driver.sim.starCount }));
    this.el.dataset.tick = String(s.tick);
    this.el.dataset.phase = this.driver.phase;
  }

  private burst(x: number, y: number, n: number, color: string): void {
    if (this.app.reducedMotion) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const sp = 40 + Math.random() * 70;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: this.time, life: 0.5 + Math.random() * 0.3, color, size: 1.5 + Math.random() * 2 });
    }
  }

  private updateCounter(): void {
    const n = this.driver.sim.starCount;
    this.starCounter.replaceChildren(svg(ICON.starOn), `${n}/3`);
    this.starCounter.setAttribute('aria-label', t('game.stars', { n }));
  }

  /** Keyboard / screen-reader equivalents of the touch gestures (visible on focus). */
  private updateSrActions(): void {
    const s = this.driver.sim.state;
    const btns: HTMLElement[] = [];
    if (this.driver.phase !== 'ready') {
      for (const id of s.ropes) btns.push(h('button', { 'data-testid': `sr-cut-${id}`, onclick: () => this.act(`cut:${id}`) }, t('a11y.cutRope', { id })));
      if (s.mode === 'bubble') btns.push(h('button', { 'data-testid': 'sr-pop', onclick: () => this.act('pop') }, t('a11y.pop')));
    }
    this.srActions.replaceChildren(...btns);
  }
}
