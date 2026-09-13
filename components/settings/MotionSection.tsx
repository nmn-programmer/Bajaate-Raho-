'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useMotionPhysics, PHYSICS_PRESETS, PAGE_TRANSITION_ARCHETYPES, BOOT_ANIMATION_ARCHETYPES } from '@/lib/hooks/useMotionPhysics';
import { MotionPhysicsPreset, ArtworkMotionMode, PageTransitionArchetype, BootAnimationArchetype, ScrollFrictionProfile } from '@/types/audio';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  Zap,
  Gauge,
  Disc,
  Layers,
  Sparkles,
  Play,
  RotateCcw,
  Sliders,
  Flame,
  CheckCircle2,
  Move,
  Radio,
  ArrowRightLeft,
  Rocket,
  RefreshCw,
  Eye,
  MoveVertical,
} from 'lucide-react';
import { notify } from '@/lib/toast';

export function MotionSection() {
  const [{ customization }, actions] = usePlayerStore((s) => ({
    customization: s.customization,
  }));

  const physics = useMotionPhysics();
  const activePreset: MotionPhysicsPreset = customization.motionPreset || 'macos_fluid';
  const speed = customization.animationSpeed ?? 1.0;
  const isReduced = physics.isReducedMotion;
  const artworkMode: ArtworkMotionMode = customization.artworkMotionMode || 'vinyl_spin';
  const pageArchetype: PageTransitionArchetype = customization.pageTransitionArchetype || 'spatial_dock';
  const pageDirection = customization.pageTransitionDirection || 'horizontal';
  const pageOvershoot = customization.pageTransitionOvershoot ?? 1.0;
  const bootArchetype: BootAnimationArchetype = customization.bootAnimationArchetype || 'vinyl_needle_drop';
  const scrollProfile: ScrollFrictionProfile = customization.scrollFrictionProfile || 'tactile_inertial';
  const scrollIntensity = customization.scrollDampingIntensity ?? 0.85;
  const isScrollDampingEnabled = customization.enableScrollDamping !== false;

  // Playground interactive state
  const [bounceCount, setBounceCount] = useState(0);
  const [playgroundTab, setPlaygroundTab] = useState<'tracks' | 'lyrics' | 'queue'>('tracks');
  const [isTestSpinning, setIsTestSpinning] = useState(true);
  const [previewSwitchView, setPreviewSwitchView] = useState<'view_a' | 'view_b' | 'view_c'>('view_a');

  const handleSelectPreset = (preset: MotionPhysicsPreset) => {
    actions.setCustomization({
      motionPreset: preset,
      enableSpringPhysics: true,
      reduceMotion: false,
    });
    const cfg = PHYSICS_PRESETS[preset];
    notify.success(`${cfg.name} Active`, `${cfg.tag}: ${cfg.description}`);
  };

  const speedOptions = [
    { label: '0.5x Slow-Mo', value: 0.5 },
    { label: '0.75x Gentle', value: 0.75 },
    { label: '1.0x Natural', value: 1.0 },
    { label: '1.25x Swift', value: 1.25 },
    { label: '1.5x Snappy', value: 1.5 },
    { label: '2.0x Warp', value: 2.0 },
  ];

  return (
    <div className="space-y-6">
      {/* Master Motion & Physics Engine Card */}
      <div className="rounded-2xl border border-orange-500/30 bg-gradient-to-br from-orange-500/10 via-slate-900/60 to-slate-900/40 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-500/20 text-orange-400 shadow-inner">
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">Kinetic Physics & Motion Engine</h3>
                <span className="rounded-full bg-orange-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-orange-400 border border-orange-500/30">
                  {PHYSICS_PRESETS[activePreset]?.name || 'Physics Active'}
                </span>
                {isReduced && (
                  <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-400 border border-rose-500/30">
                    Reduced Motion
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Precision spring mechanics, mass-damping kinetics, fluid tab indicators, and tactile micro-interactions.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                actions.setCustomization({
                  reduceMotion: !customization.reduceMotion,
                })
              }
              aria-pressed={!customization.reduceMotion}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer shadow-md ${
                !customization.reduceMotion
                  ? 'bg-orange-500 hover:bg-orange-400 text-white shadow-orange-500/25 ring-2 ring-orange-400/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
              }`}
            >
              <Zap className="h-4 w-4" />
              <span>{!customization.reduceMotion ? 'Physics Active' : 'Motion Reduced'}</span>
            </button>
          </div>
        </div>

        {/* Global Animation Rate / Speed Controller */}
        <div className="pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-orange-400" />
              <span className="text-xs font-bold text-white">Global Animation Rate & Speed Multiplier</span>
              <span className="text-xs font-mono font-bold text-orange-400 bg-orange-500/10 px-2 py-0.5 rounded-md border border-orange-500/20">
                {speed.toFixed(2)}x
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              Scales spring frequency and stiffness across all transitions
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            {speedOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => actions.setCustomization({ animationSpeed: opt.value })}
                className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer text-center ${
                  Math.abs(speed - opt.value) < 0.05
                    ? 'border-orange-500 bg-orange-500/20 text-white font-bold shadow-md shadow-orange-500/10'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Physics Presets Grid */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="h-4 w-4 text-orange-400" />
            Physics & Mass-Damping Presets
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Select an animation personality modeled after high-end desktop operating systems and fluid interfaces.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {(Object.keys(PHYSICS_PRESETS) as MotionPhysicsPreset[]).map((key) => {
            const preset = PHYSICS_PRESETS[key];
            const isSelected = activePreset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectPreset(key)}
                className={`relative flex flex-col justify-between p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-orange-500 bg-gradient-to-br from-orange-500/15 via-slate-900 to-slate-950 shadow-lg shadow-orange-500/10'
                    : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      {preset.name}
                      {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-orange-400" />}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-gradient-to-r ${preset.badgeColor} text-white shadow-xs`}>
                      {preset.tag}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                    {preset.description}
                  </p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-800/60 flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>Mass: <strong className="text-slate-200">{key === 'custom' ? (customization.springMass ?? preset.mass) : preset.mass}</strong></span>
                  <span>Stiffness: <strong className="text-slate-200">{key === 'custom' ? (customization.springStiffness ?? preset.stiffness) : preset.stiffness}</strong></span>
                  <span>Damping: <strong className="text-slate-200">{key === 'custom' ? (customization.springDamping ?? preset.damping) : preset.damping}</strong></span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom Physics Sliders (Shown when Custom is selected) */}
        {activePreset === 'custom' && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="p-4 rounded-xl border border-orange-500/30 bg-orange-500/5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <Sliders className="h-4 w-4 text-orange-400" />
                Custom Studio Parameter Sliders
              </span>
              <span className="text-[11px] text-slate-400">Adjust physical constants in real time</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Stiffness Slider */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Stiffness (k)</span>
                  <span className="font-mono text-orange-400 font-bold">{customization.springStiffness ?? 260}</span>
                </div>
                <input
                  type="range"
                  min="100"
                  max="600"
                  step="10"
                  value={customization.springStiffness ?? 260}
                  onChange={(e) => actions.setCustomization({ springStiffness: Number(e.target.value) })}
                  className="w-full accent-orange-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Soft (100)</span>
                  <span>Rigid (600)</span>
                </div>
              </div>

              {/* Damping Slider */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Damping (c)</span>
                  <span className="font-mono text-orange-400 font-bold">{customization.springDamping ?? 20}</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="45"
                  step="1"
                  value={customization.springDamping ?? 20}
                  onChange={(e) => actions.setCustomization({ springDamping: Number(e.target.value) })}
                  className="w-full accent-orange-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Bouncy (10)</span>
                  <span>Damped (45)</span>
                </div>
              </div>

              {/* Mass Slider */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Mass (m)</span>
                  <span className="font-mono text-orange-400 font-bold">{customization.springMass ?? 1.0}</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2.5"
                  step="0.1"
                  value={customization.springMass ?? 1.0}
                  onChange={(e) => actions.setCustomization({ springMass: Number(e.target.value) })}
                  className="w-full accent-orange-500 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>Light (0.5)</span>
                  <span>Heavy (2.5)</span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Interactive Physics Sandbox & Live Playground */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              Live Interactive Physics Sandbox
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Interact with drag kinetics, elastic button springs, and liquid tab switching in real time.
            </p>
          </div>
          <span className="text-[11px] font-mono text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded-lg border border-orange-500/20">
            Effective: {physics.effectiveStiffness}k / {physics.effectiveDamping}c / {physics.effectiveMass}m
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Interactive Drag Orb with Elastic Constraints */}
          <div className="p-4 rounded-xl border border-slate-800/80 bg-slate-950/70 flex flex-col items-center justify-between min-h-[170px] relative overflow-hidden">
            <div className="w-full flex justify-between items-center text-xs">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                <Move className="h-3.5 w-3.5 text-orange-400" />
                Kinetic Drag Inertia
              </span>
              <span className="text-[10px] text-slate-400">Drag & Release</span>
            </div>

            <motion.div
              drag
              dragConstraints={{ left: -60, right: 60, top: -25, bottom: 25 }}
              dragElastic={0.2}
              dragTransition={{
                bounceStiffness: physics.effectiveStiffness,
                bounceDamping: physics.effectiveDamping,
              }}
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.94 }}
              className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-orange-500 to-rose-500 shadow-lg shadow-orange-500/30 flex items-center justify-center cursor-grab active:cursor-grabbing text-white font-bold text-xs select-none"
            >
              DRAG
            </motion.div>

            <span className="text-[10px] text-slate-400">Springs back with preset damping</span>
          </div>

          {/* Elastic Tap Button Test */}
          <div className="p-4 rounded-xl border border-slate-800/80 bg-slate-950/70 flex flex-col items-center justify-between min-h-[170px]">
            <div className="w-full flex justify-between items-center text-xs">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                Tactile Button Response
              </span>
              <span className="text-[10px] text-slate-400 font-mono">Hits: {bounceCount}</span>
            </div>

            <motion.button
              type="button"
              onClick={() => setBounceCount((c) => c + 1)}
              {...physics.playButtonSpring}
              className="px-6 py-3 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 text-white font-black text-xs shadow-md shadow-orange-500/20 cursor-pointer select-none flex items-center gap-2"
            >
              <Play className="h-4 w-4 fill-white" />
              <span>Bounce Me!</span>
            </motion.button>

            <span className="text-[10px] text-slate-400">Natural mass overshoot on tap</span>
          </div>

          {/* Liquid Sliding Tab Indicator */}
          <div className="p-4 rounded-xl border border-slate-800/80 bg-slate-950/70 flex flex-col items-center justify-between min-h-[170px]">
            <div className="w-full flex justify-between items-center text-xs">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-indigo-400" />
                Fluid Tab Switcher
              </span>
              <span className="text-[10px] text-slate-400">layoutId Spring</span>
            </div>

            <div className="flex bg-slate-900 border border-slate-800 rounded-xl p-1 w-full justify-center">
              {(['tracks', 'lyrics', 'queue'] as const).map((tab) => {
                const isActive = playgroundTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setPlaygroundTab(tab)}
                    className={`relative flex-1 py-1.5 text-[11px] font-bold capitalize transition-colors cursor-pointer text-center ${
                      isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="sandbox-tab-pill"
                        transition={physics.tabIndicatorTransition}
                        className="absolute inset-0 rounded-lg bg-orange-500 shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{tab}</span>
                  </button>
                );
              })}
            </div>

            <span className="text-[10px] text-slate-400">Continuous sliding indicator momentum</span>
          </div>
        </div>
      </div>

      {/* Artwork Motion & Vinyl Physics */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Disc className="h-4 w-4 text-orange-400" />
            Now Playing Artwork Dynamics
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure how cover art behaves during audio playback across the player bar, sidebars, and full-screen view.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              id: 'vinyl_spin' as ArtworkMotionMode,
              title: 'Vinyl Kinetic Spin',
              desc: 'Natural record rotation with inertia acceleration/deceleration',
              icon: Disc,
            },
            {
              id: 'breathing_pulse' as ArtworkMotionMode,
              title: 'Breathing Pulse',
              desc: 'Rhythmic scale expansion with reactive glow aura',
              icon: Radio,
            },
            {
              id: '3d_tilt' as ArtworkMotionMode,
              title: '3D Hologram Tilt',
              desc: 'Dynamic perspective angles with specular highlights',
              icon: Layers,
            },
            {
              id: 'static' as ArtworkMotionMode,
              title: 'Static & Clean',
              desc: 'Classic fixed album presentation without motion',
              icon: RotateCcw,
            },
          ].map((mode) => {
            const Icon = mode.icon;
            const isSelected = artworkMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => actions.setCustomization({ artworkMotionMode: mode.id })}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'border-orange-500 bg-orange-500/15 text-white shadow-md'
                    : 'border-slate-800/80 bg-slate-950/60 text-slate-400 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Icon className={`h-4 w-4 ${isSelected ? 'text-orange-400' : 'text-slate-400'}`} />
                  <span className="text-xs font-bold text-white">{mode.title}</span>
                </div>
                <p className="text-[10px] text-slate-400 leading-normal">{mode.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Inertia toggle */}
        <div className="pt-3 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-white">Physical Inertia Deceleration on Pause</p>
            <p className="text-[10px] text-slate-400">Simulates turntable motor braking rather than freezing instantly</p>
          </div>
          <input
            type="checkbox"
            id="pref-enable-vinyl-inertia"
            checked={customization.enableVinylInertia !== false}
            onChange={(e) => actions.setCustomization({ enableVinylInertia: e.target.checked })}
            className="cursor-pointer accent-orange-500 h-4 w-4"
          />
        </div>
      </div>

      {/* Page Switching & Navigation Transition Physics */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-orange-400" />
              Page Switching & View Transition Physics
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              High-octane page entry, exit, and switching animations when navigating between workspace views.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono font-bold text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded-lg border border-orange-500/20">
              {PAGE_TRANSITION_ARCHETYPES[pageArchetype]?.name || 'Spatial'}
            </span>
          </div>
        </div>

        {/* Transition Archetype Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(Object.keys(PAGE_TRANSITION_ARCHETYPES) as PageTransitionArchetype[]).map((archKey) => {
            const arch = PAGE_TRANSITION_ARCHETYPES[archKey];
            const isSelected = pageArchetype === archKey;
            return (
              <button
                key={archKey}
                type="button"
                onClick={() => {
                  actions.setCustomization({
                    pageTransitionArchetype: archKey,
                    enableTransitionAnimations: true,
                  });
                  notify.success(`${arch.name} Transition Active`, arch.description);
                }}
                className={`flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-orange-500 bg-gradient-to-br from-orange-500/15 via-slate-900 to-slate-950 shadow-md shadow-orange-500/10'
                    : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      {arch.name}
                      {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-orange-400" />}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-gradient-to-r ${arch.badgeColor} text-white shadow-xs`}>
                      {arch.tag}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                    {arch.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Direction & Overshoot Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-800/70">
          {/* Direction Selector */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <span>Transition Direction Vector</span>
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'horizontal', label: 'Horizontal (X)' },
                { id: 'vertical', label: 'Vertical (Y)' },
                { id: 'spatial_z', label: 'Spatial Depth (Z)' },
              ].map((dir) => (
                <button
                  key={dir.id}
                  type="button"
                  onClick={() => actions.setCustomization({ pageTransitionDirection: dir.id as any })}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer text-center ${
                    pageDirection === dir.id
                      ? 'border-orange-500 bg-orange-500/20 text-white font-bold shadow-sm'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white hover:border-slate-700'
                  }`}
                >
                  {dir.label}
                </button>
              ))}
            </div>
          </div>

          {/* Spring Overshoot / Rebound Slider */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-bold text-white">Rebound / Overshoot Factor</span>
              <span className="font-mono text-orange-400 font-bold bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                {pageOvershoot.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min="0.2"
              max="1.5"
              step="0.05"
              value={pageOvershoot}
              onChange={(e) => actions.setCustomization({ pageTransitionOvershoot: Number(e.target.value) })}
              className="w-full accent-orange-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Stiff / No Rebound (0.2x)</span>
              <span>Balanced (1.0x)</span>
              <span>Hyper-Bounce (1.5x)</span>
            </div>
          </div>
        </div>

        {/* Live Page Switch Preview Sandbox */}
        <div className="pt-3 border-t border-slate-800/70 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5 text-orange-400" />
              Live Page Switch Previewer (Click to Test Transitions)
            </span>
            <span className="text-[10px] text-slate-400">Preview simulated view changes</span>
          </div>

          {/* Switcher Buttons */}
          <div className="flex gap-2">
            {[
              { id: 'view_a', label: 'View A: Player Deck' },
              { id: 'view_b', label: 'View B: Equalizer DSP' },
              { id: 'view_c', label: 'View C: Audio Library' },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setPreviewSwitchView(v.id as any)}
                className={`py-1.5 px-3 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                  previewSwitchView === v.id
                    ? 'border-orange-500 bg-orange-500/20 text-orange-400 font-bold'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>

          {/* Preview Viewport Canvas */}
          <div className="relative h-28 w-full rounded-xl border border-slate-800/80 bg-slate-950/90 overflow-hidden flex items-center justify-center p-4">
            <AnimatePresence mode="wait">
              <motion.div
                key={previewSwitchView}
                initial={physics.pageTransitionVariants.initial}
                animate={physics.pageTransitionVariants.animate}
                exit={physics.pageTransitionVariants.exit}
                transition={physics.pageTransitionVariants.transition}
                className="w-full h-full flex items-center justify-center rounded-lg border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-800/60 to-slate-900 px-4 text-center shadow-lg"
              >
                {previewSwitchView === 'view_a' && (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-orange-400">Now Playing Deck</p>
                    <p className="text-[10px] text-slate-400">Dynamic spectrum visualizer active at 60 FPS</p>
                  </div>
                )}
                {previewSwitchView === 'view_b' && (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-teal-400">10-Band Parametric Equalizer</p>
                    <p className="text-[10px] text-slate-400">Real-time IIR biquad filter nodes configured</p>
                  </div>
                )}
                {previewSwitchView === 'view_c' && (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-purple-400">Personal Audio Vault</p>
                    <p className="text-[10px] text-slate-400">Remote cloud drives & synced local playlists</p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Site Loading & Refresh Kinetics */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Rocket className="h-4 w-4 text-orange-400" />
              Site Bootloader & Kinetic Refresh Architecture
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Customizable startup splash sequence, vinyl needle drop, and recoil refresh dynamics.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(new CustomEvent('replay-boot-animation'));
              notify.info('Replaying Boot Experience', 'Enjoy the physics startup sequence!');
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-orange-500/40 bg-orange-500/10 text-orange-400 hover:bg-orange-500/20 text-xs font-bold transition-all cursor-pointer shadow-sm"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Replay Boot Sequence</span>
          </button>
        </div>

        {/* Bootloader Toggle & Archetype Selection */}
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70">
            <div>
              <p className="text-xs font-bold text-white">Enable Site Boot Splash Sequence</p>
              <p className="text-[10px] text-slate-400">Shows physics-powered startup ceremony on first launch</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-boot-anim"
              checked={customization.enableBootAnimation !== false}
              onChange={(e) => actions.setCustomization({ enableBootAnimation: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(Object.keys(BOOT_ANIMATION_ARCHETYPES) as BootAnimationArchetype[]).map((bootKey) => {
              const b = BOOT_ANIMATION_ARCHETYPES[bootKey];
              const isSelected = bootArchetype === bootKey;
              return (
                <button
                  key={bootKey}
                  type="button"
                  onClick={() => {
                    actions.setCustomization({ bootAnimationArchetype: bootKey });
                    notify.success(`${b.name} Selected`, b.description);
                  }}
                  className={`flex flex-col justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-orange-500 bg-gradient-to-br from-orange-500/15 via-slate-900 to-slate-950 shadow-md shadow-orange-500/10'
                      : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white flex items-center gap-1">
                        {b.name}
                        {isSelected && <CheckCircle2 className="h-3 w-3 text-orange-400" />}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 line-clamp-2">
                      {b.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Kinetic Pull-to-Refresh Toggle */}
          <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70">
            <div>
              <p className="text-xs font-bold text-white flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 text-orange-400" />
                Kinetic Refresh & Elastic Spring Recoil
              </p>
              <p className="text-[10px] text-slate-400">
                Enables pull-to-refresh button in workspace with high-damping spring rebound and storage re-synchronization.
              </p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-pull-refresh"
              checked={customization.enablePullToRefresh !== false}
              onChange={(e) => actions.setCustomization({ enablePullToRefresh: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>
        </div>
      </div>

      {/* Kinetic Trackpad & Workspace Scroll-Damping */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <MoveVertical className="h-4 w-4 text-orange-400" />
              Kinetic Trackpad & Workspace Scroll-Damping
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Introduces subtle velocity-based friction to long scroll lists on the main workspace, giving trackpad gestures a weighted, tactile glide.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono font-bold text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded-lg border border-orange-500/20">
              {scrollProfile === 'tactile_inertial' && 'Tactile Inertial'}
              {scrollProfile === 'viscous_fluid' && 'Viscous Fluid'}
              {scrollProfile === 'feather_light' && 'Feather Light'}
            </span>
          </div>
        </div>

        {/* Master Scroll Damping Toggle */}
        <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70">
          <div>
            <p className="text-xs font-bold text-white">Velocity-Damped Scroll Physics</p>
            <p className="text-[10px] text-slate-400">
              Absorbs trackpad acceleration spikes and applies physical surface friction curves
            </p>
          </div>
          <input
            type="checkbox"
            id="pref-enable-scroll-damping"
            checked={isScrollDampingEnabled}
            onChange={(e) => actions.setCustomization({ enableScrollDamping: e.target.checked })}
            className="cursor-pointer accent-orange-500 h-4 w-4"
          />
        </div>

        {/* Friction Profile Selection */}
        {isScrollDampingEnabled && (
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'tactile_inertial' as ScrollFrictionProfile,
                  title: 'Tactile Inertial',
                  tag: 'Balanced',
                  badgeColor: 'from-orange-500 to-amber-500',
                  desc: 'Physical surface friction with natural momentum and subtle boundary recoil.',
                },
                {
                  id: 'viscous_fluid' as ScrollFrictionProfile,
                  title: 'Viscous Fluid',
                  tag: 'Cushioned',
                  badgeColor: 'from-blue-500 to-cyan-500',
                  desc: 'High-drag liquid cushioning that smooths erratic finger flicks into silky glides.',
                },
                {
                  id: 'feather_light' as ScrollFrictionProfile,
                  title: 'Feather Light',
                  tag: 'Responsive',
                  badgeColor: 'from-emerald-500 to-teal-500',
                  desc: 'Low kinetic resistance with snappy 1:1 finger tracking and instant settling.',
                },
              ].map((prof) => {
                const isSelected = scrollProfile === prof.id;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => {
                      actions.setCustomization({ scrollFrictionProfile: prof.id });
                      notify.success(`${prof.title} Active`, prof.desc);
                    }}
                    className={`flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-orange-500 bg-gradient-to-br from-orange-500/15 via-slate-900 to-slate-950 shadow-md shadow-orange-500/10'
                        : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white flex items-center gap-1.5">
                          {prof.title}
                          {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-orange-400" />}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full bg-gradient-to-r ${prof.badgeColor} text-white shadow-xs`}>
                          {prof.tag}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                        {prof.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Damping Intensity Slider */}
            <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 space-y-2">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-white">Friction & Damping Intensity</span>
                <span className="font-mono text-orange-400 font-bold bg-orange-500/10 px-2 py-0.5 rounded border border-orange-500/20">
                  {scrollIntensity.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min="0.2"
                max="1.5"
                step="0.05"
                value={scrollIntensity}
                onChange={(e) => actions.setCustomization({ scrollDampingIntensity: Number(e.target.value) })}
                className="w-full accent-orange-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>Snappy / Low Friction (0.2x)</span>
                <span>Calibrated Natural (0.85x)</span>
                <span>Heavy Viscous Drag (1.5x)</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Master Component Scopes & Granular Toggles */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="h-4 w-4 text-orange-400" />
            Granular Animation Scopes
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Turn specific animation layers on or off based on your workflow preference.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Spring Micro-Interactions */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Spring Button Micro-Physics</p>
              <p className="text-[10px] text-slate-400">Tactile tap scale & hover lift</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-spring-physics"
              checked={customization.enableSpringPhysics !== false}
              onChange={(e) => actions.setCustomization({ enableSpringPhysics: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* Fluid Tab Indicator */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Sliding Pill Tab Transitions</p>
              <p className="text-[10px] text-slate-400">Liquid layoutId position slide</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-tab-indicator"
              checked={customization.enableTabSlidingIndicator !== false}
              onChange={(e) => actions.setCustomization({ enableTabSlidingIndicator: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* Kinetic Staggered Lists */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Kinetic List Cascading</p>
              <p className="text-[10px] text-slate-400">Staggered spring entry for tracks</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-kinetic-lists"
              checked={customization.enableKineticLists !== false}
              onChange={(e) => actions.setCustomization({ enableKineticLists: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* Workspace Scroll Damping */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Workspace Scroll-Damping</p>
              <p className="text-[10px] text-slate-400">Velocity friction for trackpads</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-scroll-damping-scope"
              checked={isScrollDampingEnabled}
              onChange={(e) => actions.setCustomization({ enableScrollDamping: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
export default MotionSection;
