const CACHE_NAME = 'bajaate-raho-v5.0.0';
const AUDIO_CACHE_NAME = 'bajaate-raho-audio-v5';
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

// Immediate control on activation (clientsClaim: true)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== AUDIO_CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// Helper to handle Range requests from cached responses
async function createRangeResponse(response, rangeHeader) {
  const arrayBuffer = await response.arrayBuffer();
  const bytes = rangeHeader.replace(/bytes=/, '').split('-');
  const start = parseInt(bytes[0], 10);
  const end = bytes[1] ? parseInt(bytes[1], 10) : arrayBuffer.byteLength - 1;

  if (isNaN(start) || start >= arrayBuffer.byteLength) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${arrayBuffer.byteLength}` },
    });
  }

  const slicedBuffer = arrayBuffer.slice(start, end + 1);
  const headers = new Headers(response.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${arrayBuffer.byteLength}`);
  headers.set('Content-Length', slicedBuffer.byteLength.toString());
  headers.set('Accept-Ranges', 'bytes');

  return new Response(slicedBuffer, {
    status: 206,
    statusText: 'Partial Content',
    headers,
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Skip non-GET requests and API calls
  if (request.method !== 'GET' || request.url.includes('/api/')) {
    return;
  }

  // Handle Audio Stream Requests
  if (isAudioRequest(request)) {
    event.respondWith(
      (async () => {
        const audioCache = await caches.open(AUDIO_CACHE_NAME);
        const rangeHeader = request.headers.get('range');

        const cleanUrl = request.url;
        const cachedResponse = await audioCache.match(cleanUrl);

        if (cachedResponse) {
          if (rangeHeader) {
            return createRangeResponse(cachedResponse.clone(), rangeHeader);
          }
          return cachedResponse;
        }

        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            audioCache.put(cleanUrl, clone);
          }
          return networkResponse;
        } catch (networkError) {
          if (cachedResponse) {
            return rangeHeader
              ? createRangeResponse(cachedResponse.clone(), rangeHeader)
              : cachedResponse;
          }
          throw networkError;
        }
      })()
    );
    return;
  }

  // REQUIREMENT: Navigation routes MUST use NetworkFirst strategy
  const isNavigationRequest =
    request.mode === 'navigate' ||
    (request.headers.get('accept') && request.headers.get('accept').includes('text/html'));

  if (isNavigationRequest) {
    event.respondWith(
      (async () => {
        try {
          // Attempt network fetch first to get the latest deployment code
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, responseClone);
          }
          return networkResponse;
        } catch (networkError) {
          // Fallback to cache if network is unavailable (offline mode)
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

// Listener for client messages (SKIP_WAITING & pre-caching)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (event.data && event.data.type === 'CACHE_AUDIO_URL' && event.data.url) {
    caches.open(AUDIO_CACHE_NAME).then(async (cache) => {
      try {
        const res = await fetch(event.data.url);
        if (res.ok) {
          await cache.put(event.data.url, res);
        }
      } catch (e) {
        console.warn('SW failed to pre-cache audio URL:', e);
      }
    });
  }
});
