/*
 * Provide app fetch logic for net.
 * Keep this net behavior reusable across the app.
 * Uses `lib/native/desktopBridge.ts`.
 */

import { isTauri } from '@/lib/native/desktopBridge';

export interface AppFetchInit extends RequestInit {
  timeoutMs?: number;
}

/**
 * Universal fetch client that uses native Tauri HTTP plugin on desktop
 * (bypassing CORS completely in WebView) and standard fetch in browser runtimes.
 * Includes timeout and AbortSignal relay support.
 */
export async function appFetch(input: string, init: AppFetchInit = {}): Promise<Response> {
  const { timeoutMs = 30_000, signal, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException('Request timed out', 'TimeoutError')),
    timeoutMs
  );

  const relay = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', relay, { once: true });
    }
  }

  try {
    if (isTauri()) {
      const { fetch: nativeFetch } = await import('@tauri-apps/plugin-http');
      return (await nativeFetch(input, {
        ...rest,
        signal: controller.signal,
      })) as unknown as Response;
    }
    return await fetch(input, {
      ...rest,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', relay);
  }
}
