'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Sun, Moon, Sparkles, Palette, Smartphone, Eye } from 'lucide-react';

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
                  (navigator as any).wakeLock.request('screen').catch(console.warn);
                }
              }}
              className="cursor-pointer accent-emerald-500 h-4 w-4"
            />
          </div>
          <p className="text-xs text-slate-400">
            Prevents smartphone display from dimming or turning off during visualizer playback.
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
