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
// to the cached app with no signal. App files come from the current build's cache first,
// then the previous Roku Pack build, so the app opens offline. Google calls are not touched.
// Current build first, then older Roku Pack caches only (Cache Storage is shared
// across <user>.github.io, so never search other sites' caches), then network.
async function matchOurs(request) {
  const current = await caches.open(CACHE);
  const hit = await current.match(request);
  if (hit) return hit;
  const keys = await caches.keys();
  for (const key of keys) {
    if (!key.startsWith('roku-pack-') || key === CACHE) continue;
    const older = await caches.open(key);
    const response = await older.match(request);
    if (response) return response;
  }
  return undefined;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const current = await caches.open(CACHE);
        return (await current.match(INDEX)) || (await current.match('${base}/'));
      }),
    );
    return;
  }
  event.respondWith(matchOurs(request).then((response) => response || fetch(request)));
});

self.addEventListener('push', (event) => {
  let payload = { title: 'Roku Pack', body: '', url: '${base}/' };
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: typeof parsed.title === 'string' && parsed.title ? parsed.title : 'Roku Pack',
        body: typeof parsed.body === 'string' ? parsed.body : '',
        url: typeof parsed.url === 'string' && parsed.url ? parsed.url : '${base}/',
      };
    } catch {
      payload.body = event.data.text();
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      data: { url: payload.url },
    }),
  );
});

// Push payloads carry app-relative paths ('/activity', '/log'); prefix the
// GitHub Pages base so clicks stay inside the app instead of the domain root.
const notificationTarget = (raw) => {
  const url = typeof raw === 'string' && raw ? raw : '${base}/';
  if (url === '/') return '${base}/';
  if (url.startsWith('/') && url !== '${base}' && !url.startsWith('${base}/')) return '${base}' + url;
  return url;
};

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = notificationTarget(event.notification.data && event.notification.data.url);
  const absoluteTarget = new URL(targetUrl, self.location.origin).href;
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === absoluteTarget && 'focus' in client) {
          return client.focus();
        }
      }
      for (const client of windowClients) {
        if (new URL(client.url).pathname.startsWith('${base}/') && 'navigate' in client) {
          return client.navigate(absoluteTarget).then((navigated) => navigated && navigated.focus());
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(absoluteTarget);
      }
      return undefined;
    }),
  );
});
`;
await writeFile(path.join(DIST, 'sw.js'), serviceWorker);

// GitHub Pages serves 404.html for unknown paths, so a reload on /roku-pack/log still opens the app.
await copyFile(indexPath, path.join(DIST, '404.html'));

console.log(`Added service worker (${urls.length} files, cache ${cacheName}).`);
