'use client';

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';

interface WorkspaceViewTransitionProps {
  viewKey: string;
  children: React.ReactNode;
}

// Vertical pixel anchor corresponding to the active tab icon on the left sidebar
const TAB_VERTICAL_ORIGIN_MAP: Record<string, string> = {
  home: '0px 60px',
  library: '0px 105px',
  playlists: '0px 150px',
  ai_magic: '0px 195px',
  tagging: '0px 240px',
  drives: '0px 285px',
  offline: '0px 330px',
  settings: '0px 375px',
  customizer: '0px 420px',
};

/**
 * WorkspaceViewTransition provides high-octane physics transitions
 * when navigating between workspace views (Home, Playlists, Settings, Equalizer, etc.).
 * Uses popLayout concurrent transition architecture so incoming tabs mount simultaneously
 * on the exact frame the outgoing tab begins exiting, eliminating blank screen intervals.
 */
export function WorkspaceViewTransition({ viewKey, children }: WorkspaceViewTransitionProps) {
  const physics = useMotionPhysics();
  const variants = physics.pageTransitionVariants;
  const transformOrigin = TAB_VERTICAL_ORIGIN_MAP[viewKey] || '0% 40%';

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={viewKey}
        id={`workspace-view-${viewKey}`}
        initial={variants.initial}
        animate={variants.animate}
        exit={variants.exit}
        transition={variants.transition}
        className="w-full transform-gpu"
        style={{
          transform: 'translate3d(0, 0, 0)',
          transformOrigin,
          willChange: 'transform, opacity',
          backfaceVisibility: 'hidden',
        }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

