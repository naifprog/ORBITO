/**
 * Post-build check: dist/ must be a single self-contained index.html with no
 * external resource references and no network APIs (offline requirement).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'dist';
const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => statSync(join(dir, f)).isFile());
const problems: string[] = [];
if (files.length !== 1 || files[0] !== 'index.html') problems.push(`expected only index.html, found: ${files.join(', ')}`);
const html = readFileSync(join(dir, 'index.html'), 'utf8');
for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
  if (!m[1].startsWith('data:') && !m[1].startsWith('#')) problems.push(`external reference: ${m[1]}`);
}
for (const m of html.matchAll(/url\(\s*["']?([^"')]+)/g)) {
  if (!m[1].startsWith('data:') && !m[1].startsWith('#')) problems.push(`external css url: ${m[1].slice(0, 80)}`);
}
for (const api of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource']) {
  if (html.includes(api)) problems.push(`network API present: ${api}`);
}
const kb = (Buffer.byteLength(html) / 1024).toFixed(1);
if (problems.length) {
  console.error(`standalone check FAILED (${kb} KiB):\n - ${problems.join('\n - ')}`);
  process.exit(1);
}
console.log(`standalone check OK: dist/index.html ${kb} KiB, no external references, no network APIs`);
