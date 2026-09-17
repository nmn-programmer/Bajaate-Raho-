'use client';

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

  // Lock Global Physics Standard: macOS Fluid (mass: 1.0, stiffness: 260, damping: 20)
  const baseConfig = PHYSICS_PRESETS.macos_fluid;
  const mass = 1.0;
  const rawStiffness = 260;
  const rawDamping = 20;

  // Modulate with animation speed multiplier
  // Higher speed => higher stiffness and scaled damping for swift settlement
  const effectiveStiffness = Math.round(rawStiffness * Math.pow(speed, 1.25));
  const effectiveDamping = Math.round(rawDamping * Math.sqrt(speed));
  const effectiveMass = mass;

  const spring: Transition = useMemo(() => {
    if (isReducedMotion || !enableSpringPhysics) {
      return { duration: 0.05, ease: 'linear' };
    }
    return {
      type: 'spring',
      stiffness: effectiveStiffness,
      damping: effectiveDamping,
      mass: effectiveMass,
    };
  }, [isReducedMotion, enableSpringPhysics, effectiveStiffness, effectiveDamping, effectiveMass]);

  const snappySpring: Transition = useMemo(() => {
    if (isReducedMotion || !enableSpringPhysics) {
      return { duration: 0.05, ease: 'linear' };
    }
    return {
      type: 'spring',
      stiffness: Math.round(effectiveStiffness * 1.35),
      damping: Math.round(effectiveDamping * 1.1),
      mass: Math.max(0.4, effectiveMass * 0.75),
    };
  }, [isReducedMotion, enableSpringPhysics, effectiveStiffness, effectiveDamping, effectiveMass]);

  const tabIndicatorTransition: Transition = useMemo(() => {
    if (isReducedMotion || !enableTabSlidingIndicator) {
      return { duration: 0.05, ease: 'linear' };
    }
    return {
      type: 'spring',
      stiffness: Math.round(effectiveStiffness * 1.2),
      damping: Math.round(effectiveDamping * 1.15),
      mass: Math.max(0.5, effectiveMass * 0.8),
    };
  }, [isReducedMotion, enableTabSlidingIndicator, effectiveStiffness, effectiveDamping, effectiveMass]);

  // Tactile button interactions with spring physics
  const buttonSpring = useMemo(() => ({
    whileHover: isReducedMotion ? {} : { scale: 1.03, y: -1 },
    whileTap: isReducedMotion ? {} : { scale: 0.95 },
    transition: snappySpring,
  }), [isReducedMotion, snappySpring]);

  const iconButtonSpring = useMemo(() => ({
    whileHover: isReducedMotion ? {} : { scale: 1.1, y: -1 },
    whileTap: isReducedMotion ? {} : { scale: 0.88 },
    transition: snappySpring,
  }), [isReducedMotion, snappySpring]);

  const playButtonSpring = useMemo(() => ({
    whileHover: isReducedMotion ? {} : { scale: 1.08, y: -1 },
    whileTap: isReducedMotion ? {} : { scale: 0.91 },
    transition: spring,
  }), [isReducedMotion, spring]);

  const cardSpring = useMemo(() => ({
    whileHover: isReducedMotion ? {} : { y: -3, scale: 1.015 },
    whileTap: isReducedMotion ? {} : { scale: 0.985 },
    transition: spring,
  }), [isReducedMotion, spring]);

  // Modal / Sheet entrance physics
  const modalPhysics = useMemo(() => ({
    initial: isReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 16 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: isReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 10 },
    transition: spring,
  }), [isReducedMotion, spring]);

  // Kinetic Staggered Lists
  const staggerContainer = useMemo(() => ({
    initial: 'hidden',
    animate: 'visible',
    variants: {
      hidden: { opacity: 0 },
      visible: {
        opacity: 1,
        transition: {
          staggerChildren: isReducedMotion || !enableKineticLists ? 0 : 0.035 / speed,
          delayChildren: 0.02,
        },
      },
    },
  }), [isReducedMotion, enableKineticLists, speed]);

  const staggerItem = useMemo(() => ({
    variants: {
      hidden: isReducedMotion || !enableKineticLists ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.985 },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        transition: spring,
      },
    },
  }), [isReducedMotion, enableKineticLists, spring]);

  // Page Transition Physics
  const pageTransitionArchetype: PageTransitionArchetype = customization?.pageTransitionArchetype || 'spatial_dock';
  const pageTransitionDirection = customization?.pageTransitionDirection || 'horizontal';
  const pageTransitionOvershoot = customization?.pageTransitionOvershoot ?? 1.0;
  const enableBootAnimation = customization?.enableBootAnimation !== false;
  const bootAnimationArchetype: BootAnimationArchetype = customization?.bootAnimationArchetype || 'vinyl_needle_drop';
  const enablePullToRefresh = customization?.enablePullToRefresh !== false;

  const pageSpring: Transition = useMemo(() => {
    if (isReducedMotion || !enableSpringPhysics) {
      return { duration: 0.05, ease: 'linear' };
    }
    return {
      type: 'spring',
      stiffness: effectiveStiffness,
      damping: Math.max(8, Math.round(effectiveDamping / Math.max(0.5, pageTransitionOvershoot))),
      mass: effectiveMass * 0.95,
    };
  }, [isReducedMotion, enableSpringPhysics, effectiveStiffness, effectiveDamping, pageTransitionOvershoot, effectiveMass]);

  const pageTransitionVariants: PageTransitionVariantConfig = useMemo(() => {
    const isBatterySaver = Boolean(customization?.powerSaverMode || customization?.batterySaverPreset);
    const isNoBlur = Boolean(customization?.enableBackdropBlur === false || customization?.disableBlur || isBatterySaver);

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

    switch (pageTransitionArchetype) {
      case 'spatial_dock':
        return {
          initial: {
            opacity: 0,
            scale: 0.92,
            x: isHoriz ? -35 : 0,
            y: isVert ? 25 : 0,
            rotateY: isHoriz ? 2.5 : 0,
            rotateX: isVert ? -2.5 : 0,
            filter: isNoBlur ? 'none' : 'blur(4px)',
          },
          animate: {
            opacity: 1,
            scale: 1,
            x: 0,
            y: 0,
            rotateY: 0,
            rotateX: 0,
            filter: 'none',
          },
          exit: {
            opacity: 0,
            scale: 0.96,
            x: isHoriz ? -25 : 0,
            y: isVert ? -20 : 0,
            rotateY: isHoriz ? -1.5 : 0,
            rotateX: isVert ? 1.5 : 0,
            filter: isNoBlur ? 'none' : 'blur(3px)',
          },
          transition: pageSpring,
        };

      case 'hyprland_slide':
        return {
          initial: {
            opacity: 0,
            x: isHoriz ? 140 : 0,
            y: isVert ? 90 : 0,
            scale: 0.97,
          },
          animate: {
            opacity: 1,
            x: 0,
            y: 0,
            scale: 1,
          },
          exit: {
            opacity: 0,
            x: isHoriz ? -140 : 0,
            y: isVert ? -90 : 0,
            scale: 0.97,
          },
          transition: {
            type: 'spring' as const,
            stiffness: Math.round(effectiveStiffness * 1.45),
            damping: Math.max(10, Math.round(effectiveDamping * 0.9)),
            mass: 0.7,
          },
        };

      case 'gravity_drop':
        return {
          initial: {
            opacity: 0,
            y: -75,
            scale: 1.025,
            rotate: -0.75,
          },
          animate: {
            opacity: 1,
            y: 0,
            scale: 1,
            rotate: 0,
          },
          exit: {
            opacity: 0,
            y: 50,
            scale: 0.96,
            rotate: 0.5,
          },
          transition: {
            type: 'spring' as const,
            stiffness: Math.round(effectiveStiffness * 1.15),
            damping: Math.max(12, Math.round(effectiveDamping * 0.85)),
            mass: 1.4,
          },
        };

      case 'origami_unfold':
        return {
          initial: {
            opacity: 0,
            rotateY: isHoriz ? -28 : 0,
            rotateX: isVert ? 24 : 0,
            scale: 0.91,
          },
          animate: {
            opacity: 1,
            rotateY: 0,
            rotateX: 0,
            scale: 1,
          },
          exit: {
            opacity: 0,
            rotateY: isHoriz ? 24 : 0,
            rotateX: isVert ? -20 : 0,
            scale: 0.93,
          },
          transition: pageSpring,
        };

      case 'portal_zoom':
        return {
          initial: {
            opacity: 0,
            scale: 1.18,
            filter: isNoBlur ? 'none' : 'blur(8px)',
          },
          animate: {
            opacity: 1,
            scale: 1,
            filter: 'none',
          },
          exit: {
            opacity: 0,
            scale: 0.86,
            filter: isNoBlur ? 'none' : 'blur(6px)',
          },
          transition: pageSpring,
        };

      case 'fade_subtle':
      default:
        return {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          exit: { opacity: 0 },
          transition: { duration: 0.18 / speed, ease: 'easeInOut' as const },
        };
    }
  }, [
    isReducedMotion,
    customization?.enableTransitionAnimations,
    customization?.batterySaverPreset,
    customization?.disableBlur,
    customization?.enableBackdropBlur,
    customization?.powerSaverMode,
    pageTransitionDirection,
    pageTransitionArchetype,
    pageSpring,
    effectiveStiffness,
    effectiveDamping,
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
