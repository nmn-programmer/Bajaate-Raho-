'use client';

/*
 * Render the Kinetic Refresh Trigger interface in the transitions area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/hooks/useMotionPhysics.ts`, `lib/store/playerStore.ts`.
 */

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { usePlayerStore } from '@/lib/store/playerStore';
import { triggerHaptic } from '@/lib/store/core';
import { RotateCw, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';

export function KineticRefreshTrigger() {
  const physics = useMotionPhysics();
  const [, actions] = usePlayerStore((s) => s.activeTab);
  const [hasMounted, setHasMounted] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [justRefreshed, setJustRefreshed] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  if (!hasMounted || !physics.enablePullToRefresh || physics.isReducedMotion) {
    return null;
  }

  const handleTriggerRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setJustRefreshed(false);
    triggerHaptic(30);

    try {
      // Re-sync local storage and audio library state
      await actions.initFromStorage();
      triggerHaptic(20);
      setJustRefreshed(true);
      toast.success('Workspace Synced & Refreshed', {
        description: 'Audio library, playlists, and settings re-calibrated successfully.',
      });
    } catch {
      toast.error('Sync Refresh Failed');
    } finally {
      setTimeout(() => {
        setIsRefreshing(false);
        setTimeout(() => setJustRefreshed(false), 1500);
      }, 700 / physics.speed);
    }
  };

  return (
    <div className="flex items-center justify-end px-1 pb-2">
      <motion.button
        type="button"
        {...physics.buttonSpring}
        onClick={handleTriggerRefresh}
        disabled={isRefreshing}
        className="group relative flex items-center gap-1.5 rounded-full border border-slate-800/80 bg-slate-900/60 px-3 py-1 text-[11px] font-medium text-slate-400 hover:text-orange-400 hover:border-orange-500/40 transition-colors shadow-sm cursor-pointer disabled:opacity-60"
        title="Trigger Kinetic Refresh & Storage Sync"
      >
        <motion.div
          initial={{ rotate: 0 }}
          animate={
            isRefreshing
              ? { rotate: 360 }
              : { rotate: 0 }
          }
          transition={
            isRefreshing
              ? { repeat: Infinity, duration: 0.7 / physics.speed, ease: 'linear' }
              : physics.snappySpring
          }
        >
          {justRefreshed ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <RotateCw className="h-3.5 w-3.5 group-hover:text-orange-400 transition-colors" />
          )}
        </motion.div>
        <span>{isRefreshing ? 'Refreshing...' : justRefreshed ? 'Synced' : 'Sync & Refresh'}</span>

        {/* Pulse Ripple on Refresh */}
        <AnimatePresence>
          {isRefreshing && (
            <motion.span
              initial={{ scale: 0.8, opacity: 0.8 }}
              animate={{ scale: 1.6, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ repeat: Infinity, duration: 0.9 / physics.speed, ease: 'easeOut' }}
              className="pointer-events-none absolute inset-0 rounded-full border border-orange-500/50"
            />
          )}
        </AnimatePresence>
      </motion.button>
    </div>
  );
}
