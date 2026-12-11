'use client';

/*
 * Provide a fallback global error boundary wrapping the root HTML document.
 * Recovers cleanly if an error escapes `app/layout.tsx` itself.
 */

import React, { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[GlobalErrorBoundary]', error);
  }, [error]);

  return (
    <html lang="en" className="dark">
      <body className="bg-slate-950 text-slate-100 antialiased">
        <div className="flex min-h-screen w-full items-center justify-center p-6">
          <div className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-slate-900 p-6 text-center shadow-2xl space-y-4">
            <h2 className="text-lg font-extrabold text-white">Bajaate Raho! hit a startup error</h2>
            <p className="text-xs text-slate-400 break-words">
              {error?.message || 'Unexpected application error.'}
            </p>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => reset()}
                className="rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-400 cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Reload
              </button>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
