'use client';

import React, { useState } from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { useMotionPhysics, PHYSICS_PRESETS, BOOT_ANIMATION_ARCHETYPES, PAGE_TRANSITION_ARCHETYPES } from '@/lib/hooks/useMotionPhysics';
import { ArtworkMotionMode, PageTransitionArchetype } from '@/types/audio';
import { TABS, TabId } from '@/lib/nav/tabs';
import { animIndex } from '@/lib/motion/stagger';
import { motion } from 'motion/react';
import {
  Activity,
  Zap,
  Gauge,
  Disc,
  Layers,
  Sparkles,
  Play,
  RotateCcw,
  CheckCircle2,
  Move,
  Flame,
  RefreshCw,
  Eye,
  Sliders,
} from 'lucide-react';
import { notify } from '@/lib/toast';

export function MotionSection() {
  const [{ customization }, actions] = usePlayerStore((s) => ({
    customization: s.customization,
  }));

  const physics = useMotionPhysics();
  const speed = customization.animationSpeed ?? 1.0;
  const isReduced = physics.isReducedMotion;
  const isAnimationsEnabled = customization.enableSpringPhysics !== false;
  const artworkMode: ArtworkMotionMode = customization.artworkMotionMode || 'vinyl_spin';

  // Playground interactive state
  const [bounceCount, setBounceCount] = useState(0);
  const [playgroundTab, setPlaygroundTab] = useState<'tracks' | 'lyrics' | 'queue'>('tracks');
  const [previewTab, setPreviewTab] = useState<TabId | null>(null);
  const [previewKey, setPreviewKey] = useState(0);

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
                <h3 className="text-base font-bold text-white">macOS Fluid Spring Physics</h3>
                <span className="rounded-full bg-blue-500/20 px-2.5 py-0.5 text-2xs font-black uppercase tracking-wider text-blue-400 border border-blue-500/30">
                  Global Standard (m:1.0, k:260, c:20)
                </span>
                {isReduced && (
                  <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-2xs font-bold text-rose-400 border border-rose-500/30">
                    Reduced Motion
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Standardized Apple macOS & iOS fluid spring mechanics across all views, controls, and micro-interactions.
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
              <span>{!customization.reduceMotion ? 'Animations Active' : 'Motion Reduced'}</span>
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
              Scales spring frequency and stiffness smoothly across all interactions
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

      {/* Workspace Page Transitions & Kinetic Scenery (T13a.6) */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-orange-400" />
              Workspace Page Transition Archetype
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Choose between signature per-tab media choreography or a unified global motion style.
            </p>
          </div>
          <span className="text-2xs font-mono font-bold text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded-lg border border-orange-500/20">
            {PAGE_TRANSITION_ARCHETYPES[customization.pageTransitionArchetype || 'signature']?.name || 'Signature'}
          </span>
        </div>

        {/* Archetype Selector Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {Object.values(PAGE_TRANSITION_ARCHETYPES).map((item) => {
            const isSelected = (customization.pageTransitionArchetype || 'signature') === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => actions.setCustomization({ pageTransitionArchetype: item.id })}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'border-orange-500 bg-orange-500/15 text-white shadow-md'
                    : 'border-slate-800/80 bg-slate-950/60 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-white">{item.name}</span>
                  {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-orange-400 shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                  {item.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* 3-Step Animation Intensity Multiplier (T13a.6) */}
        <div className="pt-3 border-t border-slate-800/70">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <p className="text-xs font-bold text-white">Motion Intensity Profile</p>
              <p className="text-2xs text-slate-400">Calibrates transition duration and dynamic kinetic pacing</p>
            </div>
            <div className="flex items-center gap-1.5">
              {[
                { label: 'Calm 0.75×', value: 0.75 },
                { label: 'Normal 1.0×', value: 1.0 },
                { label: 'Lively 1.25×', value: 1.25 },
              ].map((lvl) => {
                const isActive = Math.abs((customization.animationSpeed ?? 1.0) - lvl.value) < 0.08;
                return (
                  <button
                    key={lvl.value}
                    type="button"
                    onClick={() => actions.setCustomization({ animationSpeed: lvl.value })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      isActive
                        ? 'border-orange-500 bg-orange-500 text-slate-950 font-bold shadow-sm'
                        : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
                    }`}
                  >
                    {lvl.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scroll Memory Toggle (T13a.5) */}
          <div className="flex items-center justify-between p-3 rounded-xl border border-slate-800/70 bg-slate-950/60 mt-3">
            <div>
              <p className="text-xs font-bold text-white">Remember Tab Scroll Offset</p>
              <p className="text-2xs text-slate-400">
                Maintains reading position when toggling between Audio Library, Artists, and Playlists
              </p>
            </div>
            <input
              type="checkbox"
              id="pref-restore-tab-scroll"
              checked={customization.restoreTabScroll !== false}
              onChange={(e) => actions.setCustomization({ restoreTabScroll: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* 11-Tile Page Transitions Signature Preview Grid (T13c.8) */}
          <div className="pt-4 border-t border-slate-800/70 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-orange-400" />
                  Live Scene Entrance Previews (11 View Styles)
                </p>
                <p className="text-2xs text-slate-400">
                  Tap any tile to replay its unique signature choreography on a mini 4:3 stage
                </p>
              </div>
              {previewTab && (
                <button
                  type="button"
                  onClick={() => setPreviewTab(null)}
                  className="text-2xs text-slate-400 hover:text-white px-2 py-0.5 rounded-md border border-slate-800 bg-slate-900"
                >
                  Stop Preview
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {TABS.filter((t) => t.id !== 'media_inspector').map((tab) => {
                const Icon = tab.icon;
                const isPlaying = previewTab === tab.id;
                const sceneId = tab.scene || 'neutral';

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setPreviewTab(tab.id);
                      setPreviewKey((k) => k + 1);
                    }}
                    className={`relative aspect-[4/3] rounded-xl border p-2.5 flex flex-col justify-between text-left transition-all overflow-hidden cursor-pointer ${
                      isPlaying
                        ? 'border-orange-500 bg-slate-950 ring-1 ring-orange-500/50 shadow-lg'
                        : 'border-slate-800/90 bg-slate-950/70 hover:border-slate-700 hover:bg-slate-900/60'
                    }`}
                  >
                    {/* Header: Tab Icon & Name */}
                    <div className="flex items-center justify-between w-full relative z-10">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${isPlaying ? 'text-orange-400' : 'text-slate-400'}`} />
                        <span className="text-[11px] font-bold text-white truncate">{tab.label}</span>
                      </div>
                      <span className="text-3xs font-mono uppercase text-orange-400/80 px-1 rounded bg-orange-500/10 shrink-0">
                        {sceneId}
                      </span>
                    </div>

                    {/* Mini Animated Mock Stage */}
                    <div className="relative flex-1 w-full flex items-center justify-center my-1 rounded-lg overflow-hidden bg-slate-900/40 border border-slate-800/40">
                      {isPlaying ? (
                        <div
                          key={`preview-${previewKey}`}
                          data-scene={sceneId}
                          data-entering="true"
                          className="w-full h-full p-1.5 flex flex-col justify-center gap-1"
                        >
                          {/* Mini Animated Elements matching choreography */}
                          <div data-anim="hero" className="w-full h-2.5 rounded bg-orange-500/30" />
                          <div className="flex items-center gap-1 w-full">
                            <div data-anim="chip" style={animIndex(0)} className="h-2 w-1/3 rounded-full bg-slate-700" />
                            <div data-anim="chip" style={animIndex(1)} className="h-2 w-1/3 rounded-full bg-slate-700" />
                            <div data-anim="chip" style={animIndex(2)} className="h-2 w-1/3 rounded-full bg-slate-700" />
                          </div>
                          <div data-anim="card" style={animIndex(0)} className="w-full h-2.5 rounded bg-slate-800 flex items-center px-1">
                            <div data-anim="dot" className="h-1 w-1 rounded-full bg-emerald-400" />
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 text-3xs text-slate-500 font-medium">
                          <Play className="h-2.5 w-2.5 fill-current opacity-60" />
                          <span>Preview</span>
                        </div>
                      )}
                    </div>

                    <p className="text-3xs text-slate-400 truncate w-full relative z-10 font-mono">
                      {tab.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Now Playing Artwork Dynamics: Vinyl Spin vs Static Artwork */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Disc className="h-4 w-4 text-orange-400" />
            Now Playing Artwork Dynamics
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Choose between realistic audiophile turntable rotation or clean static artwork presentation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => actions.setCustomization({ artworkMotionMode: 'vinyl_spin' })}
            className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
              artworkMode === 'vinyl_spin'
                ? 'border-orange-500 bg-orange-500/15 text-white shadow-md'
                : 'border-slate-800/80 bg-slate-950/60 text-slate-400 hover:text-white'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Disc className={`h-5 w-5 ${artworkMode === 'vinyl_spin' ? 'text-orange-400' : 'text-slate-400'}`} />
                <span className="text-sm font-bold text-white">Vinyl Kinetic Spin</span>
              </div>
              {artworkMode === 'vinyl_spin' && <CheckCircle2 className="h-4 w-4 text-orange-400" />}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              33⅓ RPM turntable record rotation with groove reflection sheen, center label, and natural physical deceleration.
            </p>
          </button>

          <button
            type="button"
            onClick={() => actions.setCustomization({ artworkMotionMode: 'static' })}
            className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
              artworkMode === 'static'
                ? 'border-orange-500 bg-orange-500/15 text-white shadow-md'
                : 'border-slate-800/80 bg-slate-950/60 text-slate-400 hover:text-white'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <RotateCcw className={`h-5 w-5 ${artworkMode === 'static' ? 'text-orange-400' : 'text-slate-400'}`} />
                <span className="text-sm font-bold text-white">Static Artwork</span>
              </div>
              {artworkMode === 'static' && <CheckCircle2 className="h-4 w-4 text-orange-400" />}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pure, motionless album artwork display. Ideal for minimal distraction and lowest battery drain.
            </p>
          </button>
        </div>

        {/* Inertia toggle */}
        <div className="pt-3 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-white">Turntable Inertia Deceleration on Pause</p>
            <p className="text-2xs text-slate-400">Simulates physical turntable motor coasting to a stop rather than halting abruptly</p>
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

      {/* Official Site Bootloader Ceremony: Vinyl Needle Drop */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Disc className="h-4 w-4 text-orange-400" />
              Standardized Boot Ceremony: Vinyl Needle Drop
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Official startup ceremony featuring physical vinyl gravitational drop, tonearm swing, and acoustic ripples.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              sessionStorage.removeItem('bajaate_boot_seen');
              window.location.reload();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-950/80 text-xs font-semibold text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 text-orange-400" />
            <span>Replay Boot Sequence</span>
          </button>
        </div>

        <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70">
          <div>
            <p className="text-xs font-bold text-white">Enable Startup Splash Ceremony</p>
            <p className="text-2xs text-slate-400">Plays the Vinyl Needle Drop animation when loading the app</p>
          </div>
          <input
            type="checkbox"
            id="pref-enable-boot-anim"
            checked={customization.enableBootAnimation !== false}
            onChange={(e) => actions.setCustomization({ enableBootAnimation: e.target.checked })}
            className="cursor-pointer accent-orange-500 h-4 w-4"
          />
        </div>
      </div>

      {/* Granular Animation Scopes */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="h-4 w-4 text-orange-400" />
            High-Value Motion Controls
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Toggle specific micro-interaction mechanics to tailor your tactile experience.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Spring Micro-Interactions */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Spring Button Micro-Physics</p>
              <p className="text-2xs text-slate-400">Tactile tap scale & hover lift</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-spring-physics"
              checked={isAnimationsEnabled}
              onChange={(e) => actions.setCustomization({ enableSpringPhysics: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* Fluid Tab Indicator */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Sliding Tab Transitions</p>
              <p className="text-2xs text-slate-400">Liquid layoutId position slide</p>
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
              <p className="text-2xs text-slate-400">Staggered spring entry for tracks</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-kinetic-lists"
              checked={customization.enableKineticLists !== false}
              onChange={(e) => actions.setCustomization({ enableKineticLists: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>
        </div>
      </div>

      {/* Interactive Physics Sandbox */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              macOS Fluid Physics Sandbox
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Live testing playground for the locked macOS Fluid physics engine.
            </p>
          </div>
          <span className="text-[11px] font-mono text-orange-400 bg-orange-500/10 px-2.5 py-1 rounded-lg border border-orange-500/20">
            Effective: {physics.effectiveStiffness}k / {physics.effectiveDamping}c / {physics.effectiveMass}m
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Interactive Drag Orb */}
          <div className="p-4 rounded-xl border border-slate-800/80 bg-slate-950/70 flex flex-col items-center justify-between min-h-[170px] relative overflow-hidden">
            <div className="w-full flex justify-between items-center text-xs">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                <Move className="h-3.5 w-3.5 text-orange-400" />
                Kinetic Drag Inertia
              </span>
              <span className="text-2xs text-slate-400">Drag & Release</span>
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

            <span className="text-2xs text-slate-400">Springs back with macOS Fluid damping</span>
          </div>

          {/* Elastic Tap Button Test */}
          <div className="p-4 rounded-xl border border-slate-800/80 bg-slate-950/70 flex flex-col items-center justify-between min-h-[170px]">
            <div className="w-full flex justify-between items-center text-xs">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                Tactile Button Response
              </span>
              <span className="text-2xs text-slate-400 font-mono">Hits: {bounceCount}</span>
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

            <span className="text-2xs text-slate-400">Natural spring settle on tap</span>
          </div>

          {/* Liquid Sliding Tab Indicator */}
          <div className="p-4 rounded-xl border border-slate-800/80 bg-slate-950/70 flex flex-col items-center justify-between min-h-[170px]">
            <div className="w-full flex justify-between items-center text-xs">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-indigo-400" />
                Fluid Tab Switcher
              </span>
              <span className="text-2xs text-slate-400">layoutId Spring</span>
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

            <span className="text-2xs text-slate-400">Continuous sliding indicator momentum</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default MotionSection;
