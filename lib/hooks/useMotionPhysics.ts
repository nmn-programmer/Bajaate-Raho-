'use client';

import { useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useReducedMotion } from './useReducedMotion';
import { MotionPhysicsPreset, ArtworkMotionMode } from '@/types/audio';
import { Transition, TargetAndTransition } from 'motion/react';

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

export const PHYSICS_PRESETS: Record<MotionPhysicsPreset, PhysicsPresetConfig> = {
  macos_fluid: {
    id: 'macos_fluid',
    name: 'macOS Fluid',
    tag: 'Apple Human Interface',
    description: 'Silky organic momentum, natural deceleration, and balanced damping matching macOS & iOS spring physics.',
    mass: 1.0,
    stiffness: 260,
    damping: 20,
    badgeColor: 'from-blue-500 to-indigo-500',
  },
  hyprland_kinetic: {
    id: 'hyprland_kinetic',
    name: 'Hyprland Kinetic',
    tag: 'Wayland / Linux WM',
    description: 'Instantaneous, hyper-snappy and tactile. Inspired by high-performance Linux tiling window managers.',
    mass: 0.75,
    stiffness: 440,
    damping: 26,
    badgeColor: 'from-teal-400 to-emerald-500',
  },
  cosmic_float: {
    id: 'cosmic_float',
    name: 'Cosmic Float',
    tag: 'System76 Cosmic Desktop',
    description: 'Gentle inertia with weightless floating and soft settling. Ideal for relaxed, ambient sessions.',
    mass: 1.35,
    stiffness: 175,
    damping: 24,
    badgeColor: 'from-purple-500 to-pink-500',
  },
  bouncy_playful: {
    id: 'bouncy_playful',
    name: 'Bouncy Playful',
    tag: 'Elastic Rebound',
    description: 'Higher spring overshoot, elastic rubber-banding, and vibrant tactile snap on release.',
    mass: 0.85,
    stiffness: 330,
    damping: 14,
    badgeColor: 'from-amber-400 to-orange-500',
  },
  custom: {
    id: 'custom',
    name: 'Custom Physics Studio',
    tag: 'Parametric Studio',
    description: 'Fine-tune mass, stiffness, damping, and playback speed to engineer your own custom physics curve.',
    mass: 1.0,
    stiffness: 260,
    damping: 20,
    badgeColor: 'from-orange-500 to-rose-500',
  },
};

export function useMotionPhysics() {
  const [customization] = usePlayerStore((s) => s.customization);
  const isReducedMotion = useReducedMotion();

  const presetId: MotionPhysicsPreset = customization?.motionPreset || 'macos_fluid';
  const speed = Math.max(0.25, Math.min(3.0, customization?.animationSpeed ?? 1.0));
  const enableSpringPhysics = customization?.enableSpringPhysics !== false;
  const enableKineticLists = customization?.enableKineticLists !== false;
  const enableTabSlidingIndicator = customization?.enableTabSlidingIndicator !== false;
  const artworkMotionMode: ArtworkMotionMode = customization?.artworkMotionMode || 'vinyl_spin';
  const enableVinylInertia = customization?.enableVinylInertia !== false;

  // Resolve base physics parameters
  const baseConfig = PHYSICS_PRESETS[presetId] || PHYSICS_PRESETS.macos_fluid;
  const mass = presetId === 'custom' ? (customization?.springMass ?? 1.0) : baseConfig.mass;
  const rawStiffness = presetId === 'custom' ? (customization?.springStiffness ?? 260) : baseConfig.stiffness;
  const rawDamping = presetId === 'custom' ? (customization?.springDamping ?? 20) : baseConfig.damping;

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
    effectiveStiffness,
    effectiveDamping,
    effectiveMass,
    spring,
    snappySpring,
    tabIndicatorTransition,
    buttonSpring,
    iconButtonSpring,
    playButtonSpring,
    cardSpring,
    modalPhysics,
    staggerContainer,
    staggerItem,
  };
}
