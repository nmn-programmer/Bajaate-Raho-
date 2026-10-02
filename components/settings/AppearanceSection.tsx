'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Sun, Moon, Sparkles, Palette, Smartphone, Eye, Activity, Sliders, Check } from 'lucide-react';

export function AppearanceSection() {
  const [{ customization }, actions] = usePlayerStore((s) => ({
    customization: s.customization,
  }));

  return (
    <div className="space-y-5">
      {/* Display Color Mode Card */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sun className="h-5 w-5 text-amber-400" />
          <div>
            <h3 className="text-sm font-bold text-white">Display Color Mode</h3>
            <p className="text-xs text-slate-400">Toggle between Dark, Light, and Adaptive contrast themes</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 max-w-lg">
          <button
            type="button"
            onClick={() => actions.setCustomization({ colorMode: 'dark' })}
            aria-pressed={
              customization.colorMode === 'dark' ||
              (!customization.colorMode && customization.colorMode !== 'light' && customization.colorMode !== 'adaptive')
            }
            className={`flex items-center justify-center gap-2 rounded-xl p-3 border font-semibold text-xs transition-all cursor-pointer ${
              customization.colorMode === 'dark' ||
              (!customization.colorMode && customization.colorMode !== 'light' && customization.colorMode !== 'adaptive')
                ? 'border-orange-500 bg-orange-500/15 text-white shadow-md'
                : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
            }`}
          >
            <Moon className="h-4 w-4 text-slate-300" />
            <span>Dark</span>
          </button>
          <button
            type="button"
            onClick={() => actions.setCustomization({ colorMode: 'light' })}
            aria-pressed={customization.colorMode === 'light'}
            className={`flex items-center justify-center gap-2 rounded-xl p-3 border font-semibold text-xs transition-all cursor-pointer ${
              customization.colorMode === 'light'
                ? 'border-orange-500 bg-orange-500/15 text-orange-400 font-bold shadow-md'
                : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
            }`}
          >
            <Sun className="h-4 w-4 text-amber-400" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => actions.setCustomization({ colorMode: 'adaptive' })}
            aria-pressed={customization.colorMode === 'adaptive'}
            className={`flex items-center justify-center gap-2 rounded-xl p-3 border font-semibold text-xs transition-all cursor-pointer ${
              customization.colorMode === 'adaptive'
                ? 'border-orange-500 bg-orange-500/15 text-orange-400 font-bold shadow-md'
                : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="h-4 w-4 text-purple-400 animate-pulse" />
            <span>Adaptive</span>
          </button>
        </div>
      </div>

      {/* Accent Color Theme Presets */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Palette className="h-5 w-5 text-orange-400" />
          <div>
            <h3 className="text-sm font-bold text-white">Application Accent Theme & Atmosphere</h3>
            <p className="text-xs text-slate-400">Choose dynamic visual color palettes and aura reflections</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            {
              id: 'adaptive_atmosphere',
              name: 'Adaptive Artwork',
              primary: 'var(--track-accent-color, #f97316)',
              secondary: 'var(--track-accent-secondary, #f43f5e)',
              isDynamic: true,
            },
            { id: 'orange_flame', name: 'Bajaate Flame', primary: '#f97316', secondary: '#ef4444' },
            { id: 'cyberpunk', name: 'Neon Cyberpunk', primary: '#06b6d4', secondary: '#ec4899' },
            { id: 'oled_black', name: 'Deep OLED Black', primary: '#f43f5e', secondary: '#881337' },
            { id: 'sunset_gold', name: 'Sunset Glow', primary: '#eab308', secondary: '#f97316' },
            { id: 'emerald_night', name: 'Emerald Night', primary: '#10b981', secondary: '#06b6d4' },
          ].map((th) => {
            const isSelected = (customization.theme || 'orange_flame') === th.id;
            return (
              <button
                key={th.id}
                type="button"
                onClick={() => actions.setCustomization({ theme: th.id as any })}
                aria-pressed={isSelected}
                className={`flex flex-col items-center gap-2 rounded-2xl p-3 border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-orange-500 bg-orange-500/10 shadow-lg shadow-orange-500/20 ring-1 ring-orange-500'
                    : 'border-slate-800 bg-slate-950/80 hover:border-slate-700'
                }`}
              >
                <div className="relative flex h-8 w-12 rounded-xl overflow-hidden shadow-sm border border-white/10">
                  <div className="w-1/2 h-full" style={{ backgroundColor: th.primary }} />
                  <div className="w-1/2 h-full" style={{ backgroundColor: th.secondary }} />
                  {th.isDynamic && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-[1px]">
                      <Sparkles className="h-3 w-3 text-white animate-spin-slow" />
                    </div>
                  )}
                </div>
                <span className="text-[11px] font-bold text-slate-200 truncate max-w-full">{th.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Ambient Theme Color Transition Speed */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-orange-400" />
          <div>
            <h3 className="text-sm font-bold text-white">Ambient Theme Transition Pace</h3>
            <p className="text-xs text-slate-400">
              Control how gradually background atmosphere and accent colors morph when switching tracks
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            { id: 'instant', label: 'Instant (0s)', desc: 'Immediate snap' },
            { id: 'fast', label: 'Snappy (0.6s)', desc: 'Quick dynamic change' },
            { id: 'gentle', label: 'Gentle (1.5s)', desc: 'Smooth default blend', recommended: true },
            { id: 'slow', label: 'Deep (2.5s)', desc: 'Gradual slow dissolve' },
            { id: 'dreamy', label: 'Dreamy (4.0s)', desc: 'Cinematic slow aura' },
          ].map((sp) => {
            const isSelected = (customization.ambientTransitionSpeed || 'gentle') === sp.id;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() => actions.setCustomization({ ambientTransitionSpeed: sp.id as any })}
                className={`flex flex-col items-start gap-1 rounded-xl p-3 border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-orange-500 bg-orange-500/15 text-white shadow-md ring-1 ring-orange-500/40'
                    : 'border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className={`text-xs font-bold ${isSelected ? 'text-orange-400' : 'text-slate-200'}`}>
                    {sp.label}
                  </span>
                  {sp.recommended && (
                    <span className="text-2xs font-extrabold uppercase px-1.5 py-0.2 rounded bg-orange-500/20 text-orange-400">
                      Default
                    </span>
                  )}
                </div>
                <span className="text-2xs text-slate-400 leading-tight">{sp.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Playback Scrubber Style Card (Waveform vs Linear) */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-orange-400" />
            <div>
              <h3 className="text-sm font-bold text-white">Playback Scrubber Seekbar Style</h3>
              <p className="text-xs text-slate-400">
                Choose between high-resolution continuous waveform and classic linear seekbar for bottom audio controls
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {/* Waveform Option */}
          <button
            type="button"
            id="pref-scrubber-waveform"
            onClick={() => actions.setCustomization({ scrubberStyle: 'waveform' })}
            aria-pressed={(customization.scrubberStyle || 'waveform') === 'waveform'}
            className={`flex flex-col gap-3 rounded-2xl p-4 border text-left transition-all cursor-pointer relative ${
              (customization.scrubberStyle || 'waveform') === 'waveform'
                ? 'border-orange-500 bg-orange-500/10 shadow-lg shadow-orange-500/10 ring-1 ring-orange-500'
                : 'border-slate-800 bg-slate-950/80 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
                  <Activity className="h-4 w-4" />
                </span>
                <span className="font-bold text-xs text-white">Hi-Fi Waveform (Continuous 128-Bar)</span>
              </div>
              <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-2xs font-bold text-orange-400 border border-orange-500/30">
                Recommended
              </span>
            </div>

            {/* Visual Waveform Mini Preview with 32 dense bars */}
            <div className="h-7 w-full rounded-lg bg-slate-900/90 border border-slate-800/80 px-2.5 flex items-center justify-between gap-[2px] overflow-hidden">
              {Array.from({ length: 32 }, (_, i) => {
                const heightPercent = 20 + Math.sin(i * 0.35) * 45 + ((i % 5) * 6);
                const isPlayed = i < 15;
                return (
                  <div
                    key={`waveform-preview-bar-${i}`}
                    className={`w-[2.5px] rounded-full transition-colors ${
                      isPlayed
                        ? 'bg-gradient-to-t from-orange-500 to-rose-400'
                        : 'bg-slate-700/60'
                    }`}
                    style={{ height: `${Math.max(15, Math.min(95, heightPercent))}%` }}
                  />
                );
              })}
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Ultra-smooth continuous acoustic energy waveform with dynamic harmonic gradient, 128 high-density vertical bars, zero CPU overhead, and hover time preview.
            </p>
          </button>

          {/* Classic Linear Option */}
          <button
            type="button"
            id="pref-scrubber-linear"
            onClick={() => actions.setCustomization({ scrubberStyle: 'linear' })}
            aria-pressed={customization.scrubberStyle === 'linear'}
            className={`flex flex-col gap-3 rounded-2xl p-4 border text-left transition-all cursor-pointer relative ${
              customization.scrubberStyle === 'linear'
                ? 'border-orange-500 bg-orange-500/10 shadow-lg shadow-orange-500/10 ring-1 ring-orange-500'
                : 'border-slate-800 bg-slate-950/80 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-slate-800 text-slate-300">
                  <Sliders className="h-4 w-4" />
                </span>
                <span className="font-bold text-xs text-white">Classic Linear Seekbar</span>
              </div>
            </div>

            {/* Visual Linear Bar Mini Preview */}
            <div className="h-7 w-full rounded-lg bg-slate-900/90 border border-slate-800/80 px-3 flex items-center">
              <div className="relative h-2 w-full rounded-full bg-slate-800 overflow-visible flex items-center">
                <div className="h-full w-[45%] rounded-full bg-gradient-to-r from-orange-500 to-rose-500" />
                <div className="absolute left-[45%] -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-white shadow-md border border-orange-500/40" />
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Streamlined classic linear seek slider with gradient progress bar, responsive drag scrubbing, and subtle hover height expansion.
            </p>
          </button>
        </div>
      </div>

      {/* Tactile & Screen Interaction Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Screen Wake Lock API */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Keep Screen Awake</h3>
            </div>
            <input
              type="checkbox"
              id="pref-keep-screen-awake"
              checked={customization.keepScreenAwake}
              onChange={(e) => {
                const val = e.target.checked;
                actions.setCustomization({ keepScreenAwake: val });
                if (val && 'wakeLock' in navigator) {
                  (navigator as any).wakeLock.request('screen').catch(() => {});
                }
              }}
              className="cursor-pointer accent-emerald-500 h-4 w-4"
            />
          </div>
          <p className="text-xs text-slate-400">
            Prevents smartphone display from dimming or turning off during audio playback.
          </p>
        </div>

        {/* Tactile Haptic Feedback */}
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-pink-400" />
              <h3 className="text-sm font-bold text-white">Tactile Haptic Vibrations</h3>
            </div>
            <input
              type="checkbox"
              id="pref-haptic-feedback"
              checked={customization.hapticFeedback}
              onChange={(e) => actions.setCustomization({ hapticFeedback: e.target.checked })}
              className="cursor-pointer accent-pink-500 h-4 w-4"
            />
          </div>
          <p className="text-xs text-slate-400">
            Triggers subtle smartphone vibration pulses when tapping play, pause, or seeking.
          </p>
        </div>
      </div>
    </div>
  );
}
