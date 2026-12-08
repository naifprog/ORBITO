/**
 * Native integration (Android / iOS via Capacitor), used only when the game runs inside the
 * native shell. The shell injects `window.Capacitor`; plugins are reached through its bridge,
 * so the web build stays a single offline file with no Capacitor code and no network APIs.
 *
 *  - Android back button → the same back handling as the browser (close dialog, pause, go back);
 *    on the home screen it leaves the app (minimise, progress is already saved).
 *  - App lifecycle: going to background pauses the round on its exact tick.
 *  - Haptics through the native engine (navigator.vibrate is missing on iOS).
 *  - Status bar: light text over the game's dark sky.
 */
type Listener = { remove(): Promise<void> | void };
interface AppPlugin {
  addListener(e: 'backButton', cb: (ev: { canGoBack: boolean }) => void): Promise<Listener>;
  addListener(e: 'appStateChange', cb: (ev: { isActive: boolean }) => void): Promise<Listener>;
  minimizeApp?(): Promise<void>;
  exitApp(): Promise<void>;
}
interface HapticsPlugin { impact(o: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }): Promise<void>; vibrate(o: { duration: number }): Promise<void> }
interface StatusBarPlugin { setStyle(o: { style: 'DARK' | 'LIGHT' | 'DEFAULT' }): Promise<void> }
interface CapacitorGlobal {
  isNativePlatform?(): boolean;
  getPlatform?(): string;
  registerPlugin?<T>(name: string): T;
  Plugins?: Record<string, unknown>;
}

function cap(): CapacitorGlobal | null {
  const c = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
  return c && c.isNativePlatform?.() ? c : null;
}

function plugin<T>(name: string): T | null {
  const c = cap();
  if (!c) return null;
  try { return (c.registerPlugin?.<T>(name) ?? (c.Plugins?.[name] as T | undefined)) ?? null; } catch { return null; }
}

export const isNative = (): boolean => cap() !== null;
export const platform = (): string => cap()?.getPlatform?.() ?? 'web';

export interface NativeHooks {
  /** handle a back press; return false when already on the home screen */
  back(): boolean;
  /** the app went to the background */
  background(): void;
}

export function initNative(h: NativeHooks): void {
  const app = plugin<AppPlugin>('App');
  if (!app) return;
  void app.addListener('backButton', () => {
    if (h.back()) return;
    // home screen: leave like any Android app (progress is saved after every change)
    void (app.minimizeApp ? app.minimizeApp() : app.exitApp());
  });
  void app.addListener('appStateChange', ({ isActive }) => { if (!isActive) h.background(); });
  void plugin<StatusBarPlugin>('StatusBar')?.setStyle({ style: 'DARK' }).catch(() => undefined);
}

/** Native vibration; returns false when not native (callers fall back to navigator.vibrate). */
export function nativeBuzz(ms: number | number[]): boolean {
  const hp = plugin<HapticsPlugin>('Haptics');
  if (!hp) return false;
  const total = Array.isArray(ms) ? ms.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) : ms;
  const p = total <= 12 ? hp.impact({ style: 'LIGHT' }) : total <= 30 ? hp.impact({ style: 'MEDIUM' }) : hp.vibrate({ duration: Math.min(300, total) });
  p.catch(() => undefined);
  return true;
}
