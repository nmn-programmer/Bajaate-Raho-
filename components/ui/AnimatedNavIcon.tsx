'use client';

/*
 * Render the Animated Nav Icon interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/MobileNavBar.tsx`, `components/NavigationSidebar.tsx`; imports `lib/store/playerStore.ts`.
 */

import React from 'react';
import { motion } from 'motion/react';
import { PlayerState } from '@/lib/store/playerStore';

interface AnimatedNavIconProps {
  tabId: PlayerState['activeTab'] | 'youtube';
  isActive: boolean;
  isHovered?: boolean;
  className?: string;
  reduceMotion?: boolean;
}

export function AnimatedNavIcon({
  tabId,
  isActive,
  isHovered = false,
  className = 'h-4 w-4',
  reduceMotion = false,
}: AnimatedNavIconProps) {
  const animated = !reduceMotion;

  switch (tabId) {
    case 'home':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            {/* Roof Peak */}
            <motion.path
              d="M3 10.5L12 3l9 7.5"
              initial={{ y: 0 }}
              animate={
                animated && (isActive || isHovered)
                  ? { y: [0, -1.5, 0] }
                  : { y: 0 }
              }
              transition={{ duration: 0.5, repeat: isActive ? Infinity : 0, repeatType: 'reverse' }}
            />
            {/* House Body */}
            <motion.path
              d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"
              initial={{ scale: 1 }}
              animate={
                animated && (isActive || isHovered)
                  ? { scale: [1, 1.05, 1] }
                  : { scale: 1 }
              }
              transition={{ duration: 0.5, delay: 0.1, repeat: isActive ? Infinity : 0, repeatType: 'reverse' }}
            />
            {/* Center Door / Sonic Heart */}
            <motion.path
              d="M10 21v-6a2 2 0 0 1 4 0v6"
              initial={{ strokeWidth: 2 }}
              animate={
                animated && isActive
                  ? { strokeWidth: [2, 2.5, 2] }
                  : { strokeWidth: 2 }
              }
              transition={{ duration: 0.6, repeat: isActive ? Infinity : 0 }}
            />
          </svg>
        </div>
      );

    case 'library':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          {/* Animated Equalizer Sound Bars */}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            {/* Note Stem & Flag */}
            <motion.path
              d="M9 18V5l12-2v13"
              initial={{ y: 0, strokeWidth: 2 }}
              animate={
                animated && (isActive || isHovered)
                  ? { y: [0, -1.5, 0], strokeWidth: isActive ? 2.3 : 2 }
                  : { y: 0, strokeWidth: 2 }
              }
              transition={{ duration: 0.6, repeat: isActive ? Infinity : 0, repeatType: 'reverse' }}
            />
            {/* Left Note Head */}
            <motion.circle
              cx="6"
              cy="18"
              r="3"
              initial={{ scale: 1, fill: 'none' }}
              animate={
                animated && (isActive || isHovered)
                  ? { scale: [1, 1.15, 1], fill: isActive ? 'currentColor' : 'none' }
                  : { scale: 1, fill: 'none' }
              }
              transition={{ duration: 0.5, delay: 0.1, repeat: isActive ? Infinity : 0, repeatType: 'reverse' }}
            />
            {/* Right Note Head */}
            <motion.circle
              cx="18"
              cy="16"
              r="3"
              initial={{ scale: 1, fill: 'none' }}
              animate={
                animated && (isActive || isHovered)
                  ? { scale: [1, 1.2, 1], fill: isActive ? 'currentColor' : 'none' }
                  : { scale: 1, fill: 'none' }
              }
              transition={{ duration: 0.5, delay: 0.25, repeat: isActive ? Infinity : 0, repeatType: 'reverse' }}
            />
          </svg>
        </div>
      );

    case 'artists':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            {/* Artist Head */}
            <motion.circle
              cx="12"
              cy="7"
              r="4"
              initial={{ scale: 1 }}
              animate={
                animated && (isActive || isHovered)
                  ? { scale: [1, 1.12, 1], y: [0, -1, 0] }
                  : { scale: 1, y: 0 }
              }
              transition={{ duration: 0.6, repeat: isActive ? Infinity : 0 }}
            />
            {/* Artist Body / Stage presence */}
            <motion.path
              d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"
              initial={{ opacity: 0.9 }}
              animate={
                animated && (isActive || isHovered)
                  ? { opacity: [0.9, 1, 0.9] }
                  : { opacity: 0.9 }
              }
              transition={{ duration: 0.6 }}
            />
            {/* Left Sound Wave / Acoustic Aura */}
            <motion.path
              d="M4 11a7 7 0 0 0 0 6"
              initial={{ opacity: 0.3, x: 0 }}
              animate={
                animated && (isActive || isHovered)
                  ? { opacity: [0.3, 1, 0.3], x: [-1, 0, -1] }
                  : { opacity: 0.3, x: 0 }
              }
              transition={{ duration: 0.8, repeat: isActive ? Infinity : 0 }}
            />
            {/* Right Sound Wave / Acoustic Aura */}
            <motion.path
              d="M20 11a7 7 0 0 1 0 6"
              initial={{ opacity: 0.3, x: 0 }}
              animate={
                animated && (isActive || isHovered)
                  ? { opacity: [0.3, 1, 0.3], x: [1, 0, 1] }
                  : { opacity: 0.3, x: 0 }
              }
              transition={{ duration: 0.8, repeat: isActive ? Infinity : 0, delay: 0.2 }}
            />
          </svg>
        </div>
      );

    case 'playlists':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            {/* Top Bar */}
            <motion.path
              d="M21 15V6"
              initial={{ y: 0 }}
              animate={
                animated && (isActive || isHovered)
                  ? { y: [0, -2, 0] }
                  : { y: 0 }
              }
              transition={{ duration: 0.6, repeat: isActive ? Infinity : 0 }}
            />
            <motion.path
              d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"
              initial={{ scale: 1, fill: 'none' }}
              animate={
                animated && (isActive || isHovered)
                  ? { scale: [1, 1.15, 1], fill: isActive ? 'currentColor' : 'none' }
                  : { scale: 1, fill: 'none' }
              }
              transition={{ duration: 0.5, repeat: isActive ? Infinity : 0 }}
            />
            <motion.path
              d="M12 12H3"
              initial={{ x: 0, opacity: 1 }}
              animate={
                animated && (isActive || isHovered)
                  ? { x: [0, 2, 0], opacity: [0.7, 1, 0.7] }
                  : { x: 0, opacity: 1 }
              }
              transition={{ duration: 0.4 }}
            />
            <motion.path
              d="M16 6H3"
              initial={{ x: 0, opacity: 1 }}
              animate={
                animated && (isActive || isHovered)
                  ? { x: [0, 3, 0], opacity: [0.7, 1, 0.7] }
                  : { x: 0, opacity: 1 }
              }
              transition={{ duration: 0.4, delay: 0.08 }}
            />
            <motion.path
              d="M12 18H3"
              initial={{ x: 0, opacity: 1 }}
              animate={
                animated && (isActive || isHovered)
                  ? { x: [0, 1.5, 0], opacity: [0.7, 1, 0.7] }
                  : { x: 0, opacity: 1 }
              }
              transition={{ duration: 0.4, delay: 0.16 }}
            />
          </svg>
        </div>
      );

    case 'ai_magic':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            {/* Primary Magic Star */}
            <motion.path
              d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"
              initial={{ rotate: 0, scale: 1, filter: 'none' }}
              animate={
                animated && (isActive || isHovered)
                  ? {
                      rotate: [0, 15, -15, 0],
                      scale: [1, 1.18, 1],
                      filter: isActive ? 'drop-shadow(0 0 4px currentColor)' : 'none',
                    }
                  : { rotate: 0, scale: 1, filter: 'none' }
              }
              transition={{ duration: 1.2, repeat: isActive ? Infinity : 0, ease: 'easeInOut' }}
            />
            {/* Small Sparkle 1 */}
            <motion.path
              d="M20 3v4"
              initial={{ scale: 1, opacity: 0.8 }}
              animate={
                animated && (isActive || isHovered)
                  ? { scale: [0.6, 1.3, 0.6], opacity: [0.3, 1, 0.3] }
                  : { scale: 1, opacity: 0.8 }
              }
              transition={{ duration: 0.8, repeat: isActive ? Infinity : 0, delay: 0.2 }}
            />
            <motion.path
              d="M22 5h-4"
              initial={{ scale: 1, opacity: 0.8 }}
              animate={
                animated && (isActive || isHovered)
                  ? { scale: [0.6, 1.3, 0.6], opacity: [0.3, 1, 0.3] }
                  : { scale: 1, opacity: 0.8 }
              }
              transition={{ duration: 0.8, repeat: isActive ? Infinity : 0, delay: 0.2 }}
            />
          </svg>
        </div>
      );

    case 'tagging':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <motion.svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full origin-top-left"
            initial={{ rotate: 0, scale: 1 }}
            animate={
              animated && (isActive || isHovered)
                ? { rotate: [0, -14, 10, -5, 0], scale: [1, 1.08, 1] }
                : { rotate: 0, scale: 1 }
            }
            transition={{ duration: 0.7, repeat: isActive ? Infinity : 0, repeatDelay: 1 }}
          >
            <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
            <motion.circle
              cx="7.5"
              cy="7.5"
              r=".5"
              fill="currentColor"
              initial={{ scale: 1 }}
              animate={
                animated && (isActive || isHovered)
                  ? { scale: [1, 1.8, 1] }
                  : { scale: 1 }
              }
              transition={{ duration: 0.4, repeat: isActive ? Infinity : 0 }}
            />
          </motion.svg>
        </div>
      );

    case 'drives':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            {/* Hard Drive Base Container */}
            <motion.line
              x1="22"
              x2="2"
              y1="12"
              y2="12"
              initial={{ opacity: 1 }}
              animate={
                animated && (isActive || isHovered)
                  ? { opacity: [0.6, 1, 0.6] }
                  : { opacity: 1 }
              }
              transition={{ duration: 0.6, repeat: isActive ? Infinity : 0 }}
            />
            <motion.path
              d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"
              initial={{ y: 0 }}
              animate={
                animated && (isActive || isHovered)
                  ? { y: [0, -1, 0] }
                  : { y: 0 }
              }
              transition={{ duration: 0.5 }}
            />
            {/* Drive Activity LED Blink */}
            <motion.line
              x1="6"
              x2="6.01"
              y1="16"
              y2="16"
              strokeWidth="3"
              initial={{ opacity: 0.8, strokeWidth: 3 }}
              animate={
                animated && (isActive || isHovered)
                  ? { opacity: [0.2, 1, 0.2], strokeWidth: [2, 3.5, 2] }
                  : { opacity: 0.8, strokeWidth: 3 }
              }
              transition={{ duration: 0.4, repeat: isActive ? Infinity : 0 }}
            />
            <motion.line
              x1="10"
              x2="10.01"
              y1="16"
              y2="16"
              strokeWidth="3"
              initial={{ opacity: 0.8, strokeWidth: 3 }}
              animate={
                animated && (isActive || isHovered)
                  ? { opacity: [1, 0.2, 1], strokeWidth: [3.5, 2, 3.5] }
                  : { opacity: 0.8, strokeWidth: 3 }
              }
              transition={{ duration: 0.4, delay: 0.2, repeat: isActive ? Infinity : 0 }}
            />
          </svg>
        </div>
      );

    case 'offline':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            <motion.path
              d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"
              initial={{ y: 0 }}
              animate={
                animated && (isActive || isHovered)
                  ? { y: [0, 1, 0] }
                  : { y: 0 }
              }
              transition={{ duration: 0.4 }}
            />
            {/* Download Arrow Micro-Bounce */}
            <motion.g
              initial={{ y: 0 }}
              animate={
                animated && (isActive || isHovered)
                  ? { y: [0, 3, 0] }
                  : { y: 0 }
              }
              transition={{ duration: 0.6, repeat: isActive ? Infinity : 0, ease: 'easeInOut' }}
            >
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" x2="12" y1="15" y2="3" />
            </motion.g>
          </svg>
        </div>
      );

    case 'media_inspector':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            <motion.path
              d="M22 12h-4l-3 9L9 3l-3 9H2"
              initial={{ pathLength: 1, strokeWidth: 2 }}
              animate={
                animated && (isActive || isHovered)
                  ? { strokeWidth: [2, 2.5, 2] }
                  : { strokeWidth: 2 }
              }
              transition={{ duration: 0.8, repeat: isActive ? Infinity : 0 }}
            />
          </svg>
        </div>
      );

    case 'settings':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <motion.svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full origin-center"
            initial={{ rotate: 0 }}
            animate={
              animated && (isActive || isHovered)
                ? { rotate: [0, 90] }
                : { rotate: 0 }
            }
            transition={{ duration: 0.6, ease: 'easeOut' }}
          >
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
            <circle cx="12" cy="12" r="3" />
          </motion.svg>
        </div>
      );

    case 'youtube':
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-full h-full"
          >
            <motion.path
              d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17"
              initial={{ scale: 1 }}
              animate={
                animated && isHovered
                  ? { scale: [1, 1.05, 1] }
                  : { scale: 1 }
              }
              transition={{ duration: 0.3 }}
            />
            {/* Play Triangle Pulse */}
            <motion.polygon
              points="10 15 15 12 10 9 10 15"
              fill={isHovered ? 'currentColor' : 'none'}
              initial={{ scale: 1, x: 0 }}
              animate={
                animated && isHovered
                  ? { scale: [1, 1.25, 1], x: [0, 0.5, 0] }
                  : { scale: 1, x: 0 }
              }
              transition={{ duration: 0.4 }}
            />
          </svg>
        </div>
      );

    default:
      return (
        <div className={`relative flex items-center justify-center ${className}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-full h-full">
            <circle cx="12" cy="12" r="9" />
          </svg>
        </div>
      );
  }
}
