const CACHE_PREFIX = 'unified7-pwa-';
const CACHE_NAME = `${CACHE_PREFIX}v2`;
const APP_SHELL = '/index.html';

function getSameOriginPath(value) {
  try {
    const target = new URL(typeof value === 'string' ? value : '/', self.location.origin);
    if (target.origin === self.location.origin) {
      return `${target.pathname}${target.search}${target.hash}`;
    }
  } catch (error) {
    console.warn('[PWA] Ignoring invalid notification URL.');
  }
  return '/';
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([
        '/',
        APP_SHELL,
        '/manifest.json',
        '/icon.svg',
        '/icon-192.png',
        '/icon-512.png'
      ]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((cacheNames) => Promise.all(
        cacheNames
          .filter((cacheName) => (
            (cacheName.startsWith(CACHE_PREFIX) || cacheName === 'sovereign-hub-cache-v1')
            && cacheName !== CACHE_NAME
          ))
          .map((cacheName) => caches.delete(cacheName))
      ))
    ])
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  if (
    requestUrl.origin !== self.location.origin
    || requestUrl.pathname === '/api'
    || requestUrl.pathname.startsWith('/api/')
  ) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async (error) => {
        const appShell = await caches.match(new URL(APP_SHELL, self.location.origin));
        if (appShell) return appShell;
        throw error;
      })
    );
    return;
  }

  const isAppAsset = requestUrl.pathname.startsWith('/assets/')
    || ['/icon.svg', '/icon-192.png', '/icon-512.png'].includes(requestUrl.pathname);
  if (!isAppAsset || !['script', 'style', 'image', 'font', 'worker'].includes(request.destination)) return;

  event.respondWith(
    (async () => {
      const cachedResponse = await caches.match(request);
      if (cachedResponse) return cachedResponse;

      const response = await fetch(request);
      const cacheControl = response.headers.get('cache-control') || '';
      if (
        response.ok
        && response.type === 'basic'
        && !/\b(?:private|no-store)\b/i.test(cacheControl)
      ) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    })()
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    const payload = event.data ? event.data.json() : {};
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      data = payload;
    }
  } catch (error) {
    console.warn('[PWA] Ignoring malformed push payload.', error);
  }

  const title = typeof data.title === 'string' ? data.title : 'UNIFIED7 notification';
  const body = typeof data.body === 'string' ? data.body : 'Open UNIFIED7 to review this notification.';

  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: getSameOriginPath(data.url)
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notificationUrl = new URL(getSameOriginPath(event.notification.data), self.location.origin);
  event.waitUntil(self.clients.openWindow(notificationUrl.href));
});
