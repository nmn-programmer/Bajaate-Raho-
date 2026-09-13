'use client';

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';

interface WorkspaceViewTransitionProps {
  viewKey: string;
  children: React.ReactNode;
}

/**
 * WorkspaceViewTransition provides high-octane physics transitions
 * when navigating between workspace views (Home, Playlists, Settings, Equalizer, etc.).
 * Fully customizable via Motion & Physics settings (Spatial Dock, Hyprland Kinetic,
 * Gravity Drop, Origami Unfold, Portal Zoom, or Subtle Minimal).
 */
export function WorkspaceViewTransition({ viewKey, children }: WorkspaceViewTransitionProps) {
  const physics = useMotionPhysics();
  const variants = physics.pageTransitionVariants;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={viewKey}
        id={`workspace-view-${viewKey}`}
        initial={variants.initial}
        animate={variants.animate}
        exit={variants.exit}
        transition={variants.transition}
        className="w-full transform-gpu"
        style={{ willChange: 'transform, opacity' }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

