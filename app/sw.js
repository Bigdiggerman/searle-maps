/* Searle Maps service worker. Built by build_app.py (version 2c68ebd836).

   Two kinds of cache:
     shell-<ver>           the app's own few files, stored on install
     map-<slug>-<version>  one per downloaded map, filled by the home screen

   The home screen and catalogue are fetched fresh when there is coverage and
   fall back to the stored copy. Everything else is answered from storage
   first, so a downloaded map opens instantly and works with no signal. */
const SHELL = 'shell-2c68ebd836';
const SHELL_FILES = [
  '/app/', '/app/maps.json', '/app/manifest.webmanifest',
  '/app/icon-192.png', '/app/icon-512.png', '/app/apple-touch-icon.png',
  '/app/vendor/leaflet.min.js',
];
const FRESH_FIRST = new Set(['/app/', '/app/index.html', '/app/maps.json']);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL)
    .then(c => c.addAll(SHELL_FILES.map(u => new Request(u, {cache: 'reload'}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

async function freshFirst(req, path) {
  const key = path === '/app/index.html' ? '/app/' : path;
  try {
    const res = await Promise.race([fetch(path, {cache: 'no-store'}), timeout(4000)]);
    if (res.ok) {
      const c = await caches.open(SHELL);
      await c.put(key, res.clone());
    }
    return res;
  } catch (err) {
    const hit = await caches.match(key);
    if (hit) return hit;
    throw err;
  }
}

async function storedFirst(req) {
  const hit = await caches.match(req, {ignoreSearch: true});
  if (hit) return hit;
  try {
    return await fetch(req);
  } catch (err) {
    if (req.mode === 'navigate') {
      // A map that has not been downloaded, opened with no signal.
      return Response.redirect('/app/?offline=1', 302);
    }
    return new Response('', {status: 503, statusText: 'Offline'});
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // map tiles etc: straight to the network
  if (FRESH_FIRST.has(url.pathname)) e.respondWith(freshFirst(req, url.pathname));
  else e.respondWith(storedFirst(req));
});
