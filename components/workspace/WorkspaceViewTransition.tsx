'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { usePlayerStore } from '@/lib/store/playerStore';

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
  equalizer: '0px 330px',
  keys: '0px 375px',
  offline: '0px 420px',
  settings: '0px 465px',
  customizer: '0px 465px',
};

/**
 * WorkspaceViewTransition provides smooth physics-based transitions
 * when navigating between workspace views.
 * Uses mode="wait" so outgoing views gracefully exit before the incoming
 * view enters, eliminating layout conflicts, scroll jumps, and double-render flashes.
 */
export function WorkspaceViewTransition({ viewKey, children }: WorkspaceViewTransitionProps) {
  const [customization] = usePlayerStore((s) => s.customization);
  const physics = useMotionPhysics();
  const variants = physics.pageTransitionVariants;
  const transformOrigin = TAB_VERTICAL_ORIGIN_MAP[viewKey] || '0% 40%';

  const [prevViewKey, setPrevViewKey] = useState(viewKey);
  const [isAnimating, setIsAnimating] = useState(true);

  if (viewKey !== prevViewKey) {
    setPrevViewKey(viewKey);
    setIsAnimating(true);
  }

  // Pure CSS/Opacity Crossfade Alternative for Low-Spec / Battery-Saver Modes:
  // When batterySaverPreset is enabled, bypass Framer Motion spring calculations entirely.
  const isBatterySaver = Boolean(customization?.batterySaverPreset || customization?.powerSaverMode);

  if (isBatterySaver) {
    return (
      <div
        key={viewKey}
        id={`workspace-view-${viewKey}`}
        className="w-full transition-opacity duration-150 ease-out animate-in fade-in"
      >
        {children}
      </div>
    );
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={viewKey}
        id={`workspace-view-${viewKey}`}
        initial={variants.initial}
        animate={variants.animate}
        exit={{
          ...variants.exit,
          transition: { duration: 0.16, ease: [0.32, 0, 0.67, 0] },
        }}
        transition={variants.transition}
        onAnimationComplete={(definition) => {
          setIsAnimating(false);
          // Once the entrance animation completes or on mount, ensure the scroll container is clean
          if (definition === variants.animate || (typeof definition === 'object' && 'opacity' in definition)) {
            const scrollEl = document.getElementById('center-workspace-scroll');
            if (scrollEl && scrollEl.scrollTop !== 0) {
              // Clean scroll state
            }
          }
        }}
        className="w-full transform-gpu"
        style={{
          transform: 'translate3d(0, 0, 0)',
          transformOrigin,
          willChange: isAnimating ? 'transform, opacity' : 'auto',
          backfaceVisibility: 'hidden',
        }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

