'use client';

/*
 * Render the Site Boot Transition interface in the transitions area.
 * Show this component’s content and handle its user actions.
 * Used by `app/page.tsx`; imports `lib/hooks/useMotionPhysics.ts`.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { X } from 'lucide-react';

export function SiteBootTransition() {
  const physics = useMotionPhysics();
  const [isVisible, setIsVisible] = useState(false);
  const [allowPointerThrough, setAllowPointerThrough] = useState(false);
  const [bootPhase, setBootPhase] = useState<'dropping' | 'spinning' | 'blooming' | 'complete'>('dropping');
  const [statusText, setStatusText] = useState('Initializing Bajaate Raho! Audio Engine...');

  const dismiss = useCallback(() => {
    setIsVisible(false);
  }, []);

  useEffect(() => {
    let rafId: number | null = null;
    try {
      if (typeof window === 'undefined') return;
      const hasBootedEver = localStorage.getItem('br_boot_seen');
      if (!hasBootedEver) {
        localStorage.setItem('br_boot_seen', 'true');
        if (!physics.isReducedMotion && physics.enableBootAnimation) {
          rafId = requestAnimationFrame(() => {
            setIsVisible(true);
          });
        }
      }
    } catch {
      // Storage unavailable in sandbox/incognito
    }
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [physics.isReducedMotion, physics.enableBootAnimation]);

  useEffect(() => {
    // Listener for manual replay triggered from Settings
    const handleReplay = () => {
      setBootPhase('dropping');
      setStatusText('Initializing Bajaate Raho! Audio Engine...');
      setAllowPointerThrough(false);
      setIsVisible(true);
    };

    window.addEventListener('replay-boot-animation', handleReplay);
    return () => window.removeEventListener('replay-boot-animation', handleReplay);
  }, []);

  // Keyboard accessibility for Skip (Escape, Enter)
  useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        dismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, dismiss]);

  // Capped at 1.4s maximum total duration (P14c / PF-08)
  useEffect(() => {
    if (!isVisible) return;

    // Pointer events pass through to content underneath after 300ms
    const tPointer = setTimeout(() => {
      setAllowPointerThrough(true);
    }, 300);

    const speed = Math.max(0.5, physics.speed);

    const t1 = setTimeout(() => {
      setBootPhase('spinning');
      setStatusText('Calibrating 10-Band DSP & Synced Lyrics...');
    }, Math.min(400, 350 / speed));

    const t2 = setTimeout(() => {
      setBootPhase('blooming');
      setStatusText('Harmonic Springs & Physics Ready');
    }, Math.min(800, 750 / speed));

    const t3 = setTimeout(() => {
      setBootPhase('complete');
      setTimeout(() => setIsVisible(false), Math.min(300, 250 / speed));
    }, Math.min(1150, 1100 / speed));

    return () => {
      clearTimeout(tPointer);
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [isVisible, physics.speed, dismiss]);

  if (!isVisible || physics.isReducedMotion || !physics.enableBootAnimation) return null;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          id="site-boot-overlay"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.02 }}
          transition={{ duration: 0.25, ease: 'easeInOut' }}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-slate-950/98 text-white select-none ${
            allowPointerThrough ? 'pointer-events-none' : ''
          }`}
          aria-live="polite"
          role="status"
        >
          {/* Skip Button - always interactive */}
          <button
            type="button"
            onClick={dismiss}
            aria-label="Skip boot transition (Press Escape or Enter)"
            className="pointer-events-auto absolute top-6 right-6 flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/90 px-3.5 py-1.5 text-xs font-semibold text-slate-300 hover:text-white hover:border-slate-700 transition-colors shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            <span>Skip</span>
            <kbd className="hidden sm:inline-block px-1 py-0.2 text-3xs font-mono text-slate-400 bg-slate-800 rounded border border-slate-700">
              Esc
            </kbd>
            <X className="h-3.5 w-3.5" />
          </button>

          {/* Background Ambient Radial Glow */}
          <div className="pointer-events-none absolute -inset-[100px] rounded-full bg-[radial-gradient(circle,rgba(249,115,22,0.16)_0%,rgba(244,63,94,0.08)_45%,transparent_72%)] opacity-45" />

          {/* Archetype: Vinyl Needle Drop */}
          <div className="relative flex flex-col items-center pointer-events-none">
            {/* Vinyl Disc with Drop & Rotation */}
            <motion.div
              initial={{ y: -160, scale: 0.6, rotate: -45, opacity: 0 }}
              animate={{
                y: 0,
                scale: 1,
                opacity: 1,
                rotate: bootPhase === 'spinning' || bootPhase === 'blooming' ? 360 : 0,
              }}
              transition={{
                y: { type: 'spring', stiffness: 320, damping: 20 },
                scale: { type: 'spring', stiffness: 300, damping: 22 },
                rotate:
                  bootPhase === 'spinning' || bootPhase === 'blooming'
                    ? { repeat: Infinity, duration: 2.0 / physics.speed, ease: 'linear' }
                    : { type: 'spring', stiffness: 220, damping: 22 },
              }}
              className="relative flex h-40 w-40 sm:h-48 sm:w-48 items-center justify-center rounded-full bg-gradient-to-tr from-stone-950 via-slate-900 to-stone-950 p-2 shadow-[0_0_40px_rgba(249,115,22,0.3)] border border-slate-700/80"
            >
              {/* Vinyl Grooves */}
              <div className="absolute inset-2 rounded-full border border-slate-700/40" />
              <div className="absolute inset-5 rounded-full border border-slate-800/50" />
              <div className="absolute inset-8 rounded-full border border-slate-700/40" />

              {/* Disc Center Label */}
              <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-orange-500 via-rose-500 to-amber-400 p-1 shadow-inner">
                <div className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-950 shadow-md">
                  <div className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                </div>
              </div>
            </motion.div>

            {/* Tonearm Swing */}
            <motion.div
              initial={{ rotate: -45, opacity: 0 }}
              animate={{
                rotate: bootPhase === 'dropping' ? -28 : -6,
                opacity: 1,
              }}
              transition={{
                type: 'spring',
                stiffness: 260,
                damping: 20,
                delay: 0.2,
              }}
              style={{ originX: 0.9, originY: 0.1 }}
              className="absolute -right-3 -top-6 w-24 h-36 pointer-events-none"
            >
              <div className="absolute top-2 right-4 h-5 w-5 rounded-full bg-slate-700 border-2 border-slate-500 shadow-md" />
              <div className="absolute top-4 right-6 w-1 h-28 bg-gradient-to-b from-slate-400 via-slate-500 to-slate-600 rounded-full shadow" />
              <div className="absolute top-28 right-4 w-3.5 h-5 bg-orange-500 rounded shadow-md border border-orange-400" />
            </motion.div>
          </div>

          {/* Brand Headline & Status Message */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.2 }}
            className="mt-6 flex flex-col items-center text-center px-4 pointer-events-none"
          >
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-rose-300 to-amber-300">
              Bajaate Raho!
            </h1>
            <div className="mt-1.5 flex items-center gap-2 font-mono text-xs font-medium text-slate-400">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500" />
              </span>
              <span>{statusText}</span>
            </div>
          </motion.div>

          {/* Kinetic Progress Bar */}
          <div className="mt-4 w-56 sm:w-64 h-1 rounded-full bg-slate-900 border border-slate-800 overflow-hidden pointer-events-none">
            <motion.div
              initial={{ width: '0%' }}
              animate={{
                width: bootPhase === 'dropping' ? '35%' : bootPhase === 'spinning' ? '75%' : '100%',
              }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}
              className="h-full bg-gradient-to-r from-orange-500 via-rose-500 to-amber-400"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
