'use client';

/*
 * Render the Service Worker Listener interface in the ServiceWorkerListener.tsx area.
 * Show this component’s content and handle its user actions.
 * Used by `app/layout.tsx`; imports shared local components.
 */

import { useEffect } from 'react';

/**
 * Service Worker Listener Component
 * Handles PWA service worker registration, update checks,
 * skipWaiting triggers, and auto-reload on controllerchange.
 */
export function ServiceWorkerListener() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isDesktopApp =
      Boolean((window as any).__TAURI_INTERNALS__) ||
      Boolean((window as any).__TAURI__) ||
      Boolean((window as any).__TAURI_METADATA__) ||
      window.location.protocol === 'tauri:' ||
      window.location.protocol === 'asset:' ||
      window.location.hostname === 'tauri.localhost';

    if (isDesktopApp) {
      // In Tauri desktop apps, strictly unregister all legacy service workers and clear cache storage
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistrations()
          .then((registrations) => {
            for (const reg of registrations) {
              reg.unregister().catch(() => {});
            }
          })
          .catch(() => {});
      }
      if ('caches' in window) {
        caches
          .keys()
          .then((keys) => {
            for (const key of keys) {
              caches.delete(key).catch(() => {});
            }
          })
          .catch(() => {});
      }
      return;
    }

    if (!('serviceWorker' in navigator)) return;

    // Never register a caching Service Worker in development mode; doing so
    // caches half-compiled Next.js dev chunks and causes SyntaxError / reload loops.
    if (process.env.NODE_ENV !== 'production') {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            reg.unregister().catch(() => {});
          }
        })
        .catch(() => {});
      return;
    }

    let refreshing = false;
    // Only reload when replacing an existing controller; initial first-visit claim
    // fires controllerchange too and must not reload the page mid-interaction.
    const hadControllerAtBoot = Boolean(navigator.serviceWorker.controller);

    // Detect controller change: when a new SW takes control over an older one, reload cleanly
    const handleControllerChange = () => {
      if (hadControllerAtBoot && !refreshing) {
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
