import { afterEach, describe, expect, it, vi } from 'vitest';
import { initNative, isNative, nativeBuzz, platform } from '../../src/platform/native.ts';

type CB = (ev: unknown) => void;
function fakeCapacitor() {
  const listeners: Record<string, CB> = {};
  const app = {
    addListener: vi.fn(async (e: string, cb: CB) => { listeners[e] = cb; return { remove() {} }; }),
    minimizeApp: vi.fn(async () => {}),
    exitApp: vi.fn(async () => {}),
  };
  const haptics = { impact: vi.fn(async () => {}), vibrate: vi.fn(async () => {}) };
  const statusBar = { setStyle: vi.fn(async () => {}) };
  const plugins: Record<string, unknown> = { App: app, Haptics: haptics, StatusBar: statusBar };
  (globalThis as Record<string, unknown>).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', registerPlugin: (n: string) => plugins[n] };
  return { listeners, app, haptics, statusBar };
}

afterEach(() => { delete (globalThis as Record<string, unknown>).Capacitor; });

describe('native shell integration', () => {
  it('does nothing in a browser', () => {
    expect(isNative()).toBe(false);
    expect(platform()).toBe('web');
    expect(nativeBuzz(20)).toBe(false);
    expect(() => initNative({ back: () => true, background: () => {} })).not.toThrow();
  });

  it('back button goes through the game; on home it minimises the app', async () => {
    const f = fakeCapacitor();
    let handled = true;
    const background = vi.fn();
    initNative({ back: () => handled, background });
    await Promise.resolve();
    f.listeners.backButton({ canGoBack: false });
    expect(f.app.minimizeApp).not.toHaveBeenCalled();
    handled = false;
    f.listeners.backButton({ canGoBack: false });
    expect(f.app.minimizeApp).toHaveBeenCalledTimes(1);
    f.listeners.appStateChange({ isActive: true });
    expect(background).not.toHaveBeenCalled();
    f.listeners.appStateChange({ isActive: false });
    expect(background).toHaveBeenCalledTimes(1);
    expect(f.statusBar.setStyle).toHaveBeenCalled();
  });

  it('haptics use the native engine with a strength matching the pattern', () => {
    const f = fakeCapacitor();
    expect(nativeBuzz(8)).toBe(true);
    expect(f.haptics.impact).toHaveBeenLastCalledWith({ style: 'LIGHT' });
    nativeBuzz([20, 40, 10]); // vibrate 20 + 10 = 30
    expect(f.haptics.impact).toHaveBeenLastCalledWith({ style: 'MEDIUM' });
    nativeBuzz(60);
    expect(f.haptics.vibrate).toHaveBeenLastCalledWith({ duration: 60 });
  });
});
