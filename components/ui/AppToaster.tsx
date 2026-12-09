'use client';

/*
 * Render the App Toaster interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `app/layout.tsx`; imports `lib/store/playerStore.ts`.
 */

import React, { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { usePlayerStore } from '@/lib/store/playerStore';

export function AppToaster() {
  const [isMobile, setIsMobile] = useState(false);
  const [currentTrack] = usePlayerStore((s) => s.currentTrack);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile, { passive: true });
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  return (
    <Toaster
      richColors
      position={isMobile ? 'top-center' : 'bottom-right'}
      theme="dark"
      closeButton
      style={{
        top: isMobile ? 'calc(4rem + env(safe-area-inset-top, 0px))' : undefined,
        bottom: !isMobile
          ? currentTrack
            ? 'calc(6.5rem + env(safe-area-inset-bottom, 0px))'
            : 'calc(1.5rem + env(safe-area-inset-bottom, 0px))'
          : undefined,
      }}
      toastOptions={{
        className: 'border border-slate-800 bg-slate-900/98 text-slate-100 shadow-2xl',
      }}
    />
  );
}
