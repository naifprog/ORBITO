/**
 * Application shell: screens (home, levels, settings, game), overlays (pause, win, fail,
 * confirm, mechanic tips) and wiring between the pure engine, renderer, audio, haptics and save.
 */
import { TICKS_PER_SECOND } from '../core/sim.ts';
import type { Action, TimedAction } from '../core/types.ts';
import { swipeRopeDistance } from '../core/geometry.ts';
import { Driver } from '../game/driver.ts';
import { isStaticStart, HINT_NOW_WINDOW, HINT_LEAD, type HintState } from '../game/hint.ts';
import { planGen, type PlanResult } from '../game/planner.ts';
import { Renderer, type FadingRope, type Particle, COLORS, fanButton, FAN_BUTTON_R } from '../game/renderer.ts';
import { Audio, Haptics, type Sfx } from '../game/audio.ts';
import { LEVELS, SECTORS, SECTOR_SIZE, sectorOf, levelName, sectorName, type Level } from '../levels/campaign.ts';
import type { SaveStore, Locale } from '../storage/save.ts';
import { getLocale, setLocale, t } from '../i18n/i18n.ts';
import { STRINGS, type StringKey } from '../i18n/strings.ts';
import { h, svg, ICON, starsRow } from './dom.ts';
import { celebrate, type CelebrationKind } from './celebrate.ts';
import { ACHIEVEMENTS, SKINS, TRAILS, earned, skinOf, trailOf } from '../game/progression.ts';

/** New mechanics that need a new gesture get a short dialog before play. */
const MODAL_TIPS = new Set(['cut', 'bubble', 'switch']);

/** Touch tolerance for rope cutting, in CSS pixels (converted to world units). */
const CUT_TOLERANCE_PX = 14;
/** reading pause before a level whose orb or mines move from the first moment (tap skips it) */
const READING_PAUSE_S = 1.2;
/** Extra radius around the orb (CSS px) that counts as tapping the bubble. */
const POP_TOLERANCE_PX = 24;
/** Extra radius around a switch-fan button (CSS px). */
const FAN_TOLERANCE_PX = 16;

type Screen = 'home' | 'levels' | 'settings' | 'collection' | 'game';

export interface AppOptions {
  root: HTMLElement;
  store: SaveStore;
  qa: boolean;
  /** QA: game-time multiplier (default 1) */
  speed?: number;
  /** QA: do not show mechanic tips */
  noTips?: boolean;
}

export class App {
  readonly root: HTMLElement;
  readonly store: SaveStore;
  readonly qa: boolean;
  readonly speed: number;
  readonly noTips: boolean;
  readonly audio = new Audio();
  readonly haptics = new Haptics();
  screen: Screen = 'home';
  game: GameSession | null = null;
  private overlay: HTMLElement | null = null;
  private readonly osReducedMotion: boolean;

  constructor(opts: AppOptions) {
    this.root = opts.root;
    this.store = opts.store;
    this.qa = opts.qa;
    this.speed = opts.qa ? Math.max(1, Math.min(32, opts.speed ?? 1)) : 1;
    this.noTips = !!opts.noTips;
    this.osReducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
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

  /** Reduced motion: the OS preference or the in-game setting. */
  get reducedMotion(): boolean {
    return this.osReducedMotion || !this.store.data.settings.motion;
  }

  applySettings(): void {
    const s = this.store.data.settings;
    setLocale(s.locale);
    this.audio.enabled = s.sound;
    this.haptics.enabled = s.haptics;
    document.documentElement.classList.toggle('still', this.reducedMotion);
  }

  sfx(s: Sfx, buzz?: number | number[]): void {
    this.audio.play(s);
    if (buzz) this.haptics.buzz(buzz);
  }

  private handleBack(): void {
    history.pushState({ orbito: true }, '');
    if (this.overlay) return; // dialogs handle their own buttons
    if (this.screen === 'game') void this.game?.requestExit();
    else if (this.screen !== 'home') this.showHome();
  }

  /**
   * Hardware back (Android). Open dialog: its safe choice (resume, "no", OK, back to the levels).
   * In a round: the pause menu, so a stray press never loses progress. Returns false on home.
   */
  nativeBack(): boolean {
    if (this.overlay) {
      for (const id of ['confirm-no', 'btn-resume', 'tip-ok', 'btn-win-levels', 'btn-fail-levels', 'btn-complete-home']) {
        const b = this.overlay.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
        if (b) { b.click(); return true; }
      }
      this.closeOverlay();
      return true;
    }
    if (this.screen === 'game' && this.game) {
      if (this.game.driver.phase === 'running' || this.game.driver.phase === 'paused') this.game.pause();
      else this.showLevels(this.game.index);
      return true;
    }
    if (this.screen !== 'home') { this.showHome(); return true; }
    return false;
  }

  private mount(screen: Screen, el: HTMLElement): void {
    if (this.screen === 'game' && screen !== 'game') { this.game?.destroy(); this.game = null; }
    this.closeOverlay();
    this.screen = screen;
    el.classList.add('enter');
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

  // ---------- helpers ----------
  /** Number of levels completed (any stars). */
  get cleared(): number {
    return LEVELS.filter((l) => this.store.data.best[l.id]).length;
  }

  /** The level "Play" opens: the first unlocked level without a completion, else the last unlocked. */
  get nextIndex(): number {
    const d = this.store.data;
    for (let n = 1; n <= d.highestUnlocked; n++) if (!d.best[LEVELS[n - 1].id]) return n - 1;
    return Math.min(LEVELS.length, d.highestUnlocked) - 1;
  }

  // ---------- screens ----------
  showHome(): void {
    const loc = getLocale();
    const allDone = this.cleared === LEVELS.length;
    const next = this.nextIndex;
    const chip = h('div', { class: 'chip', 'data-testid': 'home-progress' },
      h('span', {}, t('home.progress', { n: this.cleared, total: LEVELS.length })),
      h('span', { class: 'dot' }, '•'),
      svg(ICON.starOn), h('span', {}, String(this.store.totalStars())));
    const el = h('section', { class: 'screen home', 'data-testid': 'home' },
      h('div', { class: 'home-orbits', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      h('div', { class: 'brand' },
        svg(ICON.mark, 'mark'),
        h('h1', { class: 'wordmark', 'aria-label': t('app.title') }, svg(ICON.wordmark)),
        h('p', { class: 'name-ar', lang: 'ar', 'aria-hidden': loc === 'ar' ? undefined : 'true' }, 'أوربيتو'),
        h('p', { class: 'tagline' }, t('app.tagline'))),
      chip,
      h('div', { class: 'menu' },
        h('button', { class: 'primary big', 'data-testid': 'btn-continue', 'data-autofocus': true, onclick: () => this.continueGame() },
          svg(ICON.play, 'flip-rtl'),
          h('span', {}, this.cleared ? t('home.continue') : t('home.play')),
          allDone ? '' : h('small', {}, t('levels.level', { n: next + 1 }))),
        h('div', { class: 'menu-row' },
          h('button', { class: 'glass', 'data-testid': 'btn-levels', onclick: () => this.showLevels() }, svg(ICON.grid), h('span', {}, t('home.levels'))),
          h('button', { class: 'glass', 'data-testid': 'btn-collection', onclick: () => this.showCollection() }, svg(ICON.trophy), h('span', {}, t('home.collection'))),
          h('button', { class: 'glass', 'data-testid': 'btn-settings', onclick: () => this.showSettings() }, svg(ICON.settings), h('span', {}, t('home.settings'))))),
      h('small', { class: 'version' }, t('home.version'), ' ', this.qa ? h('span', { class: 'badge', 'data-testid': 'qa-badge' }, 'QA') : ''));
    this.mount('home', el);
  }

  continueGame(): void {
    if (this.cleared === LEVELS.length) { this.showLevels(); return; }
    this.startLevel(this.nextIndex);
  }

  showLevels(focus = this.nextIndex): void {
    const loc = getLocale();
    const d = this.store.data;
    const list = h('div', { class: 'sectors', 'data-testid': 'level-grid' });
    let focusEl: HTMLElement | null = null;
    for (const sec of SECTORS) {
      const levels = LEVELS.slice(sec.index * SECTOR_SIZE, (sec.index + 1) * SECTOR_SIZE);
      if (!levels.length) continue;
      const done = levels.filter((l) => d.best[l.id]).length;
      const stars = levels.reduce((s, l) => s + (d.best[l.id]?.stars ?? 0), 0);
      const open = this.store.isUnlocked(sec.index * SECTOR_SIZE + 1);
      const tiles = h('div', { class: 'tiles' });
      levels.forEach((lvl, k) => {
        const i = sec.index * SECTOR_SIZE + k;
        const n = i + 1;
        const unlocked = this.store.isUnlocked(n);
        const best = d.best[lvl.id];
        const name = levelName(lvl, loc);
        const label = unlocked
          ? `${t('levels.level', { n })}: ${name}${lvl.boss ? ` (${t('levels.challengeLong')})` : ''}${best ? `، ${t('levels.stars', { n: best.stars })}` : ''}`
          : `${t('levels.level', { n })}: ${t('levels.locked')}`;
        const cls = ['level-btn', unlocked ? '' : 'locked', lvl.boss ? 'boss' : '', best ? 'done' : '', i === focus && unlocked ? 'current' : ''].filter(Boolean).join(' ');
        const btn = h('button', {
          class: cls,
          'data-testid': `level-${n}`,
          'aria-label': label,
          title: unlocked ? name : undefined,
          'aria-disabled': unlocked ? undefined : 'true',
          onclick: () => {
            if (unlocked) this.startLevel(i);
            else { btn.classList.remove('nudge'); void btn.offsetWidth; btn.classList.add('nudge'); }
          },
        },
        lvl.boss ? svg(ICON.flare, 'boss-mark') : '',
        h('span', { class: 'n' }, String(n)),
        unlocked ? starsRow(best?.stars ?? 0) : svg(ICON.lock, 'lock'));
        if (i === focus) focusEl = btn;
        tiles.append(btn);
      });
      list.append(h('section', { class: `sector${open ? '' : ' closed'}`, 'data-testid': `sector-${sec.index + 1}`, style: `--accent:${sec.theme[2]};--top:${sec.theme[0]}` },
        h('div', { class: 'sector-head' },
          h('span', { class: 'sector-no' }, t('levels.sector', { n: sec.index + 1 })),
          h('h2', {}, sectorName(sec, loc)),
          h('span', { class: 'sector-meta' }, t('levels.sectorProgress', { done, total: levels.length, stars, max: levels.length * 3 })),
          h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': levels.length, 'aria-valuenow': done }, h('i', { style: `width:${(done / levels.length) * 100}%` }))),
        open ? '' : h('p', { class: 'sector-lock' }, svg(ICON.lock), t('levels.sectorLocked')),
        tiles));
    }
    const el = h('section', { class: 'screen levels', 'data-testid': 'levels' },
      h('div', { class: 'header' },
        h('button', { class: 'icon glass', 'aria-label': t('common.back'), 'data-testid': 'btn-back', 'data-autofocus': true, onclick: () => this.showHome() }, svg(ICON.back, 'flip-rtl')),
        h('h1', {}, t('levels.title')),
        h('span', { class: 'chip small', 'data-testid': 'total-stars' }, svg(ICON.starOn), `${this.store.totalStars()}/${LEVELS.length * 3}`)),
      h('div', { class: 'scroll', 'data-testid': 'levels-scroll' }, list));
    this.mount('levels', el);
    (focusEl as HTMLElement | null)?.scrollIntoView({ block: 'center' });
  }

  /** Achievements earned so far (derived from the save). */
  get achievements(): Set<string> {
    return earned(this.store.data, LEVELS);
  }

  /** Achievements and cosmetic looks. Looks never change physics, timing or stars. */
  showCollection(): void {
    const d = this.store.data;
    const got = this.achievements;
    const name = (id: string) => t(`ach.${id}` as StringKey);
    const ach = h('ul', { class: 'ach-list', 'data-testid': 'ach-list' }, ...ACHIEVEMENTS.map((a) => {
      const [n, of] = a.progress(d, LEVELS);
      const done = n >= of;
      return h('li', { class: `ach${done ? ' done' : ''}`, 'data-testid': `ach-${a.id}`, 'data-done': String(done) },
        svg(done ? ICON.trophy : ICON.lock, 'ach-icon'),
        h('div', {}, h('b', {}, name(a.id)), h('small', {}, t(`ach.${a.id}.d` as StringKey))),
        h('span', { class: 'ach-n', 'aria-label': t('coll.progress', { n: Math.min(n, of), of }) }, t('coll.progress', { n: Math.min(n, of), of })));
    }));
    const pick = (kind: 'skin' | 'trail') => {
      const items = kind === 'skin' ? SKINS : TRAILS;
      const cur = (kind === 'skin' ? skinOf(d.settings.skin, got) : trailOf(d.settings.trail, got)).id;
      return h('div', { class: 'looks', role: 'group', 'data-testid': `${kind}-list` }, ...items.map((it) => {
        const open = !it.unlock || got.has(it.unlock);
        const color = kind === 'skin' ? (it as (typeof SKINS)[number]).colors[1] : `rgb(${(it as (typeof TRAILS)[number]).rgb})`;
        const label = `${t(`${kind}.${it.id}` as StringKey)}${open ? (cur === it.id ? ` · ${t('coll.selected')}` : '') : ` · ${t('coll.locked', { name: name(it.unlock!) })}`}`;
        return h('button', {
          class: `look${cur === it.id ? ' on' : ''}${open ? '' : ' locked'}`, 'data-testid': `${kind}-${it.id}`, 'aria-pressed': String(cur === it.id), 'aria-label': label, title: label,
          'aria-disabled': open ? undefined : 'true',
          onclick: () => { if (!open) return; this.store.updateSettings({ [kind]: it.id }); this.sfx('tap'); this.showCollection(); },
        }, h('i', { class: `swatch ${kind}`, style: `--c:${color}` }), h('span', {}, t(`${kind}.${it.id}` as StringKey)), open ? '' : svg(ICON.lock, 'lock'));
      }));
    };
    const el = h('section', { class: 'screen collection', 'data-testid': 'collection' },
      h('div', { class: 'header' },
        h('button', { class: 'icon glass', 'aria-label': t('common.back'), 'data-testid': 'btn-back', 'data-autofocus': true, onclick: () => this.showHome() }, svg(ICON.back, 'flip-rtl')),
        h('h1', {}, t('coll.title')),
        h('span', { class: 'chip small', 'data-testid': 'ach-count' }, svg(ICON.trophy), `${got.size}/${ACHIEVEMENTS.length}`)),
      h('div', { class: 'scroll stack' },
        h('h2', { class: 'sub' }, t('coll.skins')), pick('skin'),
        h('h2', { class: 'sub' }, t('coll.trails')), pick('trail'),
        h('p', { class: 'note' }, t('coll.cosmetic')),
        h('h2', { class: 'sub' }, t('coll.achievements')), ach));
    this.mount('collection', el);
  }

  showSettings(note = ''): void {
    const s = this.store.data.settings;
    const toggle = (key: 'sound' | 'haptics' | 'motion', id: string, label: StringKey) => {
      const on = s[key];
      return h('div', { class: 'row' },
        h('span', { id: `${id}-label` }, t(label)),
        h('button', {
          class: `switch${on ? ' on' : ''}`, role: 'switch', 'aria-checked': String(on), 'aria-labelledby': `${id}-label`, 'data-testid': `${id}-toggle`,
          onclick: () => { this.store.updateSettings({ [key]: !on }); this.applySettings(); if (key === 'sound' && !on) this.sfx('tap'); this.showSettings(); },
        }, h('i')));
    };
    const setLang = (l: Locale) => { this.store.updateSettings({ locale: l }); this.applySettings(); this.showSettings(); };
    const noteEl = h('p', { class: 'note', role: 'status', 'data-testid': 'settings-note' }, note);
    const el = h('section', { class: 'screen settings', 'data-testid': 'settings' },
      h('div', { class: 'header' },
        h('button', { class: 'icon glass', 'aria-label': t('common.back'), 'data-testid': 'btn-back', 'data-autofocus': true, onclick: () => this.showHome() }, svg(ICON.back, 'flip-rtl')),
        h('h1', {}, t('settings.title'))),
      h('div', { class: 'scroll stack' },
        h('div', { class: 'row' }, h('span', {}, t('settings.language')), h('div', { class: 'seg', role: 'group' },
          h('button', { 'aria-pressed': String(s.locale === 'ar'), 'data-testid': 'lang-ar', onclick: () => setLang('ar') }, t('lang.ar')),
          h('button', { 'aria-pressed': String(s.locale === 'en'), 'data-testid': 'lang-en', onclick: () => setLang('en') }, t('lang.en')))),
        toggle('sound', 'sound', 'settings.sound'),
        toggle('haptics', 'haptics', 'settings.haptics'),
        toggle('motion', 'motion', 'settings.motion'),
        h('button', { class: 'danger', 'data-testid': 'btn-reset', onclick: () => void this.resetFlow() }, t('settings.reset')),
        noteEl,
        h('div', { class: 'about' }, svg(ICON.mark, 'about-mark'), h('span', {}, t('settings.version'))),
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
    this.openSession(index);
  }

  /** QA only: open any level regardless of progress (uses the separate QA save). */
  qaOpenLevel(index: number): void {
    if (!this.qa) return;
    this.openSession(index);
  }

  private openSession(index: number): void {
    // level → level ("Next", QA): stop the old round's loop and timers before the new one starts
    this.game?.destroy();
    this.game = null;
    const session = new GameSession(this, index);
    this.mount('game', session.el);
    this.game = session;
    session.mounted();
  }
}

/** One play session of one level: owns the driver, renderer and input. */
export class GameSession {
  readonly el: HTMLElement;
  readonly level: Level;
  readonly driver: Driver;
  private renderer!: Renderer;
  private canvas: HTMLCanvasElement;
  private stage: HTMLElement;
  private starCounter: HTMLElement;
  private toast: HTMLElement;
  private startBar: HTMLElement;
  private howto = '';
  private pendingTip: { keys: string[]; text: string } | null = null;
  private startBtn: HTMLButtonElement;
  private srActions: HTMLElement;
  private raf = 0;
  private last = 0;
  private time = 0;
  /** progressive hint: 0 = off, 1 element, 2 relation (path preview), 3 move, 4 timing */
  private hintStep = 0;
  private get hintOn(): boolean { return this.hintStep > 0; }
  private plan: PlanResult | null = null;
  private planJob: Generator<void, PlanResult> | null = null;
  private planLog = -1;
  private planEpoch = 0;
  private epoch = 0;
  private hintToastShown = '';
  /** reading pause before a moving level starts (seconds of game time; tap to skip) */
  private readyUntil = 0;
  private readyFrom = 0;
  private fading: FadingRope[] = [];
  private particles: Particle[] = [];
  private trail: { x: number; y: number; t: number }[] = [];
  private resultHandled = false;
  private ro: ResizeObserver | null = null;
  private gesture: { id: number; last: { x: number; y: number }; cut: boolean } | null = null;
  private toastTimer = 0;
  private destroyed = false;
  private readonly staticStart: boolean;
  private shakeAt = -10;
  private chargeAt = -10;

  private readonly skin: [string, string, string, string, string];
  private readonly trailStyle: { rgb: string; length: number };

  constructor(private app: App, readonly index: number) {
    this.level = LEVELS[index];
    const got = app.achievements;
    this.skin = skinOf(app.store.data.settings.skin, got).colors;
    this.trailStyle = trailOf(app.store.data.settings.trail, got);
    this.driver = new Driver(this.level.data);
    this.driver.speed = app.speed;
    this.staticStart = isStaticStart(this.level.data.start, this.level.data.ropes);
    const n = index + 1;
    const loc = getLocale();
    const sec = sectorOf(index);
    this.canvas = h('canvas', { 'data-testid': 'canvas', role: 'img', 'aria-label': '' });
    this.toast = h('div', { class: 'toast', 'aria-live': 'polite', 'data-testid': 'toast' });
    this.startBtn = h('button', { class: 'primary', 'data-testid': 'btn-start', onclick: () => this.start() }, svg(ICON.play, 'flip-rtl'), h('span', {}, t('game.start')));
    const d = this.level.data;
    const howto = [t('game.howto.cut')];
    if (d.bubbles.length) howto.push(t('game.howto.pop'));
    if (d.fans.some((f) => (f[6] ?? 0) > 0)) howto.push(t('game.howto.fan'));
    this.howto = howto.join(' · ');
    this.startBar = h('div', { class: 'startbar' }, h('div', { class: 'howto' }, this.howto), this.startBtn);
    // Players start the moment they enter a level; QA keeps the Start button to schedule exact ticks.
    this.startBar.hidden = !app.qa;
    this.srActions = h('div', { class: 'sr-actions' });
    this.stage = h('div', { class: 'stage' }, this.canvas, this.toast, this.startBar, this.srActions);
    this.starCounter = h('span', { class: 'counter', 'data-testid': 'star-counter', 'aria-label': t('game.stars', { n: 0 }) });
    this.el = h('section', { class: `screen game${this.level.boss ? ' is-boss' : ''}`, 'data-testid': 'game', 'data-level': this.level.id, style: `--accent:${sec.theme[2]};--top:${sec.theme[0]};--bottom:${sec.theme[1]}` },
      h('div', { class: 'hud' },
        h('button', { class: 'icon glass', 'aria-label': t('common.back'), 'data-testid': 'btn-game-back', onclick: () => void this.requestExit() }, svg(ICON.back, 'flip-rtl')),
        h('div', { class: 'title' },
          h('b', { 'data-testid': 'level-title', 'aria-label': `${t('game.levelNo', { n })} · ${levelName(this.level, loc)}` }, levelName(this.level, loc)),
          h('span', { 'data-testid': 'level-goal' },
            this.level.boss ? h('em', { class: 'boss-tag', 'data-testid': 'boss-tag' }, svg(ICON.flare), t('levels.challenge')) : '',
            `${t('game.levelNo', { n })} · ${sectorName(sec, loc)}`)),
        this.starCounter,
        h('button', { class: 'icon glass', 'aria-label': t('game.hint'), 'data-testid': 'btn-hint', onclick: () => this.toggleHint() }, svg(ICON.hint)),
        h('button', { class: 'icon glass', 'aria-label': t('game.pause'), 'data-testid': 'btn-pause', onclick: () => this.pause() }, svg(ICON.pause))),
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
    const dialog = this.maybeShowTip();
    if (!this.app.qa && !dialog) this.start();
    else if (this.app.qa && this.pendingTip) this.showTipBanner();
  }

  /** frames rendered (tests: a closed level must stop drawing) */
  frames = 0;

  destroy(): void {
    this.destroyed = true;
    this.planJob = null;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    clearTimeout(this.toastTimer);
  }

  /**
   * One-time explanations. Only mechanics that need a new gesture (cut, pop, the fan's power
   * button) get a dialog before play; every other new element is explained in a short banner
   * shown while the level runs, so play is never interrupted level after level.
   * Returns true when a dialog is open (the level then starts when it is closed).
   */
  private maybeShowTip(): boolean {
    if (this.app.noTips) return false;
    const seen = this.app.store.data.tips;
    const fresh = (k: string | null): k is string => !!k && !seen.includes(k) && `tip.${k}` in STRINGS.ar;
    const intro = fresh(this.level.intro) ? this.level.intro : null;
    const challenge = this.level.boss && fresh('challenge') ? 'challenge' : null;
    if (intro && MODAL_TIPS.has(intro)) {
      const d = h('div', { class: 'dialog tip', 'data-testid': 'tip', 'data-tip': intro },
        svg(ICON.hint, 'tip-icon'),
        h('h2', {}, t('tip.title')),
        h('p', {}, t(`tip.${intro}` as StringKey)),
        challenge ? h('p', { class: 'tip-challenge' }, t('tip.challenge')) : '',
        h('div', { class: 'actions' },
          h('button', { class: 'primary', 'data-testid': 'tip-ok', onclick: () => {
            this.app.store.markTip(intro);
            if (challenge) this.app.store.markTip(challenge);
            this.app.closeOverlay();
            if (this.app.qa) this.startBtn.focus({ preventScroll: true }); else this.start();
          } }, t('tip.ok'))));
      this.app.showOverlay(d);
      return true;
    }
    const banner = [intro, challenge].filter((k): k is string => !!k);
    if (banner.length) {
      this.pendingTip = { keys: banner, text: banner.map((k) => t(`tip.${k}` as StringKey)).join(' ') };
      for (const k of banner) this.app.store.markTip(k);
    }
    return false;
  }

  // ---------- flow ----------
  /** Levels where something moves from the first moment get a short reading pause (players only). */
  private get needsReadingPause(): boolean {
    return !this.app.qa && (!this.staticStart || this.level.data.hazards.some((z) => (z[5] ?? 0) > 0));
  }

  /** 1 → 0 while the reading pause runs, else 0. */
  private readyLeft(): number {
    if (!this.readyUntil || this.driver.phase !== 'ready') return 0;
    return Math.max(0, Math.min(1, (this.readyUntil - this.time) / (this.readyUntil - this.readyFrom)));
  }

  start(now = false): void {
    if (this.driver.phase !== 'ready' || this.app.hasOverlay) return;
    this.app.audio.unlock();
    if (!now && this.needsReadingPause) {
      if (!this.readyUntil) {
        this.readyFrom = this.time;
        this.readyUntil = this.time + READING_PAUSE_S;
        this.el.dataset.reading = '1';
        this.showIntro();
      }
      return; // the frame loop (or a tap) starts the round
    }
    this.readyUntil = 0;
    delete this.el.dataset.reading;
    this.driver.start(performance.now());
    this.startBar.hidden = true;
    this.app.sfx('tap');
    this.updateSrActions();
    this.showIntro();
  }

  /** A new element's tip, else how to play — once per round, briefly, without covering the level. */
  private introShown = -1;
  private showIntro(): void {
    if (this.introShown === this.epoch) return;
    this.introShown = this.epoch;
    if (this.pendingTip) this.showTipBanner();
    else if (!this.app.qa && !this.hintOn) this.showToast(this.howto, 2600);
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
    // levels start on their own, so only the player's own actions count as progress worth confirming
    return (p === 'running' || p === 'paused') && this.driver.log.length > 0;
  }

  async requestExit(): Promise<void> {
    if (this.roundInProgress) {
      this.driver.pause();
      // Declining keeps the round frozen behind the pause menu; nothing is lost.
      if (!(await this.app.confirm(t('confirm.lose')))) { this.showPause(); return; }
    }
    this.app.showLevels(this.index);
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
    this.shakeAt = -10;
    this.chargeAt = -10;
    delete this.el.dataset.result;
    this.startBar.hidden = !this.app.qa;
    this.updateCounter();
    this.updateSrActions();
    this.epoch++;
    this.hintToastShown = '';
    this.readyUntil = 0;
    if (!this.app.qa) this.start();
  }

  private showPause(): void {
    const d = h('div', { class: 'dialog', 'data-testid': 'pause' },
      h('h2', {}, t('pause.title')),
      h('p', { class: 'muted' }, `${t('game.levelNo', { n: this.index + 1 })} · ${levelName(this.level, getLocale())}`),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', 'data-testid': 'btn-resume', onclick: () => { this.app.closeOverlay(); this.last = performance.now(); this.driver.resume(this.last); } }, t('pause.continue')),
        h('button', { 'data-testid': 'btn-pause-restart', onclick: () => void this.restart() }, svg(ICON.restart), h('span', {}, t('pause.restart'))),
        h('button', { 'data-testid': 'btn-exit', onclick: () => void this.requestExit() }, t('pause.exit'))));
    this.app.showOverlay(d);
  }

  private onEnded(): void {
    if (this.resultHandled) return; // a round can only end once
    this.resultHandled = true;
    const s = this.driver.sim.state;
    const stars = this.driver.sim.starCount;
    const fast = this.app.speed > 1;
    if (s.outcome === 'win') {
      // Progress is committed immediately; the overlay below is presentation only.
      const before = this.app.achievements;
      const rec = this.app.store.recordWin(this.index, this.level.id, stars, s.endTick, this.level.rev ?? 1);
      this.app.sfx('win', [20, 40, 30]);
      if (rec.unlocked) this.app.sfx('unlock');
      this.chargeAt = this.time;
      this.burst(s.px, s.py, 30, COLORS.orb);
      this.burst(s.px, s.py, 18, COLORS.reactor);
      this.burst(s.px, s.py, 12, COLORS.star);
      this.el.dataset.result = 'win';
      const fresh = [...this.app.achievements].filter((a) => !before.has(a));
      window.setTimeout(() => { if (!this.destroyed) this.showWin(stars, s.endTick, rec.newBest, rec.unlocked, fresh); }, this.app.reducedMotion || fast ? 150 : 700);
    } else {
      this.app.sfx('fail', 60);
      this.shakeAt = this.time;
      this.el.dataset.result = 'fail';
      const reason = (`fail.${s.failReason}`) as StringKey;
      window.setTimeout(() => { if (!this.destroyed) this.showFail(reason); }, this.app.reducedMotion || fast ? 100 : 500);
    }
  }

  private showWin(stars: number, endTick: number, newBest: boolean, unlocked: number | null, fresh: string[] = []): void {
    const last = this.index === LEVELS.length - 1;
    const secs = ((endTick + 1) / TICKS_PER_SECOND).toFixed(2);
    const big = starsRow(stars);
    big.className = 'big-stars';
    big.setAttribute('aria-label', t('win.stars', { n: stars }));
    const sectorDone = (this.index + 1) % SECTOR_SIZE === 0;
    const d = h('div', { class: `dialog win${this.level.boss ? ' boss' : ''}`, 'data-testid': 'win', 'data-stars': stars, 'data-tick': endTick },
      h('h2', {}, last ? t('complete.title') : t('win.title')),
      big,
      h('p', {}, t('win.stars', { n: stars })),
      h('p', { class: 'muted' }, t('win.time', { s: secs })),
      newBest ? h('span', { class: 'badge tag' }, t('win.newBest')) : '',
      this.level.boss ? h('p', { class: 'boss-line' }, svg(ICON.flare), t('win.challenge')) : '',
      sectorDone && !last ? h('p', { class: 'sector-line' }, t('win.sectorDone', { name: sectorName(sectorOf(this.index), getLocale()) })) : '',
      unlocked ? h('p', { class: 'unlocked', 'data-testid': 'unlocked' }, svg(ICON.check), t('win.unlocked', { n: unlocked })) : '',
      last ? h('p', {}, t('complete.body')) : '',
      ...fresh.map((a) => h('p', { class: 'ach-line', 'data-testid': 'new-achievement', 'data-ach': a }, svg(ICON.trophy), t('win.achievement', { name: t(`ach.${a}` as StringKey) }))),
      h('div', { class: 'actions' },
        last
          ? h('button', { class: 'primary', 'data-testid': 'btn-complete-home', onclick: () => this.app.showHome() }, t('complete.home'))
          : h('button', { class: 'primary', 'data-testid': 'btn-next', onclick: () => this.app.startLevel(this.index + 1) }, h('span', {}, t('win.next')), svg(ICON.next, 'flip-rtl')),
        h('div', { class: 'actions-row' },
          h('button', { 'data-testid': 'btn-replay', onclick: () => void this.restart(false) }, svg(ICON.restart), h('span', {}, t('win.replay'))),
          h('button', { 'data-testid': 'btn-win-levels', onclick: () => this.app.showLevels(Math.min(LEVELS.length - 1, this.index + 1)) }, svg(ICON.grid), h('span', {}, t('win.levels'))))));
    this.app.showOverlay(d);
    const kind: CelebrationKind | null = last ? 'finale' : sectorDone ? 'sector' : this.level.boss ? 'challenge' : null;
    const ov = d.parentElement;
    if (kind && ov) {
      const colors = kind === 'finale' ? SECTORS.map((x) => x.theme[2]) : [sectorOf(this.index).theme[2], '#FFD36E', '#FFFFFF'];
      celebrate(ov, kind, colors, this.app.reducedMotion);
      d.classList.add(`celebrate-${kind}`);
      if (kind !== 'challenge') this.app.sfx('unlock', kind === 'finale' ? [30, 60, 30, 60, 80] : [20, 40, 40]);
    }
  }

  private showFail(reason: StringKey): void {
    const d = h('div', { class: 'dialog fail', 'data-testid': 'fail', 'data-reason': this.driver.sim.state.failReason ?? '' },
      h('h2', {}, t('fail.title')),
      h('p', { 'data-testid': 'fail-reason' }, t(reason)),
      h('div', { class: 'actions' },
        h('button', { class: 'primary', 'data-testid': 'btn-retry', onclick: () => void this.restart(false) }, svg(ICON.restart), h('span', {}, t('fail.retry'))),
        h('button', { 'data-testid': 'btn-fail-levels', onclick: () => this.app.showLevels(this.index) }, svg(ICON.grid), h('span', {}, t('win.levels')))));
    this.app.showOverlay(d);
  }

  // ---------- hints ----------
  /** Plan is stale when the player acted, the level restarted, or the planned moment has passed. */
  private planStale(): boolean {
    if (this.planLog !== this.driver.log.length || this.planEpoch !== this.epoch) return true;
    const p = this.plan;
    return !!p && p.kind === 'plan' && p.plan.length > 0 && this.driver.sim.state.tick > p.plan[0][0] + HINT_NOW_WINDOW * 2;
  }

  /** Advance the planner within a small time budget per frame, so the game never stutters. */
  private stepPlanner(budgetMs = 6): void {
    if (!this.hintOn || this.driver.phase === 'ended') return;
    if (!this.planJob && this.planStale()) {
      this.planJob = planGen(this.driver.sim, this.level.solution, this.driver.log);
      this.planLog = this.driver.log.length;
      this.planEpoch = this.epoch;
      this.plan = null;
    }
    if (!this.planJob) return;
    const t0 = performance.now();
    do {
      const r = this.planJob.next();
      if (r.done) { this.plan = r.value; this.planJob = null; this.showHintToast(); return; }
    } while (performance.now() - t0 < budgetMs);
  }

  /** Is the timing of the next planned action important (not free for a second or more)? */
  private get planTimed(): boolean {
    const p = this.plan;
    return !!p && p.kind === 'plan' && p.slack < 60;
  }

  private hintState(): HintState | null {
    const p = this.plan;
    if (!this.hintOn || !p || p.kind !== 'plan' || !p.plan.length) return null;
    const [at, action] = p.plan[0];
    if (this.hintStep < 4 || !this.planTimed) return { action, cue: 'none', intensity: 0 };
    const d = at - this.driver.sim.state.tick;
    if (Math.abs(d) <= HINT_NOW_WINDOW) return { action, cue: 'now', intensity: 1 };
    if (d > 0 && d <= HINT_LEAD) return { action, cue: 'soon', intensity: 1 - (d - HINT_NOW_WINDOW) / (HINT_LEAD - HINT_NOW_WINDOW) };
    return { action, cue: 'none', intensity: 0 };
  }

  private hintPath(): [number, number][] | null {
    const p = this.plan;
    return this.hintStep >= 2 && p && p.kind === 'plan' ? p.path : null;
  }

  /** Each press reveals one more step; a press after the last step turns the hint off. Hints never cost stars. */
  toggleHint(): void {
    this.hintStep = this.hintStep >= 4 ? 0 : this.hintStep + 1;
    this.el.classList.toggle('hint-on', this.hintOn);
    this.el.dataset.hintStep = String(this.hintStep);
    this.hintToastShown = '';
    if (!this.hintOn) { this.showToast(''); return; }
    if (this.hintStep === 1) { this.planLog = -1; this.planJob = null; }
    this.stepPlanner(40);
    if (!this.planJob) this.showHintToast();
    else this.showToast(t('game.hint.thinking'));
  }

  private hintKey(): StringKey {
    const p = this.plan;
    if (!p || p.kind === 'none') return 'game.hint.none';
    if (p.kind === 'lost') return 'game.hint.lost';
    if (!p.plan.length) return 'game.hint.wait';
    const a = p.plan[0][1];
    const kind = a === 'pop' ? 'pop' : a.startsWith('fan:') ? 'fan' : 'cut';
    switch (this.hintStep) {
      case 1: return `game.hint.s1.${kind}` as StringKey;
      case 2: return `game.hint.s2.${p.meets ?? 'win'}` as StringKey;
      case 3: return `game.hint.s3.${kind}` as StringKey;
      default: return this.planTimed ? `game.hint.s4.${kind}` as StringKey : 'game.hint.s4.free';
    }
  }

  private showHintToast(): void {
    if (!this.hintOn || this.planJob) return;
    const key = this.hintKey();
    const no3 = this.plan?.kind === 'plan' && this.plan.stars < 3 ? ` ${t('game.hint.no3')}` : '';
    const msg = t(key) + no3;
    if (msg === this.hintToastShown) return;
    this.hintToastShown = msg;
    this.showToast(msg, 3500);
    this.toast.dataset.hint = key;
  }

  private showTipBanner(): void {
    const tip = this.pendingTip;
    if (!tip) return;
    this.pendingTip = null;
    this.showToast(tip.text, 5000);
    this.toast.dataset.tip = tip.keys.join(' ');
  }

  private showToast(msg: string, ms = 0): void {
    delete this.toast.dataset.tip;
    delete this.toast.dataset.hint;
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
    if (this.driver.phase === 'ready' && this.readyUntil) { this.start(true); this.gesture.cut = true; return; }
    if (this.driver.phase === 'ready') {
      this.startBtn.classList.remove('nudge');
      void this.startBtn.offsetWidth;
      this.startBtn.classList.add('nudge');
      return;
    }
    // Taps act on press (not release) so the timing matches the player's intent.
    const s = this.driver.sim.state;
    if (s.mode === 'bubble' && s.activeBubble >= 0) {
      const r = this.level.data.bubbles[s.activeBubble][2] + POP_TOLERANCE_PX / this.renderer.scale;
      if (Math.hypot(p.x - s.px, p.y - s.py) <= r) { this.act('pop', e.timeStamp); return; }
    }
    let best = -1, bestD = Infinity;
    this.level.data.fans.forEach((f, i) => {
      if ((f[6] ?? 0) === 0) return;
      const b = fanButton(f);
      const dd = Math.hypot(p.x - b.x, p.y - b.y);
      if (dd <= FAN_BUTTON_R + FAN_TOLERANCE_PX / this.renderer.scale && dd < bestD) { best = i; bestD = dd; }
    });
    if (best >= 0) { this.act(`fan:${best}`, e.timeStamp); this.gesture.cut = true; }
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
      // One swipe cuts at most one rope: the one nearest the swipe (not the first in level order).
      const ball = { x: s.px, y: s.py };
      let pick: string | null = null, pickD = Infinity;
      for (const r of this.level.data.ropes) {
        if (!s.ropes.includes(r[0])) continue;
        const d = swipeRopeDistance(g.last, p, { x: r[1], y: r[2] }, ball, 10);
        if (d <= tol && d < pickD) { pick = r[0]; pickD = d; }
      }
      if (pick && this.act(`cut:${pick}`, e.timeStamp)) g.cut = true;
    }
    g.last = p;
  };

  private onUp = (e: PointerEvent): void => {
    if (this.gesture?.id === e.pointerId) this.gesture = null;
  };

  /** Send an action to the engine; feedback only if accepted. */
  act(action: Action, atMs?: number): boolean {
    const s = this.driver.sim.state;
    const ok = this.driver.input(action, atMs);
    if (!ok) return false;
    if (action.startsWith('cut:')) {
      const r = this.level.data.ropes.find((x) => x[0] === action.slice(4))!;
      this.fading.push({ ax: r[1], ay: r[2], bx: s.px, by: s.py, born: this.time, id: r[0] });
    }
    return true;
  }

  /** QA hook: schedule actions at exact ticks. */
  schedule(events: TimedAction[]): void {
    this.driver.setSchedule(events);
  }

  // ---------- loop ----------
  private frame = (now: number): void => {
    if (this.destroyed) return;
    this.frames++;
    const dt = Math.min(0.25, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    if (this.readyUntil && this.time >= this.readyUntil && this.driver.phase === 'ready') this.start(true);
    const events = this.driver.advance(dt, now);
    let refresh = false;
    for (const ev of events) {
      switch (ev.type) {
        case 'cut': this.app.sfx('cut', 12); refresh = true; break;
        case 'star': {
          const st = this.level.data.stars[ev.star];
          this.app.sfx('star', 8);
          this.burst(st[0], st[1], 12, COLORS.star);
          this.updateCounter();
          break;
        }
        case 'bounce': this.app.sfx('bounce', 10); break;
        case 'shatter': {
          const p = this.level.data.platforms[ev.platform];
          this.app.sfx('shatter', 18);
          this.burst((p[0] + p[1]) / 2, p[2] + 4, 16, COLORS.crystal);
          break;
        }
        case 'fan': this.app.sfx(ev.on ? 'switchOn' : 'switchOff', 8); refresh = true; break;
        case 'bubble': this.app.sfx('bubble'); refresh = true; break;
        case 'pop': this.app.sfx('pop', 10); this.burst(this.driver.sim.state.px, this.driver.sim.state.py, 10, '#BFDDF8'); refresh = true; break;
        case 'portal': this.app.sfx('portal', 10); break;
        default: break;
      }
    }
    if (refresh) this.updateSrActions();
    if (this.driver.phase === 'ended') this.onEnded();
    else this.stepPlanner();
    this.particles = this.particles.filter((p) => this.time - p.born < p.life);
    this.fading = this.fading.filter((f) => this.time - f.born < 0.5);
    this.render();
    this.raf = requestAnimationFrame(this.frame);
  };

  private render(): void {
    if (!this.renderer) return;
    const s = this.driver.sim.state;
    const still = this.app.reducedMotion;
    this.renderer.draw(this.level.data, s, {
      time: this.time,
      hint: this.hintState(),
      hintPath: this.hintPath(),
      countdown: this.readyLeft(),
      fading: this.fading,
      particles: still ? [] : this.particles,
      reducedMotion: still,
      trail: this.trail,
      theme: sectorOf(this.index).theme,
      motif: sectorOf(this.index).index,
      skin: this.skin,
      trailStyle: this.trailStyle,
      shake: Math.max(0, 1 - (this.time - this.shakeAt) / 0.4),
      charge: this.chargeAt > 0 ? Math.max(0, Math.min(1, (this.time - this.chargeAt) / 0.5)) : 0,
    });
    this.canvas.setAttribute('aria-label', t('a11y.canvas', { state: t(`a11y.state.${s.mode}` as StringKey), stars: this.driver.sim.starCount }));
    this.el.dataset.tick = String(s.tick);
    this.el.dataset.phase = this.driver.phase;
  }

  private burst(x: number, y: number, n: number, color: string): void {
    if (this.app.reducedMotion) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const sp = 40 + Math.random() * 80;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, born: this.time, life: 0.5 + Math.random() * 0.4, color, size: 1.5 + Math.random() * 2.2 });
    }
  }

  private updateCounter(): void {
    const n = this.driver.sim.starCount;
    this.starCounter.replaceChildren(svg(ICON.starOn), `${n}/3`);
    this.starCounter.setAttribute('aria-label', t('game.stars', { n }));
    this.starCounter.classList.remove('pulse');
    void this.starCounter.offsetWidth;
    if (n) this.starCounter.classList.add('pulse');
  }

  /** Keyboard / screen-reader equivalents of the touch gestures (visible on focus). */
  private updateSrActions(): void {
    const s = this.driver.sim.state;
    const btns: HTMLElement[] = [];
    if (this.driver.phase !== 'ready') {
      for (const id of s.ropes) btns.push(h('button', { 'data-testid': `sr-cut-${id}`, onclick: () => this.act(`cut:${id}`) }, t('a11y.cutRope', { id })));
      if (s.mode === 'bubble') btns.push(h('button', { 'data-testid': 'sr-pop', onclick: () => this.act('pop') }, t('a11y.pop')));
      this.level.data.fans.forEach((f, i) => {
        if ((f[6] ?? 0) > 0) btns.push(h('button', { 'data-testid': `sr-fan-${i}`, onclick: () => this.act(`fan:${i}`) }, t('a11y.toggleFan', { n: i + 1 })));
      });
    }
    this.srActions.replaceChildren(...btns);
  }
}
