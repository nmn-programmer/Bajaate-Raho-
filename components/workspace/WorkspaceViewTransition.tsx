'use client';

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';

interface WorkspaceViewTransitionProps {
  viewKey: string;
  children: React.ReactNode;
}

/**
 * WorkspaceViewTransition provides a physics-driven fluid transition
 * when navigating between different workspace views (Home, Playlists, Settings, etc.).
 * Configured by user motion presets (macOS Fluid, Hyprland Kinetic, Cosmic, etc.).
 */
export function WorkspaceViewTransition({ viewKey, children }: WorkspaceViewTransitionProps) {
  const physics = useMotionPhysics();

  const transitionConfig = physics.isReducedMotion
    ? { duration: 0.05, ease: 'linear' as const }
    : physics.spring;

  const initialVariant = physics.isReducedMotion
    ? { opacity: 0 }
    : { opacity: 0, y: 8, scale: 0.99 };

  const animateVariant = { opacity: 1, y: 0, scale: 1 };

  const exitVariant = physics.isReducedMotion
    ? { opacity: 0 }
    : { opacity: 0, y: -8, scale: 0.995 };

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={viewKey}
        id={`workspace-view-${viewKey}`}
        initial={initialVariant}
        animate={animateVariant}
        exit={exitVariant}
        transition={transitionConfig}
        className="w-full"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

