import { readFileSync } from 'node:fs';
import path from 'node:path';

// The generated service worker must scope cache lookups: current build first,
// then older Roku Pack caches only — Cache Storage is shared across the whole
// <user>.github.io origin, so a bare caches.match() can serve another site's
// files (or a stale Roku Pack build) ahead of the current one.
const script = readFileSync(path.join(__dirname, '..', 'scripts', 'add-service-worker.mjs'), 'utf8');

test('fetch handler checks the current cache before older Roku Pack caches', () => {
  const currentFirst = script.indexOf('const current = await caches.open(CACHE)');
  const olderLoop = script.indexOf("if (!key.startsWith('roku-pack-') || key === CACHE) continue;");
  expect(currentFirst).toBeGreaterThan(-1);
  expect(olderLoop).toBeGreaterThan(currentFirst);
});

test('no unscoped caches.match() lookups remain', () => {
  expect(script).not.toContain('caches.match(');
});

test('navigation fallback reads INDEX from the current cache specifically', () => {
  expect(script).toContain('await current.match(INDEX)');
});

test('notification clicks prefix app-relative payload paths with the base', () => {
  // Payloads carry '/activity' / '/log'; opening them raw lands on the domain
  // root (yuta519.github.io/activity) instead of inside the app.
  expect(script).toContain('const notificationTarget = (raw) => {');
  expect(script).toContain("if (url === '/') return '${base}/';");
  expect(script).toContain("!url.startsWith('${base}/')) return '${base}' + url;");
});
