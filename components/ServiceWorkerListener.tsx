'use client';

import { useEffect } from 'react';

/**
 * Service Worker Listener Component
 * Handles PWA service worker registration, update checks,
 * skipWaiting triggers, and auto-reload on controllerchange.
 */
export function ServiceWorkerListener() {
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      (window as any).__TAURI_INTERNALS__ ||
      (window as any).__TAURI__
    ) {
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
        registration.update().catch(() => {
          // Silent fallback for offline / rate-limited SW checks
        });

        // If a waiting service worker exists, prompt it to skip waiting immediately
        if (registration.waiting) {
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
              installingWorker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch(() => {
        // Ignored in sandboxed iframes and unsupported browser contexts
      });

    // Check for service worker updates when window regains focus
    const handleFocus = () => {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg) {
          reg.update().catch(() => {});
        }
      }).catch(() => {});
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  return null;
}
