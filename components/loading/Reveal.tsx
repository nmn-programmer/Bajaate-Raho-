'use client';

/*
 * Render the Reveal interface in the loading area.
 * Show this component’s content and handle its user actions.
 * Used by its parent screen; imports `lib/hooks/useReducedMotion.ts`.
 */

import React from 'react';
import { useReducedMotion } from '@/lib/hooks/useReducedMotion';

interface RevealProps {
  skeleton: React.ReactNode;
  content: React.ReactNode;
  show: boolean;
  className?: string;
}

/**
 * Reveal (T13d.3b)
 * 
 * Perfect crossfade container between layout-matched skeleton and active content.
 * Both layers share a single CSS grid stack cell (`grid-template-areas: 'stack'`)
 * guaranteeing 0 Cumulative Layout Shift (CLS < 0.02).
 */
export function Reveal({ skeleton, content, show, className = '' }: RevealProps) {
  const isReduced = useReducedMotion();

  if (isReduced) {
    return <div className={`w-full ${className}`}>{show ? content : skeleton}</div>;
  }

  return (
    <div
      className={`w-full grid ${className}`}
      style={{ gridTemplateAreas: "'stack'" }}
    >
      {/* Skeleton Layer */}
      <div
        style={{ gridArea: 'stack' }}
        className={`w-full transition-opacity duration-160 ease-out pointer-events-none ${
          show ? 'opacity-0 invisible' : 'opacity-100 visible'
        }`}
        aria-hidden={show}
      >
        {skeleton}
      </div>

      {/* Content Layer */}
      <div
        style={{ gridArea: 'stack' }}
        className={`w-full transition-opacity duration-160 ease-out ${
          show ? 'opacity-100 visible' : 'opacity-0 invisible pointer-events-none'
        }`}
      >
        {content}
      </div>
    </div>
  );
}
