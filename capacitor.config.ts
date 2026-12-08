import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Native shells (Android / iOS) around the offline single-file web build (dist/index.html).
 *
 * appId is a PLACEHOLDER: it must be replaced by the owner's own reverse-domain identifier
 * before the first store upload (it can never change after publishing). Google Play refuses
 * "com.example.*", so a build cannot be published by accident with it. See docs/BUILD_AND_RELEASE.md.
 */
const config: CapacitorConfig = {
  appId: 'com.example.orbito',
  appName: 'ORBITO',
  webDir: 'dist',
  backgroundColor: '#120E3A',
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#120E3A',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      launchAutoHide: true,
      backgroundColor: '#120E3A',
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#00000000',
    },
  },
};

export default config;
