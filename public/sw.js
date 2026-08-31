const CACHE_NAME = 'bajaate-raho-v2';
const AUDIO_CACHE_NAME = 'bajaate-raho-audio-v2';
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

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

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
    })
  );
  self.clients.claim();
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

  // Skip non-GET and AI API calls
  if (request.method !== 'GET' || request.url.includes('/api/ai/')) {
    return;
  }

  // Handle Audio Stream Requests
  if (isAudioRequest(request)) {
    event.respondWith(
      (async () => {
        const audioCache = await caches.open(AUDIO_CACHE_NAME);
        const rangeHeader = request.headers.get('range');

        // Check cache first for clean URL (strip range headers for match)
        const cleanUrl = request.url;
        const cachedResponse = await audioCache.match(cleanUrl);

        if (cachedResponse) {
          if (rangeHeader) {
            return createRangeResponse(cachedResponse.clone(), rangeHeader);
          }
          return cachedResponse;
        }

        try {
          // If not in cache, fetch from network
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.status === 200) {
            // Cache complete audio response for offline availability
            const clone = networkResponse.clone();
            audioCache.put(cleanUrl, clone);
          }
          return networkResponse;
        } catch (networkError) {
          // If offline and we had cached response, fallback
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

  // Static Assets / App Shell Cache
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(request)
        .then((networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            (request.url.endsWith('.js') ||
              request.url.endsWith('.css') ||
              request.url.endsWith('.svg') ||
              request.url.endsWith('.png') ||
              request.url.endsWith('.woff2'))
          ) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          // Offline fallback
          return caches.match('/');
        });
    })
  );
});

// Listener for client messages to pre-cache audio
self.addEventListener('message', (event) => {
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
