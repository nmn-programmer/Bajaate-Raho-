'use client';

import { useEffect } from 'react';

/**
 * Service Worker Listener Component
 * Handles PWA service worker registration, update checks,
 * skipWaiting triggers, and auto-reload on controllerchange.
 */
export function ServiceWorkerListener() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let refreshing = false;

    // Detect controller change: when a new SW takes control, reload the page
    const handleControllerChange = () => {
      if (!refreshing) {
        refreshing = true;
        console.log('[SW Listener] New Service Worker activated. Reloading page...');
        window.location.reload();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

    // Register service worker with updateViaCache: 'none' to bypass HTTP cache for sw.js
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        console.log('[SW Listener] Registered successfully with scope:', registration.scope);

        // Check for updates on page load / registration
        registration.update().catch((err) => {
          console.warn('[SW Listener] Update check failed:', err);
        });

        // If a waiting service worker exists, prompt it to skip waiting immediately
        if (registration.waiting) {
          console.log('[SW Listener] Waiting service worker found, sending SKIP_WAITING');
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        }

        // Listen for new service worker being installed
        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (!installingWorker) return;

          installingWorker.addEventListener('statechange', () => {
            if (
              installingWorker.state === 'installed' &&
              navigator.serviceWorker.controller
            ) {
              console.log('[SW Listener] New Service Worker installed, requesting skip waiting');
              installingWorker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch((error) => {
        console.warn('[SW Listener] Registration error:', error);
      });

    // Check for service worker updates when window regains focus
    const handleFocus = () => {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg) {
          reg.update().catch((err) => {
            console.warn('[SW Listener] Focus update check failed:', err);
          });
        }
      });
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  return null;
}
