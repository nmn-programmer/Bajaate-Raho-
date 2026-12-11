'use client';

/*
 * Render the Dynamic Ambient Glow interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`, `components/player/FullScreenPlayer.tsx`; imports `lib/store/playerStore.ts`, `lib/audio/colorExtractor.ts`.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useIsClient } from '@/lib/hooks/useIsClient';
import { DynamicThemeColors } from '@/lib/audio/colorExtractor';
import { DEFAULT_THEME_COLORS } from '@/lib/audio/themeStorage';

interface DynamicAmbientGlowProps {
  className?: string;
  intensity?: 'subtle' | 'vibrant' | 'deep';
  fullscreen?: boolean;
}

function buildChromaticMesh(colors: DynamicThemeColors, isDeep = false): string {
  const p = colors.primary || 'var(--accent, #f97316)';
  const s = colors.secondary || '#f43f5e';
  const t = colors.tertiary || colors.secondary || 'var(--accent-strong, #fb923c)';

  const op1 = isDeep ? '48' : '36';
  const op2 = isDeep ? '32' : '22';
  const op3 = isDeep ? '28' : '18';

  return `
    radial-gradient(ellipse 75% 55% at 50% 8%, ${p}${op1} 0%, transparent 68%),
    radial-gradient(ellipse 65% 50% at 85% 30%, ${s}${op2} 0%, transparent 60%),
    radial-gradient(ellipse 60% 45% at 15% 75%, ${t}${op3} 0%, transparent 58%),
    radial-gradient(circle at 50% 50%, rgba(2, 6, 23, 0.4) 0%, rgba(2, 6, 23, 0.88) 100%)
  `;
}

export function DynamicAmbientGlow({
  className = '',
  intensity = 'subtle',
  fullscreen = false,
}: DynamicAmbientGlowProps) {
  const isClient = useIsClient();

  const [
    { dynamicColors, customization, isBackgroundMode },
  ] = usePlayerStore((s) => ({
    dynamicColors: s.dynamicColors,
    customization: s.customization,
    isBackgroundMode: s.isBackgroundMode,
  }));

  const isDeep = intensity === 'deep';
  const disableAmbientGlow = customization?.disableAmbientGlow || isBackgroundMode;
  const speedPreset = customization?.ambientTransitionSpeed || 'gentle';

  const transitionDurationMs =
    speedPreset === 'instant'
      ? 0
      : speedPreset === 'fast'
      ? 600
      : speedPreset === 'gentle'
      ? 1500
      : speedPreset === 'slow'
      ? 2500
      : 4000;

  // Use DEFAULT_THEME_COLORS during initial SSR/hydration to guarantee 100% hydration consistency
  const activeColors = isClient ? dynamicColors : DEFAULT_THEME_COLORS;
  const currentGradient = useMemo(() => buildChromaticMesh(activeColors, isDeep), [activeColors, isDeep]);
  const currentColorKey = `${activeColors.primary}-${activeColors.secondary}-${activeColors.tertiary || ''}`;

  const [gradientState, setGradientState] = useState<{
    prevGradient: string;
    currentGradient: string;
    colorKey: string;
    crossfadeActive: boolean;
  }>(() => ({
    prevGradient: currentGradient,
    currentGradient,
    colorKey: currentColorKey,
    crossfadeActive: false,
  }));

  // Synchronize crossfade buffer asynchronously via animation frame when colors change
  useEffect(() => {
    if (!isClient) return;
    if (gradientState.colorKey === currentColorKey && gradientState.currentGradient === currentGradient) {
      return;
    }
    const rafId = requestAnimationFrame(() => {
      setGradientState((prev) => {
        if (prev.colorKey === currentColorKey && prev.currentGradient === currentGradient) {
          return prev;
        }
        return {
          prevGradient: prev.currentGradient,
          currentGradient,
          colorKey: currentColorKey,
          crossfadeActive: transitionDurationMs > 50,
        };
      });
    });
    return () => cancelAnimationFrame(rafId);
  }, [isClient, currentColorKey, currentGradient, transitionDurationMs, gradientState.colorKey, gradientState.currentGradient]);

  // After transition completes, deactivate crossfade layer
  useEffect(() => {
    if (!gradientState.crossfadeActive) return;
    const timer = setTimeout(() => {
      setGradientState((prev) => ({ ...prev, crossfadeActive: false, prevGradient: prev.currentGradient }));
    }, transitionDurationMs + 50);
    return () => clearTimeout(timer);
  }, [gradientState.crossfadeActive, gradientState.colorKey, transitionDurationMs]);

  if (disableAmbientGlow) {
    return null;
  }

  const baseOpacity = fullscreen
    ? intensity === 'deep'
      ? 'opacity-85'
      : 'opacity-70'
    : intensity === 'vibrant'
    ? 'opacity-40 dark:opacity-50'
    : 'opacity-25 dark:opacity-35';

  const transitionStyle = {
    transitionProperty: 'opacity',
    transitionDuration: `${transitionDurationMs}ms`,
    transitionTimingFunction: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  };

  return (
    <div
      aria-hidden="true"
      suppressHydrationWarning
      className={`pointer-events-none absolute inset-0 z-0 overflow-hidden select-none ${baseOpacity} ${className}`}
    >
      {/* Previous Buffer Layer (fades out only during active track color crossfade) */}
      {gradientState.crossfadeActive && (
        <div
          className="absolute inset-0 opacity-0"
          style={{
            ...transitionStyle,
            background: gradientState.prevGradient,
            willChange: 'opacity',
          }}
        />
      )}

      {/* Active Gradient Layer (static steady-state backdrop, zero continuous repaint) */}
      <div
        key={gradientState.colorKey}
        suppressHydrationWarning
        className="absolute inset-0 opacity-100"
        style={{
          ...transitionStyle,
          background: gradientState.currentGradient,
          ...(gradientState.crossfadeActive ? { willChange: 'opacity' } : {}),
        }}
      />

      {/* Contrast Vignette Shield */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-slate-950/20 to-slate-950/80 pointer-events-none" />
    </div>
  );
}
