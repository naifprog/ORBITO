/**
 * Authored level specs for the 100-level campaign. Each spec is a hand-designed layout and an
 * intended plan; tools/levelgen/build.ts places the reactor/stars on the simulated trajectory,
 * verifies solvability and measures difficulty. O01–O10 are the original GDD levels, verbatim.
 */
import type { Action, Fan, Hazard, Platform, Portal, Bubble, Rope, TimedAction, LevelData } from '../../src/core/types.ts';
import { LEVELS as ORIGINAL } from '../../src/levels/levels.ts';
import type { Step } from './lib.ts';

export interface AutoDevice {
  kind: 'portal' | 'bubble' | 'platform' | 'mine';
  /** tick of the traced trajectory where the device is placed */
  t: number;
  dx?: number; dy?: number; r?: number;
  exit?: [number, number];
  w?: number; rest?: number; crystal?: boolean;
  mdx?: number; mdy?: number; period?: number;
}

export interface Spec {
  id: string;
  name: [ar: string, en: string];
  boss?: boolean;
  intro?: string;
  fixed?: { data: LevelData; solution: TimedAction[] };
  layout: { start: [number, number]; ropes?: Rope[]; fans?: Fan[]; platforms?: Platform[]; bubbles?: Bubble[]; portals?: Portal[]; hazards?: Hazard[] };
  auto?: AutoDevice[];
  /** script mode (resolved by lib.resolveScript); replaces plan/auto */
  script?: Step[];
  plan: TimedAction[];
  /** reactor position: fraction of the path after the last action (default 0.8) */
  goal?: number;
  goalBy?: number;
  /** allowed reactor radii for the search */
  goalR?: number[];
  /** explicit stars as [tick, normal offset] */
  stars?: [number, number?][];
  /** hazards beside the path: [fraction of path, side ±1, gap, radius] */
  guards?: [number, number, number, number][];
  /** mines placed on the path of the obvious move */
  traps?: number;
  tries?: number;
  minWindow?: number;
  /** narrowest allowed 3★ window (ticks) */
  min3?: number;
}

/** Drifting mine placed on the path at tick t, displaced by `amp` exactly at t (sin = ±1). */
const mine = (t: number, amp: number, k = 1, axis: 'x' | 'y' = 'x', r = 12): AutoDevice => {
  // centre(t) = base + amp·sin(2πt/period); with period = 4t/(4k+1) the sine is +1 at tick t,
  // so the mine sits `amp` away from the intended path exactly when the orb passes.
  const period = Math.round((4 * t) / (4 * k + 1));
  return { kind: 'mine', t, r, mdx: axis === 'x' ? amp : 0, mdy: axis === 'y' ? amp : 0, period };
};
const C = (cut: string, at?: number | [number, number]): Step => ({ cut, at });
const POP = (lo: number, hi: number): Step => ({ pop: [lo, hi] });
const F = (fan: number, at: number | [number, number]): Step => ({ fan, at });
const PUT = (put: 'bubble' | 'portal' | 'platform' | 'crystal' | 'mine', after: number, o: Partial<Extract<Step, { put: string }>> = {}): Step => ({ put, after, ...o } as Step);
const c = (rope: string, t: number): TimedAction => [t, `cut:${rope}` as Action];
const pop = (t: number): TimedAction => [t, 'pop'];
const sw = (fan: number, t: number): TimedAction => [t, `fan:${fan}` as Action];

function orig(id: string, ar: string, en: string, extra: Partial<Spec> = {}): Spec {
  const l = ORIGINAL.find((x) => x.id === id)!;
  return { id, name: [ar, en], fixed: { data: l.data, solution: l.solution }, layout: { start: l.data.start }, plan: l.solution, ...extra };
}

export const SPECS: Spec[] = [
  // ───────────── Sector 1 · First Orbit (1–10) ─────────────
  orig('O01', 'السقوط الأول', 'First Drop', { intro: 'cut' }),
  orig('O02', 'اجمع الطاقة', 'Gather the Energy', { intro: 'stars' }),
  orig('O06', 'مروحة جانبية', 'Side Fan', { intro: 'fan' }),
  orig('O05', 'الارتداد', 'Rebound', { intro: 'bounce' }),
  orig('O04', 'التأرجح', 'The Swing', { boss: true, intro: 'swing' }),

  orig('O09', 'بوابة النقل', 'Transfer Portal', { intro: 'portal' }),
  orig('O07', 'تجنب الحاجز', 'Avoid the Barrier', { intro: 'hazard' }),
  {
    id: 'L008', name: ['تيار صاعد', 'Updraft'],
    layout: { start: [250, 90], ropes: [['A', 250, 30]], fans: [[150, 240, 350, 380, -420, -350]] },
    plan: [c('A', 0)],
  },
  {
    id: 'L009', name: ['فقاعة الريح', 'Wind Bubble'], intro: 'bubble',
    layout: { start: [90, 250], ropes: [['A', 90, 190]], bubbles: [[90, 420, 22]], fans: [[40, 50, 340, 175, 450, 0]] },
    plan: [c('A', 0), pop(255)],
  },
  orig('O03', 'حبلان بالترتيب', 'Two Ropes in Order', { boss: true, intro: 'tworopes' }),

  // ───────────── Sector 2 · Wind Gardens (11–20) ─────────────
  {
    id: 'L011', name: ['قوس التأرجح', 'Swing Arc'],
    layout: { start: [100, 95], ropes: [['A', 200, 35]] },
    plan: [c('A', 80)], guards: [[0.7, 1, 12, 12]],
  },
  {
    id: 'L012', name: ['أيّهما أولًا؟', 'Which First?'],
    layout: { start: [180, 150], ropes: [['A', 100, 40], ['B', 260, 40]] },
    plan: [c('B', 0), c('A', 40)],
  },
  {
    id: 'L013', name: ['متعرّج', 'Zigzag'],
    layout: { start: [70, 80], ropes: [['A', 70, 25]], fans: [[30, 140, 220, 230, 520, 0], [140, 290, 340, 380, -560, 0]], platforms: [[40, 300, 470, 0.75]] },
    plan: [c('A', 0)],
  },
  {
    id: 'L014', name: ['بوابة التأرجح', 'Swing Portal'],
    layout: { start: [200, 80], ropes: [['A', 110, 35]] },
    auto: [{ kind: 'portal', t: 110, exit: [300, 90] }],
    plan: [c('A', 70)],
  },
  orig('O08', 'فقاعة الصعود', 'Rising Bubble', { boss: true }),

  {
    id: 'L016', name: ['نسيم الفقاعة', 'Bubble Breeze'],
    layout: { start: [270, 100], ropes: [['A', 270, 40]], fans: [[20, 40, 300, 170, -480, 0]] },
    auto: [{ kind: 'bubble', t: 70 }],
    plan: [c('A', 0), pop(120)],
  },
  {
    id: 'L017', name: ['حرّاس الطريق', 'Path Guards'],
    layout: { start: [100, 60], ropes: [['A', 200, 40]] },
    plan: [c('A', 50)], guards: [[0.4, -1, 10, 12], [0.75, 1, 10, 12]], traps: 1,
  },
  {
    id: 'L018', name: ['سقوط مزدوج', 'Double Drop'],
    layout: { start: [180, 80], ropes: [['A', 180, 30]], fans: [[20, 120, 200, 260, 380, 40]] },
    auto: [{ kind: 'portal', t: 70, exit: [60, 60] }],
    plan: [c('A', 0)],
  },
  {
    id: 'L019', name: ['ارتداد الحبلين', 'Twin Rebound'],
    layout: { start: [180, 110], ropes: [['A', 120, 40], ['B', 240, 40]] },
    auto: [{ kind: 'platform', t: 110, w: 100, rest: 0.85 }],
    plan: [c('A', 0), c('B', 45)],
  },
  orig('O10', 'مفاعل الطاقة', 'Energy Reactor', { boss: true }),

  // ───────────── Sector 3 · Switch Station (21–30) ─────────────
  {
    id: 'L021', name: ['المفتاح الأول', 'First Switch'], intro: 'switch',
    layout: { start: [80, 90], ropes: [['A', 80, 30]], fans: [[40, 200, 330, 330, 520, 0, 2]] },
    plan: [c('A', 0), sw(0, 80)],
  },
  {
    id: 'L022', name: ['أطفئ الريح', 'Kill the Wind'],
    layout: { start: [280, 80], ropes: [['A', 280, 25]], fans: [[100, 150, 350, 300, -600, 0, 1]], hazards: [[40, 270, 18]] },
    plan: [c('A', 0), sw(0, 90)],
  },
  {
    id: 'L023', name: ['مفتاحان وخدعة', 'Two Switches'],
    layout: { start: [220, 80], ropes: [['A', 220, 25]], fans: [[190, 160, 345, 270, 520, 0, 2], [20, 300, 345, 420, -650, 0, 2]] },
    plan: [c('A', 0), sw(0, 75)],
  },
  {
    id: 'L024', name: ['تأرجح وتيار', 'Swing & Lift'],
    layout: { start: [90, 100], ropes: [['A', 180, 35]], fans: [[180, 250, 350, 420, 0, -950, 2]] },
    plan: [c('A', 75), sw(0, 120)],
  },
  {
    id: 'L025', name: ['دوّامة المحطة', 'Station Vortex'], boss: true,
    layout: { start: [90, 120], ropes: [['A', 90, 60]], fans: [[40, 30, 330, 150, 520, 0, 2]] },
    auto: [{ kind: 'bubble', t: 55 }],
    plan: [c('A', 0), pop(95), sw(0, 110), sw(0, 140)],
  },
  {
    id: 'L026', name: ['حوّامة', 'Hover'],
    layout: { start: [80, 80], ropes: [['A', 80, 25]], fans: [[40, 150, 330, 330, 260, -1100, 1]] },
    plan: [c('A', 0), sw(0, 150)],
  },
  {
    id: 'L027', name: ['بوابة المفتاح', 'Switch Portal'],
    layout: { start: [270, 90], ropes: [['A', 270, 35]], fans: [[20, 250, 340, 350, 500, 0, 2]] },
    auto: [{ kind: 'portal', t: 55, exit: [60, 70] }],
    plan: [c('A', 0), sw(0, 95)],
  },
  {
    id: 'L028', name: ['حبلان ومفتاح', 'Ropes & Switch'],
    layout: { start: [180, 130], ropes: [['A', 110, 40], ['B', 250, 40]], fans: [[190, 230, 345, 360, 0, -1000, 2]] },
    plan: [c('A', 0), c('B', 40), sw(0, 80)],
  },
  {
    id: 'L029', name: ['فقاعة محروسة', 'Guarded Bubble'],
    layout: { start: [180, 70], ropes: [['A', 180, 20]], fans: [[30, 30, 330, 120, -450, 0]] }, plan: [],
    script: [C('A'), PUT('bubble', 70), POP(40, 100)], guards: [[0.85, 1, 10, 12]], traps: 1,
  },
  {
    id: 'L030', name: ['لوحة التحكم', 'Control Board'], boss: true,
    layout: { start: [60, 100], ropes: [['A', 60, 40]], fans: [[20, 160, 220, 260, 600, 0, 2], [160, 300, 345, 420, 0, -1200, 2]] }, plan: [],
    script: [C('A'), F(0, [50, 70]), F(0, [10, 30]), F(1, [15, 45]), F(1, [20, 60])],
  },

  // ───────────── Sector 4 · Crystal Caverns (31–40) ─────────────
  {
    id: 'L031', name: ['بلّورة هشّة', 'Fragile Crystal'], intro: 'crystal',
    layout: { start: [120, 80], ropes: [['A', 120, 25]], fans: [[60, 250, 300, 330, 350, 0]] },
    auto: [{ kind: 'platform', t: 120, w: 120, rest: 0.85, crystal: true }],
    plan: [c('A', 0)],
  },
  {
    id: 'L032', name: ['صلب وبلّور', 'Solid & Crystal'],
    layout: { start: [170, 90], ropes: [['A', 260, 30]], fans: [[100, 130, 345, 250, -300, 0]] }, plan: [],
    script: [C('A', [50, 90]), PUT('platform', 25, { w: 100 }), PUT('crystal', 70, { w: 90, rest: 0.75 })],
  },
  {
    id: 'L033', name: ['قفزة البلّور', 'Crystal Hop'],
    layout: { start: [80, 90], ropes: [['A', 170, 35]] },
    auto: [{ kind: 'platform', t: 125, w: 80, crystal: true, rest: 0.9 }],
    plan: [c('A', 70)],
  },
  {
    id: 'L034', name: ['سلّم الريح', 'Wind Ladder'],
    layout: { start: [300, 70], ropes: [['A', 300, 20]], fans: [[150, 200, 345, 300, -380, -200], [20, 330, 200, 440, 300, 0]] }, plan: [],
    script: [C('A', [20, 60]), PUT('crystal', 75, { w: 110 })],
  },
  {
    id: 'L035', name: ['كاتدرائية البلّور', 'Crystal Cathedral'], boss: true,
    layout: { start: [150, 120], ropes: [['A', 80, 40], ['B', 220, 40]], fans: [[150, 280, 345, 400, 500, 0, 2]] }, plan: [],
    script: [C('B'), C('A', [30, 70]), PUT('crystal', 50, { w: 80, rest: 0.9 }), F(0, [10, 60])], traps: 1,
  },
  {
    id: 'L036', name: ['ممر البلّور', 'Crystal Corridor'],
    layout: { start: [70, 80], ropes: [['A', 70, 25]], fans: [[30, 150, 200, 250, 420, 0]] },
    auto: [{ kind: 'portal', t: 80, exit: [280, 60] }, { kind: 'platform', t: 150, w: 100, crystal: true }],
    plan: [c('A', 0)],
  },
  {
    id: 'L037', name: ['فقاعة فوق البلّور', 'Bubble over Crystal'],
    layout: { start: [240, 120], ropes: [['A', 240, 60]], fans: [[20, 40, 300, 140, -420, 0]] }, plan: [],
    script: [C('A'), PUT('bubble', 60), POP(30, 80), PUT('crystal', 70, { w: 100 })],
  },
  {
    id: 'L038', name: ['ارتداد مزدوج', 'Double Rebound'],
    layout: { start: [90, 70], ropes: [['A', 160, 30]] },
    auto: [{ kind: 'platform', t: 110, w: 70, crystal: true, rest: 0.9 }, { kind: 'platform', t: 200, w: 70, crystal: true, rest: 0.9 }],
    plan: [c('A', 55)],
  },
  {
    id: 'L039', name: ['تأرجح محروس', 'Guarded Swing'],
    layout: { start: [280, 100], ropes: [['A', 190, 30]] },
    auto: [{ kind: 'platform', t: 140, w: 90, crystal: true, rest: 0.85 }],
    plan: [c('A', 80)], guards: [[0.5, -1, 10, 13], [0.8, 1, 10, 13]],
  },
  {
    id: 'L040', name: ['قلب البلّور', 'Crystal Heart'], boss: true,
    layout: { start: [180, 140], ropes: [['A', 90, 40], ['B', 180, 30], ['C', 270, 40]], fans: [[20, 40, 340, 120, 380, 0]] }, plan: [],
    script: [C('B'), C('C', [15, 40]), C('A', [20, 80]), PUT('crystal', 40, { w: 80, rest: 0.9 }), PUT('bubble', 40), POP(30, 90)],
  },

  // ───────────── Sector 5 · Drift Mines (41–50) ─────────────
  {
    id: 'L041', name: ['لغم طافٍ', 'Drifting Mine'], intro: 'mine',
    layout: { start: [180, 90], ropes: [['A', 180, 35]] }, plan: [],
    script: [C('A', [20, 60]), PUT('mine', 95, { amp: 60, k: 1 })],
  },
  {
    id: 'L042', name: ['لغمان', 'Two Mines'],
    layout: { start: [90, 100], ropes: [['A', 180, 40]] }, plan: [],
    script: [C('A', [55, 85]), PUT('mine', 35, { amp: 55 }), PUT('mine', 70, { amp: 45, axis: 'y', k: 2 })],
  },
  {
    id: 'L043', name: ['فقاعة بين الألغام', 'Bubble Among Mines'],
    layout: { start: [100, 220], ropes: [['A', 100, 160]], fans: [[60, 40, 340, 150, 400, 0]] }, plan: [],
    script: [C('A'), PUT('bubble', 75), POP(40, 110), PUT('mine', 40, { amp: 50 })],
  },
  {
    id: 'L044', name: ['مفتاح وألغام', 'Switch & Mines'],
    layout: { start: [70, 80], ropes: [['A', 70, 25]], fans: [[30, 180, 300, 300, 520, 0, 2]] }, plan: [],
    script: [C('A', [10, 50]), F(0, [55, 85]), PUT('mine', 30, { amp: 55, axis: 'y' })],
  },
  {
    id: 'L045', name: ['حقل الألغام', 'Minefield'], boss: true,
    layout: { start: [180, 130], ropes: [['A', 100, 40], ['B', 260, 40]], fans: [[20, 260, 200, 380, 450, 0]] },
    auto: [mine(90, 50, 1), mine(150, 60, 2, 'y')],
    plan: [c('B', 10), c('A', 52)], traps: 1,
  },
  {
    id: 'L046', name: ['بوابة اللغم', 'Mine Portal'],
    layout: { start: [280, 80], ropes: [['A', 280, 25]] },
    auto: [{ kind: 'portal', t: 70, exit: [70, 60] }, mine(140, 55, 1)],
    plan: [c('A', 30)],
  },
  {
    id: 'L047', name: ['ألغام عمودية', 'Vertical Mines'],
    layout: { start: [60, 120], ropes: [['A', 150, 40]] }, plan: [],
    script: [C('A', [40, 80]), PUT('mine', 30, { amp: 50, axis: 'y' }), PUT('mine', 60, { amp: 45, axis: 'y', k: 2 })],
  },
  {
    id: 'L048', name: ['تيار بين الألغام', 'Current Through Mines'],
    layout: { start: [70, 70], ropes: [['A', 70, 20]], fans: [[30, 140, 330, 300, 240, -1050, 1]] }, plan: [],
    script: [C('A'), F(0, [130, 200]), PUT('mine', 30, { amp: 45 })],
  },
  {
    id: 'L049', name: ['بلّور وألغام', 'Crystal & Mines'],
    layout: { start: [250, 80], ropes: [['A', 250, 25]], fans: [[100, 120, 345, 260, -260, 0]] }, plan: [],
    script: [C('A', [10, 50]), PUT('crystal', 90, { w: 90, rest: 0.85 }), PUT('mine', 50, { amp: 55, k: 2 })],
  },
  {
    id: 'L050', name: ['عاصفة الألغام', 'Mine Storm'], boss: true,
    layout: { start: [100, 110], ropes: [['A', 100, 50]], fans: [[160, 200, 345, 330, 0, -1150, 2]] }, plan: [],
    script: [C('A'), PUT('bubble', 60), POP(40, 100), PUT('mine', 30, { amp: 50 }), F(0, [20, 60]), PUT('mine', 40, { amp: 45, axis: 'y', k: 2 })],
  },
];
