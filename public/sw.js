const CACHE_NAME = 'lolsim-offline-v2';
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

// The page and the hashed JS/CSS files it names must be cached together, or offline play breaks.
async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(APP_SHELL);
  const page = await cache.match('./index.html');
  const html = page ? await page.text() : '';
  const assets = [...html.matchAll(/(?:src|href)="([^"]*assets\/[^"]+)"/g)].map((m) => m[1]);
  await cache.addAll(assets);
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

async function fetchAndCache(request) {
  const response = await fetch(request);
  if (response && response.status === 200) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

// Newest version when online, cached copy when offline
async function networkFirst(request) {
  try {
    return await fetchAndCache(request);
  } catch (err) {
    const cached =
      (await caches.match(request)) ||
      (request.mode === 'navigate' ? await caches.match('./index.html') : undefined);
    if (cached) return cached;
    throw err;
  }
}

// Hashed file names never change content, so a cached copy is always right
async function cacheFirst(request) {
  return (await caches.match(request)) || fetchAndCache(request);
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    url.pathname.includes('/assets/') ? cacheFirst(event.request) : networkFirst(event.request)
  );
});
