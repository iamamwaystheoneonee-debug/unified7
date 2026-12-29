import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const origin = 'https://unified7.test';
const cacheName = 'unified7-pwa-v2';
type ServiceWorkerEvent = {
  data?: { json: () => unknown };
  notification?: { data?: unknown; close: () => void };
  request?: { method: string; mode: string; destination: string; url: string };
  respondWith?: (response: Promise<unknown>) => void;
  waitUntil?: (task: Promise<unknown>) => void;
};
const listeners = new Map<string, (event: ServiceWorkerEvent) => void>();
const entries = new Map<string, unknown>();
const deletedCaches: string[] = [];
const cache = {
  addAll: async (urls: string[]) => {
    for (const url of urls) {
      entries.set(new URL(url, origin).href, { source: url });
    }
  },
  match: async (input: string | URL | { url: string }) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return entries.get(new URL(url, origin).href);
  },
  put: async (request: { url: string }, response: unknown) => {
    entries.set(new URL(request.url, origin).href, response);
  }
};

let fetchImplementation: (request: { url: string }) => Promise<unknown> = async () => {
  throw new Error('offline');
};
let claimCalled = false;
let interceptedApiRequest = false;
let interceptedDynamicImage = false;
let shownNotification: { title: string; options: { body: string; icon: string; badge: string; data: string } } | undefined;
let openedWindow: string | undefined;

const worker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
runInNewContext(worker, {
  URL,
  console,
  fetch: (request: { url: string }) => fetchImplementation(request),
  self: {
    addEventListener: (type: string, listener: (event: ServiceWorkerEvent) => void) => listeners.set(type, listener),
    clients: {
      claim: async () => { claimCalled = true; },
      openWindow: async (url: string) => { openedWindow = url; }
    },
    location: { origin },
    registration: {
      showNotification: async (title: string, options: { body: string; icon: string; badge: string; data: string }) => {
        shownNotification = { title, options };
      }
    },
    skipWaiting: async () => undefined
  },
  caches: {
    open: async () => cache,
    keys: async () => [cacheName, 'unified7-pwa-v1', 'sovereign-hub-cache-v1', 'unrelated-cache'],
    delete: async (name: string) => { deletedCaches.push(name); return true; },
    match: (input: string | { url: string }) => cache.match(input)
  }
});

let installTask!: Promise<unknown>;
listeners.get('install')?.({ waitUntil: (task: Promise<void>) => { installTask = task; } });
assert.ok(installTask, 'Service worker installation should schedule its precache work');
await installTask;
assert.ok(entries.has(`${origin}/index.html`), 'The app shell must be available offline');
assert.ok(entries.has(`${origin}/manifest.json`), 'The PWA manifest must be available offline');
assert.ok(entries.has(`${origin}/icon-192.png`), 'PWA notification icons must be available offline');

let activateTask!: Promise<unknown>;
listeners.get('activate')?.({ waitUntil: (task: Promise<void>) => { activateTask = task; } });
await activateTask;
assert.equal(claimCalled, true, 'The activated worker should control existing clients');
assert.deepEqual(
  deletedCaches,
  ['unified7-pwa-v1', 'sovereign-hub-cache-v1'],
  'Activation should remove stale app caches only'
);

let navigationResponse!: Promise<unknown>;
listeners.get('fetch')?.({
  request: { method: 'GET', mode: 'navigate', destination: '', url: `${origin}/account` },
  respondWith: (response: Promise<unknown>) => { navigationResponse = response; }
});
assert.equal(await navigationResponse, entries.get(`${origin}/index.html`), 'Offline navigation should return the app shell');

listeners.get('fetch')?.({
  request: { method: 'GET', mode: 'no-cors', destination: 'script', url: `${origin}/api/health` },
  respondWith: () => { interceptedApiRequest = true; }
});
assert.equal(interceptedApiRequest, false, 'API responses must not be handled or cached even as script requests');

listeners.get('fetch')?.({
  request: { method: 'GET', mode: 'no-cors', destination: 'image', url: `${origin}/profile/avatar.png` },
  respondWith: () => { interceptedDynamicImage = true; }
});
assert.equal(interceptedDynamicImage, false, 'Dynamic profile data must not be cached as a static image');

const assetResponse = {
  ok: true,
  type: 'basic',
  headers: { get: () => 'public, max-age=3600' },
  clone: () => assetResponse
};
fetchImplementation = async () => assetResponse;
let assetTask!: Promise<unknown>;
listeners.get('fetch')?.({
  request: { method: 'GET', mode: 'no-cors', destination: 'worker', url: `${origin}/assets/app.worker.js` },
  respondWith: (response: Promise<unknown>) => { assetTask = response; }
});
assert.equal(await assetTask, assetResponse);
assert.equal(entries.get(`${origin}/assets/app.worker.js`), assetResponse, 'Public worker assets may be cached for offline startup');

const privateAssetResponse = {
  ok: true,
  type: 'basic',
  headers: { get: () => 'private, no-store' },
  clone: () => privateAssetResponse
};
fetchImplementation = async () => privateAssetResponse;
let privateAssetTask!: Promise<unknown>;
listeners.get('fetch')?.({
  request: { method: 'GET', mode: 'no-cors', destination: 'script', url: `${origin}/assets/private.js` },
  respondWith: (response: Promise<unknown>) => { privateAssetTask = response; }
});
assert.equal(await privateAssetTask, privateAssetResponse);
assert.equal(entries.has(`${origin}/assets/private.js`), false, 'Private static responses must not be cached');

let pushTask!: Promise<unknown>;
listeners.get('push')?.({
  data: { json: () => null },
  waitUntil: (task: Promise<unknown>) => { pushTask = task; }
});
await pushTask;
assert.equal(shownNotification?.title, 'UNIFIED7 notification', 'Malformed push data must use a truthful generic title');
assert.equal(shownNotification?.options.data, '/', 'Push actions must stay on the app origin');
assert.equal(shownNotification?.options.icon, '/icon-192.png', 'Notifications must use an existing app icon');

let invalidPushTask!: Promise<unknown>;
listeners.get('push')?.({
  data: { json: () => ({ url: 'http://[' }) },
  waitUntil: (task: Promise<unknown>) => { invalidPushTask = task; }
});
await invalidPushTask;
assert.equal(shownNotification?.options.data, '/', 'Invalid notification URLs must fall back to the app root');

let clickTask!: Promise<unknown>;
let notificationClosed = false;
listeners.get('notificationclick')?.({
  notification: { data: 'https://outside.test/', close: () => { notificationClosed = true; } },
  waitUntil: (task: Promise<unknown>) => { clickTask = task; }
});
await clickTask;
assert.equal(notificationClosed, true);
assert.equal(openedWindow, `${origin}/`, 'Notification clicks must not open external URLs');

console.log('PWA offline shell, public caching, private/API isolation, and notification handling pass.');
