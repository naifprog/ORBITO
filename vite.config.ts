/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Production-only CSP: the game makes no network requests at all.
const csp: Plugin = {
  name: 'orbito-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<meta charset="UTF-8" />',
      `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src 'none'" />`,
    ),
};

// The build is a single self-contained index.html (JS, CSS and fonts inlined)
// so the prototype runs offline from a file or any static host.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile(), csp],
  build: { assetsInlineLimit: 100_000_000, cssCodeSplit: false, target: 'es2020', modulePreload: { polyfill: false } },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
