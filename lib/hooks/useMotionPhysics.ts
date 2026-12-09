'use client';

/*
 * Provide use motion physics logic for hooks.
 * Keep this hooks behavior reusable across the app.
 * Uses `lib/store/playerStore.ts`, `lib/hooks/useReducedMotion.ts`.
 */

import { useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useReducedMotion } from './useReducedMotion';
import { MotionPhysicsPreset, ArtworkMotionMode, PageTransitionArchetype, BootAnimationArchetype } from '@/types/audio';
import { Transition } from 'motion/react';

export interface PhysicsPresetConfig {
  id: MotionPhysicsPreset;
  name: string;
  tag: string;
  description: string;
  mass: number;
  stiffness: number;
  damping: number;
  badgeColor: string;
}

export interface PageTransitionArchetypeConfig {
  id: PageTransitionArchetype;
  name: string;
  tag: string;
  description: string;
  badgeColor: string;
}

export interface BootAnimationArchetypeConfig {
  id: BootAnimationArchetype;
  name: string;
  tag: string;
  description: string;
  badgeColor: string;
}

export interface PageTransitionVariantConfig {
  initial: Record<string, any>;
  animate: Record<string, any>;
  exit: Record<string, any>;
  transition: Transition;
}

export const PAGE_TRANSITION_ARCHETYPES: Record<PageTransitionArchetype, PageTransitionArchetypeConfig> = {
  signature: {
    id: 'signature',
    name: 'Signature Per-Tab',
    tag: 'Adaptive Choreography',
    description: 'Unique custom entrance designed specifically for each media view (vinyl drop, artist aura, wave drift).',
    badgeColor: 'from-orange-500 to-amber-500',
  },
  spatial_dock: {
    id: 'spatial_dock',
    name: 'Spatial Dock',
    tag: 'macOS Stage Manager',
    description: '3D depth perspective with lateral parallax drift, dimensional scaling, and fluid spatial deceleration.',
    badgeColor: 'from-blue-500 to-indigo-500',
  },
  hyprland_slide: {
    id: 'hyprland_slide',
    name: 'Hyprland Kinetic',
    tag: 'Linux Tiling WM',
    description: 'Ultra-snappy horizontal momentum with elastic rubber-band overshoot and responsive window recoil.',
    badgeColor: 'from-teal-400 to-emerald-500',
  },
  gravity_drop: {
    id: 'gravity_drop',
    name: 'Gravity Drop',
    tag: 'Physics Simulation',
    description: 'Weighty physical drop from above with gravitational acceleration and bouncy harmonic settle.',
    badgeColor: 'from-amber-500 to-rose-500',
  },
  origami_unfold: {
    id: 'origami_unfold',
    name: 'Origami Unfold',
    tag: '3D Spatial Geometry',
    description: 'Rotational 3D card unfold with perspective distortion, inertia angle swing, and tactile surface finish.',
    badgeColor: 'from-purple-500 to-pink-500',
  },
  portal_zoom: {
    id: 'portal_zoom',
    name: 'Portal Zoom',
    tag: 'Hyper-Dimensional',
    description: 'Expansive radial zoom from the audio epicenter, bringing the new canvas into instant focal clarity.',
    badgeColor: 'from-orange-500 to-amber-400',
  },
  fade_subtle: {
    id: 'fade_subtle',
    name: 'Subtle Minimal',
    tag: 'Clean Precision',
    description: 'Crisp, feather-light opacity crossfade for zero distraction and instantaneous workspace reading.',
    badgeColor: 'from-slate-500 to-slate-400',
  },
};

export const BOOT_ANIMATION_ARCHETYPES: Record<BootAnimationArchetype, BootAnimationArchetypeConfig> = {
  vinyl_needle_drop: {
    id: 'vinyl_needle_drop',
    name: 'Vinyl Needle Drop',
    tag: 'Official Audiophile Standard',
    description: 'A vinyl disc drops onto the platter with gravitational rebound; the tonearm swings in and settles with resonant acoustic ripples.',
    badgeColor: 'from-orange-500 to-rose-500',
  },
};

export const PHYSICS_PRESETS: Record<MotionPhysicsPreset, PhysicsPresetConfig> = {
  macos_fluid: {
    id: 'macos_fluid',
    name: 'macOS Fluid',
    tag: 'Global Physics Engine',
    description: 'Silky organic momentum, natural deceleration, and balanced damping matching Apple macOS & iOS spring physics (mass: 1.0, stiffness: 260, damping: 20).',
    mass: 1.0,
    stiffness: 260,
    damping: 20,
    badgeColor: 'from-blue-500 to-indigo-500',
  },
};

export function useMotionPhysics() {
  const [customization] = usePlayerStore((s) => s.customization);
  const isReducedMotion = useReducedMotion();

  const presetId: MotionPhysicsPreset = 'macos_fluid';
  const speed = Math.max(0.25, Math.min(3.0, customization?.animationSpeed ?? 1.0));
  const enableSpringPhysics = customization?.enableSpringPhysics !== false;
  const enableKineticLists = customization?.enableKineticLists !== false;
  const enableTabSlidingIndicator = customization?.enableTabSlidingIndicator !== false;
  const artworkMotionMode: ArtworkMotionMode = customization?.artworkMotionMode || 'vinyl_spin';
  const enableVinylInertia = customization?.enableVinylInertia !== false;

  // Lock Global Physics Standard: Windows 11 Fluent Motion & macOS Fluid Curves
  // FastOutSlowIn cubic-bezier(0.1, 0.9, 0.2, 1) ensures instant initial velocity + smooth deceleration
  const baseConfig = PHYSICS_PRESETS.macos_fluid;
  const mass = 0.8;
  const rawStiffness = 380;
  const rawDamping = 30;

  // Modulate with animation speed multiplier
  const effectiveStiffness = Math.round(rawStiffness * Math.pow(speed, 1.25));
  const effectiveDamping = Math.round(rawDamping * Math.sqrt(speed));
  const effectiveMass = mass;

  // Windows 11 Fluent Entrance Deceleration Transition (Pure GPU Compositor)
  const fluentTransition: Transition = useMemo(() => {
    if (isReducedMotion) {
      return { duration: 0.05, ease: 'linear' };
    }
    return {
      duration: 0.22 / speed,
      ease: [0.1, 0.9, 0.2, 1], // Windows 11 Fluent Decelerate Curve
    };
  }, [isReducedMotion, speed]);

  const spring: Transition = useMemo(() => {
    if (isReducedMotion || !enableSpringPhysics) {
      return fluentTransition;
    }
    return {
      type: 'spring',
      stiffness: effectiveStiffness,
      damping: effectiveDamping,
      mass: effectiveMass,
    };
  }, [isReducedMotion, enableSpringPhysics, fluentTransition, effectiveStiffness, effectiveDamping, effectiveMass]);

  const snappySpring: Transition = useMemo(() => {
    if (isReducedMotion || !enableSpringPhysics) {
      return { duration: 0.12 / speed, ease: [0.2, 0, 0, 1] };
    }
    return {
      type: 'spring',
      stiffness: Math.round(effectiveStiffness * 1.4),
      damping: Math.round(effectiveDamping * 1.15),
      mass: 0.5,
    };
  }, [isReducedMotion, enableSpringPhysics, speed, effectiveStiffness, effectiveDamping]);

  const tabIndicatorTransition: Transition = useMemo(() => {
    if (isReducedMotion || !enableTabSlidingIndicator) {
      return { duration: 0.05, ease: 'linear' };
    }
    return {
      type: 'spring',
      stiffness: 450 * speed,
      damping: 35,
      mass: 0.6,
    };
  }, [isReducedMotion, enableTabSlidingIndicator, speed]);

  // Tactile button interactions with snappy Windows 11 feedback
  const buttonSpring = useMemo(() => ({
    whileHover: isReducedMotion ? {} : { scale: 1.025, y: -0.5 },
    whileTap: isReducedMotion ? {} : { scale: 0.96 },
    transition: snappySpring,
  }), [isReducedMotion, snappySpring]);

  const iconButtonSpring = useMemo(() => ({
    whileHover: isReducedMotion ? {} : { scale: 1.08, y: -0.5 },
    whileTap: isReducedMotion ? {} : { scale: 0.90 },
    transition: snappySpring,
  }), [isReducedMotion, snappySpring]);

  const playButtonSpring = useMemo(() => ({
    whileHover: isReducedMotion ? {} : { scale: 1.06, y: -0.5 },
    whileTap: isReducedMotion ? {} : { scale: 0.93 },
    transition: snappySpring,
  }), [isReducedMotion, snappySpring]);

  const cardSpring = useMemo(() => ({
    whileHover: isReducedMotion ? {} : { y: -2, scale: 1.01 },
    whileTap: isReducedMotion ? {} : { scale: 0.985 },
    transition: fluentTransition,
  }), [isReducedMotion, fluentTransition]);

  // Modal / Sheet entrance physics - Pure GPU Transform & Opacity (No expensive filter: blur)
  const modalPhysics = useMemo(() => ({
    initial: isReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: isReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: 6 },
    transition: fluentTransition,
  }), [isReducedMotion, fluentTransition]);

  // Kinetic Staggered Lists
  const staggerContainer = useMemo(() => ({
    initial: 'hidden',
    animate: 'visible',
    variants: {
      hidden: { opacity: 0 },
      visible: {
        opacity: 1,
        transition: {
          staggerChildren: isReducedMotion || !enableKineticLists ? 0 : 0.02 / speed,
          delayChildren: 0.01,
        },
      },
    },
  }), [isReducedMotion, enableKineticLists, speed]);

  const staggerItem = useMemo(() => ({
    variants: {
      hidden: isReducedMotion || !enableKineticLists ? { opacity: 0 } : { opacity: 0, y: 6 },
      visible: {
        opacity: 1,
        y: 0,
        transition: fluentTransition,
      },
    },
  }), [isReducedMotion, enableKineticLists, fluentTransition]);

  // Page Transition Physics
  const pageTransitionArchetype: PageTransitionArchetype = customization?.pageTransitionArchetype || 'signature';
  const pageTransitionDirection = customization?.pageTransitionDirection || 'horizontal';
  const pageTransitionOvershoot = customization?.pageTransitionOvershoot ?? 1.0;
  const enableBootAnimation = customization?.enableBootAnimation !== false;
  const bootAnimationArchetype: BootAnimationArchetype = customization?.bootAnimationArchetype || 'vinyl_needle_drop';
  const enablePullToRefresh = customization?.enablePullToRefresh !== false;

  const pageSpring: Transition = useMemo(() => {
    if (isReducedMotion || !enableSpringPhysics) {
      return fluentTransition;
    }
    return {
      duration: 0.22 / speed,
      ease: [0.1, 0.9, 0.2, 1], // Windows 11 Fluent Curve for continuous, frame-gap free navigation
    };
  }, [isReducedMotion, enableSpringPhysics, fluentTransition, speed]);

  const pageTransitionVariants: PageTransitionVariantConfig = useMemo(() => {
    if (isReducedMotion || customization?.enableTransitionAnimations === false) {
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 0.05, ease: 'linear' as const },
      };
    }

    const isHoriz = pageTransitionDirection === 'horizontal';
    const isVert = pageTransitionDirection === 'vertical';

    // All variants use PURE GPU COMPOSITOR transforms (x, y, scale, opacity)
    // Completely omitting filter: blur(...) and rotateX/rotateY to guarantee 120Hz frame pacing
    switch (pageTransitionArchetype) {
      case 'spatial_dock':
        return {
          initial: {
            opacity: 0,
            scale: 0.97,
            x: isHoriz ? -16 : 0,
            y: isVert ? 12 : 0,
          },
          animate: {
            opacity: 1,
            scale: 1,
            x: 0,
            y: 0,
          },
          exit: {
            opacity: 0,
            scale: 0.98,
            x: isHoriz ? 12 : 0,
            y: isVert ? -8 : 0,
          },
          transition: pageSpring,
        };

      case 'hyprland_slide':
        return {
          initial: {
            opacity: 0,
            x: isHoriz ? 48 : 0,
            y: isVert ? 32 : 0,
          },
          animate: {
            opacity: 1,
            x: 0,
            y: 0,
          },
          exit: {
            opacity: 0,
            x: isHoriz ? -36 : 0,
            y: isVert ? -24 : 0,
          },
          transition: {
            duration: 0.20 / speed,
            ease: [0.15, 0.9, 0.2, 1],
          },
        };

      case 'gravity_drop':
        return {
          initial: {
            opacity: 0,
            y: -24,
            scale: 1.01,
          },
          animate: {
            opacity: 1,
            y: 0,
            scale: 1,
          },
          exit: {
            opacity: 0,
            y: 16,
            scale: 0.98,
          },
          transition: pageSpring,
        };

      case 'origami_unfold':
      case 'portal_zoom':
        return {
          initial: {
            opacity: 0,
            scale: 0.96,
            y: 8,
          },
          animate: {
            opacity: 1,
            scale: 1,
            y: 0,
          },
          exit: {
            opacity: 0,
            scale: 0.98,
            y: -4,
          },
          transition: pageSpring,
        };

      case 'fade_subtle':
      default:
        return {
          initial: { opacity: 0, y: 6 },
          animate: { opacity: 1, y: 0 },
          exit: { opacity: 0 },
          transition: { duration: 0.16 / speed, ease: [0.1, 0.9, 0.2, 1] },
        };
    }
  }, [
    isReducedMotion,
    customization?.enableTransitionAnimations,
    pageTransitionDirection,
    pageTransitionArchetype,
    pageSpring,
    speed,
  ]);

  return {
    isReducedMotion,
    presetId,
    presetConfig: baseConfig,
    speed,
    enableSpringPhysics,
    enableKineticLists,
    enableTabSlidingIndicator,
    artworkMotionMode,
    enableVinylInertia,
    pageTransitionArchetype,
    pageTransitionDirection,
    pageTransitionOvershoot,
    enableBootAnimation,
    bootAnimationArchetype,
    enablePullToRefresh,
    effectiveStiffness,
    effectiveDamping,
    effectiveMass,
    spring,
    snappySpring,
    pageSpring,
    tabIndicatorTransition,
    buttonSpring,
    iconButtonSpring,
    playButtonSpring,
    cardSpring,
    modalPhysics,
    staggerContainer,
    staggerItem,
    pageTransitionVariants,
  };
}
