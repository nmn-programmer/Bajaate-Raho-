/*
 * Provide the sw browser asset.
 * Support the app shell, background worker, or installable web experience.
 * Loaded by browser code or referenced from the root layout and web manifest.
 */

const CACHE_NAME = 'bajaate-raho-v1.18.0';
const STATIC_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
];

const AUDIO_EXTENSIONS = ['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.aac', '.webm'];

function isAudioRequest(request) {
  const url = request.url.toLowerCase();
  const isAudioExt = AUDIO_EXTENSIONS.some((ext) => url.includes(ext));
  const isAudioHeader = request.headers.get('accept')?.includes('audio');
  const isAudioDest = request.destination === 'audio';
  return isAudioExt || isAudioHeader || isAudioDest;
}

// Immediate activation on installation (skipWaiting: true)
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('SW pre-cache warning:', err);
      });
    })
  );
});

// Immediate control on activation (clientsClaim: true) & cleanup old caches (including old audio caches)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Skip non-GET requests and API calls
  if (request.method !== 'GET' || request.url.includes('/api/')) {
    return;
  }

  // Audio streams bypass SW cache (Offline Vault in IndexedDB is the dedicated offline audio storage)
  if (isAudioRequest(request)) {
    return;
  }

  // Navigation routes: NetworkFirst strategy
  const isNavigationRequest =
    request.mode === 'navigate' ||
    (request.headers.get('accept') && request.headers.get('accept').includes('text/html'));

  if (isNavigationRequest) {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, responseClone);
          }
          return networkResponse;
        } catch (networkError) {
          const cachedResponse = await caches.match(request);
          if (cachedResponse) {
            return cachedResponse;
          }
          const appShell = await caches.match('/');
          if (appShell) {
            return appShell;
          }
          throw networkError;
        }
      })()
    );
    return;
  }

  // NetworkFirst / Stale-While-Revalidate Strategy for static JS/CSS/asset files
  event.respondWith(
    (async () => {
      try {
        const networkResponse = await fetch(request);
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          (request.url.endsWith('.js') ||
            request.url.endsWith('.css') ||
            request.url.endsWith('.svg') ||
            request.url.endsWith('.png') ||
            request.url.endsWith('.woff2') ||
            request.url.includes('/_next/'))
        ) {
          const responseClone = networkResponse.clone();
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, responseClone);
        }
        return networkResponse;
      } catch (error) {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) {
          return cachedResponse;
        }
        throw error;
      }
    })()
  );
});

// Listener for client messages (SKIP_WAITING)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
