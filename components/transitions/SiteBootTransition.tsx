'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useMotionPhysics } from '@/lib/hooks/useMotionPhysics';
import { Disc3, Radio, Sparkles, Volume2, X } from 'lucide-react';

export function SiteBootTransition() {
  const physics = useMotionPhysics();
  const [isVisible, setIsVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const hasBooted = sessionStorage.getItem('bajaate_boot_completed');
      if (!hasBooted) {
        sessionStorage.setItem('bajaate_boot_completed', 'true');
        return true;
      }
    } catch {
      // Storage unavailable in sandbox/incognito
    }
    return false;
  });
  const [bootPhase, setBootPhase] = useState<'dropping' | 'spinning' | 'blooming' | 'complete'>('dropping');
  const [statusText, setStatusText] = useState('Initializing Bajaate Raho! Audio Engine...');

  useEffect(() => {
    // Listener for manual replay triggered from Settings
    const handleReplay = () => {
      setBootPhase('dropping');
      setStatusText('Initializing Bajaate Raho! Audio Engine...');
      setIsVisible(true);
    };

    window.addEventListener('replay-boot-animation', handleReplay);
    return () => window.removeEventListener('replay-boot-animation', handleReplay);
  }, []);

  useEffect(() => {
    if (!isVisible) return;

    const t1 = setTimeout(() => {
      setBootPhase('spinning');
      setStatusText('Calibrating 10-Band DSP & Synced Lyrics...');
    }, 600 / physics.speed);

    const t2 = setTimeout(() => {
      setBootPhase('blooming');
      setStatusText('Harmonic Springs & Physics Ready');
    }, 1400 / physics.speed);

    const t3 = setTimeout(() => {
      setBootPhase('complete');
      setTimeout(() => setIsVisible(false), 450 / physics.speed);
    }, 2200 / physics.speed);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [isVisible, physics.speed]);

  if (!isVisible || physics.isReducedMotion || !physics.enableBootAnimation) return null;

  const archetype = physics.bootAnimationArchetype;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          id="site-boot-overlay"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.04, filter: 'blur(8px)' }}
          transition={{ duration: 0.45 / physics.speed, ease: 'easeInOut' }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-slate-950/95 backdrop-blur-2xl text-white select-none"
        >
          {/* Skip Button */}
          <motion.button
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            onClick={() => setIsVisible(false)}
            className="absolute top-6 right-6 flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/80 px-3.5 py-1.5 text-xs font-semibold text-slate-300 hover:text-white hover:border-slate-700 transition-colors shadow-lg cursor-pointer"
          >
            <span>Skip</span>
            <X className="h-3.5 w-3.5" />
          </motion.button>

          {/* Background Ambient Plasma Glow */}
          <motion.div
            animate={{
              scale: [1, 1.25, 1],
              opacity: [0.15, 0.35, 0.15],
            }}
            transition={{
              duration: 3 / physics.speed,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            className="pointer-events-none absolute -inset-[100px] rounded-full bg-gradient-to-tr from-orange-500/20 via-rose-500/15 to-amber-500/20 blur-3xl"
          />

          {/* Archetype: Vinyl Needle Drop */}
          {archetype === 'vinyl_needle_drop' && (
            <div className="relative flex flex-col items-center">
              {/* Vinyl Disc with Gravitational Drop & Rotation */}
              <motion.div
                initial={{ y: -280, scale: 0.4, rotate: -75, opacity: 0 }}
                animate={{
                  y: 0,
                  scale: 1,
                  opacity: 1,
                  rotate: bootPhase === 'spinning' || bootPhase === 'blooming' ? 360 : 0,
                }}
                transition={{
                  y: { type: 'spring', stiffness: 280, damping: 15, mass: 1.2 },
                  scale: { type: 'spring', stiffness: 260, damping: 18 },
                  rotate:
                    bootPhase === 'spinning' || bootPhase === 'blooming'
                      ? { repeat: Infinity, duration: 2.2 / physics.speed, ease: 'linear' }
                      : { type: 'spring', stiffness: 200, damping: 20 },
                }}
                className="relative flex h-48 w-48 sm:h-56 sm:w-56 items-center justify-center rounded-full bg-gradient-to-tr from-stone-950 via-slate-900 to-stone-950 p-2 shadow-[0_0_60px_rgba(249,115,22,0.35)] border border-slate-700/80"
              >
                {/* Vinyl Grooves */}
                <div className="absolute inset-2 rounded-full border border-slate-700/40" />
                <div className="absolute inset-5 rounded-full border border-slate-800/50" />
                <div className="absolute inset-8 rounded-full border border-slate-700/40" />
                <div className="absolute inset-12 rounded-full border border-slate-800/60" />

                {/* Disc Center Label */}
                <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-tr from-orange-500 via-rose-500 to-amber-400 p-1 shadow-inner">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-950 shadow-md">
                    <div className="h-2 w-2 rounded-full bg-slate-300" />
                  </div>
                </div>

                {/* Grooves Sheen */}
                <div className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-transparent via-white/5 to-transparent" />
              </motion.div>

              {/* Tonearm Swing with Physical Spring */}
              <motion.div
                initial={{ rotate: -55, opacity: 0 }}
                animate={{
                  rotate: bootPhase === 'dropping' ? -35 : -8,
                  opacity: 1,
                }}
                transition={{
                  type: 'spring',
                  stiffness: 220,
                  damping: 18,
                  delay: 0.35,
                }}
                style={{ originX: 0.9, originY: 0.1 }}
                className="absolute -right-4 -top-8 w-28 h-44 pointer-events-none"
              >
                {/* Pivot Base */}
                <div className="absolute top-2 right-4 h-6 w-6 rounded-full bg-slate-700 border-2 border-slate-500 shadow-md" />
                {/* Arm Stem */}
                <div className="absolute top-4 right-6 w-1 h-32 bg-gradient-to-b from-slate-400 via-slate-500 to-slate-600 rounded-full shadow" />
                {/* Stylus Cartridge */}
                <div className="absolute top-34 right-4 w-4 h-6 bg-orange-500 rounded shadow-md border border-orange-400" />
              </motion.div>

              {/* Acoustic Ripple Rings upon needle drop */}
              {(bootPhase === 'spinning' || bootPhase === 'blooming') && (
                <motion.div
                  initial={{ scale: 0.8, opacity: 0.8 }}
                  animate={{ scale: 2.2, opacity: 0 }}
                  transition={{
                    repeat: Infinity,
                    duration: 1.4 / physics.speed,
                    ease: 'easeOut',
                  }}
                  className="pointer-events-none absolute h-48 w-48 rounded-full border-2 border-orange-500/40"
                />
              )}
            </div>
          )}

          {/* Archetype: Spectrum Bloom */}
          {archetype === 'spectrum_bloom' && (
            <div className="flex flex-col items-center">
              <div className="flex items-end gap-1.5 h-36 px-8 py-4">
                {[45, 80, 110, 65, 125, 95, 140, 100, 75, 120, 90, 60].map((h, i) => (
                  <motion.div
                    key={i}
                    initial={{ height: 4, opacity: 0 }}
                    animate={{
                      height: [h * 0.3, h, h * 0.45, h * 0.85],
                      opacity: 1,
                    }}
                    transition={{
                      height: {
                        repeat: Infinity,
                        repeatType: 'reverse',
                        duration: 0.6 + (i % 4) * 0.12,
                        ease: 'easeInOut',
                      },
                      opacity: { delay: i * 0.04, duration: 0.2 },
                    }}
                    className="w-3 rounded-t-full bg-gradient-to-t from-orange-600 via-rose-500 to-amber-300 shadow-[0_0_15px_rgba(249,115,22,0.5)]"
                  />
                ))}
              </div>
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                className="mt-4 flex items-center gap-2 rounded-full border border-orange-500/30 bg-orange-500/10 px-4 py-1.5 text-orange-400 text-xs font-semibold"
              >
                <Radio className="h-4 w-4 animate-pulse" />
                <span>Acoustic Frequency Synthesis</span>
              </motion.div>
            </div>
          )}

          {/* Archetype: Gravity Cascade */}
          {archetype === 'gravity_cascade' && (
            <div className="flex flex-col items-center gap-3">
              <motion.div
                initial={{ y: -120, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 16 }}
                className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-500 to-rose-500 shadow-xl shadow-orange-500/20"
              >
                <Disc3 className="h-9 w-9 text-slate-950 animate-spin" />
              </motion.div>
              <div className="flex gap-2">
                {[0, 1, 2].map((idx) => (
                  <motion.div
                    key={idx}
                    initial={{ y: -60 - idx * 25, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{
                      type: 'spring',
                      stiffness: 280,
                      damping: 18,
                      delay: 0.15 + idx * 0.08,
                    }}
                    className="h-10 w-24 rounded-xl border border-slate-800 bg-slate-900/90 shadow-md"
                  />
                ))}
              </div>
            </div>
          )}

          {/* Archetype: Minimal */}
          {archetype === 'minimal' && (
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.3 }}
              className="flex items-center gap-3"
            >
              <Volume2 className="h-8 w-8 text-orange-500 animate-pulse" />
              <span className="text-xl font-bold tracking-tight">Bajaate Raho!</span>
            </motion.div>
          )}

          {/* Brand Headline & Status Message */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, type: 'spring', stiffness: 260, damping: 22 }}
            className="mt-8 flex flex-col items-center text-center px-4"
          >
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-orange-400 via-rose-300 to-amber-300">
              Bajaate Raho!
            </h1>
            <div className="mt-2 flex items-center gap-2 font-mono text-xs font-medium text-slate-400">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-orange-500" />
              </span>
              <span>{statusText}</span>
            </div>
          </motion.div>

          {/* Kinetic Progress Bar */}
          <div className="mt-6 w-64 sm:w-80 h-1.5 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
            <motion.div
              initial={{ width: '0%' }}
              animate={{
                width: bootPhase === 'dropping' ? '30%' : bootPhase === 'spinning' ? '70%' : '100%',
              }}
              transition={{ type: 'spring', stiffness: 220, damping: 24 }}
              className="h-full bg-gradient-to-r from-orange-500 via-rose-500 to-amber-400"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
