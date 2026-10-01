'use client';

import React, { useState, useMemo } from 'react';
import { motion, TargetAndTransition, Transition } from 'motion/react';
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

// Distinct Per-Tab Motion Archetypes tailored to each section's semantic function
const TAB_SPECIFIC_ANIMATIONS: Record<
  string,
  {
    initial: Record<string, any>;
    animate: Record<string, any>;
    transition: Transition;
  }
> = {
  home: {
    initial: { opacity: 0, y: -12, scale: 0.985 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 380, damping: 28, mass: 0.5 },
  },
  library: {
    initial: { opacity: 0, y: 16, scale: 0.995 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 440, damping: 30, mass: 0.45 },
  },
  artists: {
    initial: { opacity: 0, scale: 0.96, rotate: 0.5, y: 8 },
    animate: { opacity: 1, scale: 1, rotate: 0, y: 0 },
    transition: { type: 'spring', stiffness: 370, damping: 27, mass: 0.5 },
  },
  playlists: {
    initial: { opacity: 0, x: -14, rotate: -0.8, scale: 0.98 },
    animate: { opacity: 1, x: 0, rotate: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 360, damping: 26, mass: 0.5 },
  },
  ai_magic: {
    initial: { opacity: 0, scale: 0.97, filter: 'blur(8px)' },
    animate: { opacity: 1, scale: 1, filter: 'blur(0px)' },
    transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] },
  },
  tagging: {
    initial: { opacity: 0, x: 20, scale: 0.99 },
    animate: { opacity: 1, x: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 410, damping: 28, mass: 0.48 },
  },
  drives: {
    initial: { opacity: 0, y: -18, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 390, damping: 27, mass: 0.5 },
  },
  equalizer: {
    initial: { opacity: 0, scale: 0.97, y: 10 },
    animate: { opacity: 1, scale: 1, y: 0 },
    transition: { type: 'spring', stiffness: 370, damping: 27, mass: 0.5 },
  },
  offline: {
    initial: { opacity: 0, scale: 1.02, y: 8 },
    animate: { opacity: 1, scale: 1, y: 0 },
    transition: { type: 'spring', stiffness: 340, damping: 32, mass: 0.8 },
  },
  settings: {
    initial: { opacity: 0, y: 14, scale: 0.99 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 400, damping: 29, mass: 0.5 },
  },
  keys: {
    initial: { opacity: 0, y: 14, scale: 0.99 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 400, damping: 29, mass: 0.5 },
  },
  customizer: {
    initial: { opacity: 0, y: 14, scale: 0.99 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { type: 'spring', stiffness: 400, damping: 29, mass: 0.5 },
  },
};

/**
 * WorkspaceViewTransition provides smooth physics-based transitions
 * when navigating between workspace views, with distinct motion personalities per tab.
 */
export function WorkspaceViewTransition({ viewKey, children }: WorkspaceViewTransitionProps) {
  const [customization] = usePlayerStore((s) => s.customization);
  const physics = useMotionPhysics();
  const transformOrigin = TAB_VERTICAL_ORIGIN_MAP[viewKey] || '0% 40%';

  const [prevViewKey, setPrevViewKey] = useState(viewKey);
  const [isAnimating, setIsAnimating] = useState(true);

  if (viewKey !== prevViewKey) {
    setPrevViewKey(viewKey);
    setIsAnimating(true);
  }

  // Pure CSS/Opacity Crossfade Alternative for Low-Spec / Battery-Saver Modes
  const isBatterySaver = Boolean(customization?.batterySaverPreset || customization?.powerSaverMode);

  if (isBatterySaver || customization?.reduceMotion) {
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

  // Distinct Per-Tab Motion Archetype with fallback to global physics preset
  const tabAnim = TAB_SPECIFIC_ANIMATIONS[viewKey] || {
    initial: physics.pageTransitionVariants.initial,
    animate: physics.pageTransitionVariants.animate,
    transition: physics.pageTransitionVariants.transition,
  };

  return (
    <motion.div
      key={viewKey}
      id={`workspace-view-${viewKey}`}
      initial={tabAnim.initial}
      animate={tabAnim.animate}
      transition={tabAnim.transition}
      onAnimationComplete={() => {
        setIsAnimating(false);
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
  );
}

