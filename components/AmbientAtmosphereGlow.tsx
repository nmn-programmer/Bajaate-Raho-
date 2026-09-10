'use client';

import React, { useEffect, useState, useRef } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';

export function AmbientAtmosphereGlow() {
  const [{ dynamicColors, customization }] = usePlayerStore((s) => ({
    dynamicColors: s.dynamicColors,
    customization: s.customization,
  }));

  const targetGradient =
    dynamicColors.bgGradient ||
    `radial-gradient(ellipse 80% 55% at 50% 10%, rgba(249, 115, 22, 0.36) 0%, rgba(244, 63, 94, 0.18) 45%, rgba(6, 9, 17, 0.96) 88%)`;

  // Dual-layer state for true alpha crossfading between CSS gradients
  const [layerA, setLayerA] = useState(targetGradient);
  const [layerB, setLayerB] = useState(targetGradient);
  const [activeLayer, setActiveLayer] = useState<'A' | 'B'>('A');

  const currentGradRef = useRef(targetGradient);

  useEffect(() => {
    if (targetGradient !== currentGradRef.current) {
      currentGradRef.current = targetGradient;
      const rafId = requestAnimationFrame(() => {
        if (activeLayer === 'A') {
          setLayerB(targetGradient);
          requestAnimationFrame(() => {
            setActiveLayer('B');
          });
        } else {
          setLayerA(targetGradient);
          requestAnimationFrame(() => {
            setActiveLayer('A');
          });
        }
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [targetGradient, activeLayer]);

  const enabled = customization.enableAmbientGlow !== false;
  if (!enabled) return null;

  return (
    <div
      id="ambient-artwork-glow"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      {/* Layer A */}
      <div
        className="absolute inset-0 transition-opacity duration-800 ease-in-out"
        style={{
          background: layerA,
          opacity: activeLayer === 'A' ? 0.35 : 0,
        }}
      />
      {/* Layer B */}
      <div
        className="absolute inset-0 transition-opacity duration-800 ease-in-out"
        style={{
          background: layerB,
          opacity: activeLayer === 'B' ? 0.35 : 0,
        }}
      />
    </div>
  );
}
