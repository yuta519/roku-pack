// Runs after `expo export --platform web`: adds the PWA tags, a service worker and 404.html to dist/.
import { createHash } from 'node:crypto';
import { copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DIST = 'dist';
const appConfig = JSON.parse(await readFile('app.json', 'utf8'));
const base = appConfig.expo.experiments.baseUrl;

const indexPath = path.join(DIST, 'index.html');
const headTags = [
  `<link rel="manifest" href="${base}/manifest.json">`,
  `<link rel="apple-touch-icon" href="${base}/icon.png">`,
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Roku Pack">',
].join('');
const registerScript = `<script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('${base}/sw.js');</script>`;
const html = (await readFile(indexPath, 'utf8'))
  .replace('</head>', `${headTags}</head>`)
  .replace('</body>', `${registerScript}</body>`);
await writeFile(indexPath, html);

const files = (await readdir(DIST, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile())
  .map((f) => path.relative(DIST, path.join(f.parentPath, f.name)).split(path.sep).join('/'))
  .filter((f) => f !== 'sw.js' && f !== '404.html')
  .sort();

// A new cache name for each build, so phones pick up the new files.
const hash = createHash('sha256');
for (const file of files) hash.update(file).update(await readFile(path.join(DIST, file)));
const cacheName = `roku-pack-${hash.digest('hex').slice(0, 12)}`;
const urls = [`${base}/`, ...files.map((f) => `${base}/${f}`)]; // includes index.html

const serviceWorker = `const CACHE = ${JSON.stringify(cacheName)};
const URLS = ${JSON.stringify(urls)};
const INDEX = ${JSON.stringify(`${base}/index.html`)};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Cache Storage is shared by every site on <user>.github.io; touch only Roku Pack caches.
      // Keep the previous build's cache too: a page still open from before the update may
      // request its old chunks, and deleting them strands it on a white screen.
      .then((keys) => {
        const ours = keys.filter((key) => key.startsWith('roku-pack-') && key !== CACHE);
        return Promise.all(ours.slice(0, Math.max(0, ours.length - 1)).map((key) => caches.delete(key)));
      })
      .then(() => self.clients.claim()),
  );
});

// Navigations go to the network first so a new deploy is picked up at once, falling back
// to the cached app with no signal. App files come from any Roku Pack cache (current or
// previous build) so the app opens offline. Google calls are not touched.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(INDEX).then((response) => response || caches.match('${base}/'))));
    return;
  }
  event.respondWith(caches.match(request).then((response) => response || fetch(request)));
});
`;
await writeFile(path.join(DIST, 'sw.js'), serviceWorker);

// GitHub Pages serves 404.html for unknown paths, so a reload on /roku-pack/log still opens the app.
await copyFile(indexPath, path.join(DIST, '404.html'));

console.log(`Added service worker (${urls.length} files, cache ${cacheName}).`);
