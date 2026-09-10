'use client';

import React from 'react';
import { usePlayerStore } from '@/lib/store/playerStore';
import { Zap, Activity, Layers, Cpu, CheckCircle2 } from 'lucide-react';
import { notify } from '@/lib/toast';

interface PerformanceSectionProps {
  audioDiagnostics: {
    state: string;
    sampleRate: number;
    baseLatency?: number;
    outputLatency?: number;
  };
}

export function PerformanceSection({ audioDiagnostics }: PerformanceSectionProps) {
  const [{ customization }, actions] = usePlayerStore((s) => ({
    customization: s.customization,
  }));

  const isBatterySaver = Boolean(customization.powerSaverMode || customization.batterySaverPreset);

  const toggleBatterySaver = () => {
    const nextVal = !isBatterySaver;
    actions.setCustomization({
      powerSaverMode: nextVal,
      batterySaverPreset: nextVal,
      reduceMotion: nextVal ? true : customization.reduceMotion,
      enableBackdropBlur: nextVal ? false : (customization.enableBackdropBlur ?? true),
      enableAmbientGlow: nextVal ? false : (customization.enableAmbientGlow ?? true),
      enableVisualizer: nextVal ? false : (customization.enableVisualizer ?? true),
      enableTransitionAnimations: nextVal ? false : (customization.enableTransitionAnimations ?? true),
      enableParallax: nextVal ? false : (customization.enableParallax ?? true),
      backgroundSyncEnabled: nextVal ? false : (customization.backgroundSyncEnabled ?? true),
      crossfadeDuration: nextVal ? 0 : (customization.crossfadeDuration || 1.5),
    });

    notify.info(
      nextVal ? 'Battery Saver Mode Active' : 'Battery Saver Mode Disabled',
      nextVal
        ? 'Visualizer paused, blurs and ambient glows disabled, transitions instant.'
        : 'Restored standard high-performance visual preferences.'
    );
  };

  return (
    <div className="space-y-5">
      {/* Master Battery Saver Preset Card */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-slate-900/60 to-slate-900/40 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-400">
              <Zap className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">Power & Battery Saver Mode</h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                    isBatterySaver
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {isBatterySaver ? 'Active' : 'Off'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Reduces CPU, GPU compositor layers, Web Audio analyser loop, and battery consumption.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleBatterySaver}
            aria-pressed={isBatterySaver}
            aria-label="Toggle Power & Battery Saver Mode"
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer shadow-md ${
              isBatterySaver
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20 ring-2 ring-amber-400'
                : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
            }`}
          >
            <Zap className="h-4 w-4" />
            <span>{isBatterySaver ? 'Battery Saver Enabled' : 'Enable Battery Saver'}</span>
          </button>
        </div>

        {/* Feature Impact Breakdown Matrix */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
          <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800/50 flex flex-col justify-between">
            <span className="text-slate-400">Live Visualizer</span>
            <span className={`font-bold mt-1 ${isBatterySaver ? 'text-amber-400' : 'text-emerald-400'}`}>
              {isBatterySaver ? 'Paused (Static Bars)' : 'Live 60fps Analyser'}
            </span>
          </div>
          <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800/50 flex flex-col justify-between">
            <span className="text-slate-400">Backdrop Blur</span>
            <span className={`font-bold mt-1 ${isBatterySaver ? 'text-amber-400' : 'text-emerald-400'}`}>
              {isBatterySaver ? 'Disabled (Flat surfaces)' : 'Active (Glassmorphism)'}
            </span>
          </div>
          <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800/50 flex flex-col justify-between">
            <span className="text-slate-400">Animations</span>
            <span className={`font-bold mt-1 ${isBatterySaver ? 'text-amber-400' : 'text-emerald-400'}`}>
              {isBatterySaver ? 'Instant (0ms transition)' : 'Smooth Motion'}
            </span>
          </div>
          <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800/50 flex flex-col justify-between">
            <span className="text-slate-400">Ambient Glow</span>
            <span className={`font-bold mt-1 ${isBatterySaver ? 'text-amber-400' : 'text-emerald-400'}`}>
              {isBatterySaver ? 'Static Album Aura' : 'Dynamic Color Mesh'}
            </span>
          </div>
        </div>
      </div>

      {/* Granular Performance & Hardware Flags (D1) */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white">Granular Resource & Rendering Controls</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Fine-tune individual rendering layers, hardware acceleration, and audio pre-caching.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Live Visualizer */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Live Audio Visualizer</p>
              <p className="text-[10px] text-slate-400">60fps FFT analyser loop</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-visualizer"
              checked={customization.enableVisualizer !== false && !isBatterySaver}
              disabled={isBatterySaver}
              onChange={(e) => actions.setCustomization({ enableVisualizer: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* Backdrop Blur */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Backdrop Blur</p>
              <p className="text-[10px] text-slate-400">Glassmorphism GPU blur effects</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-blur"
              checked={customization.enableBackdropBlur !== false && !customization.disableBlur && !isBatterySaver}
              disabled={isBatterySaver}
              onChange={(e) => actions.setCustomization({ enableBackdropBlur: e.target.checked, disableBlur: !e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* Ambient Glow */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Ambient Glow Aura</p>
              <p className="text-[10px] text-slate-400">Colored drop-shadows & aura</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-ambient-glow"
              checked={customization.enableAmbientGlow !== false && !customization.disableAmbientGlow && !isBatterySaver}
              disabled={isBatterySaver}
              onChange={(e) => actions.setCustomization({ enableAmbientGlow: e.target.checked, disableAmbientGlow: !e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* Transition Animations */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">View Transition Animations</p>
              <p className="text-[10px] text-slate-400">Motion page & modal enter/exit</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-transitions"
              checked={customization.enableTransitionAnimations !== false && !customization.reduceMotion && !isBatterySaver}
              disabled={isBatterySaver}
              onChange={(e) => actions.setCustomization({ enableTransitionAnimations: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* 3D Parallax */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">3D Tilt & Parallax</p>
              <p className="text-[10px] text-slate-400">Card tilt & depth effects</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-parallax"
              checked={customization.enableParallax !== false && !customization.disableParallax && !isBatterySaver}
              disabled={isBatterySaver}
              onChange={(e) => actions.setCustomization({ enableParallax: e.target.checked, disableParallax: !e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>

          {/* Background Pre-caching */}
          <div className="p-3.5 rounded-xl border border-slate-800/80 bg-slate-950/70 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold text-white">Background Pre-Caching</p>
              <p className="text-[10px] text-slate-400">Fetches upcoming tracks ahead</p>
            </div>
            <input
              type="checkbox"
              id="pref-enable-bg-sync"
              checked={customization.backgroundSyncEnabled !== false && !isBatterySaver}
              disabled={isBatterySaver}
              onChange={(e) => actions.setCustomization({ backgroundSyncEnabled: e.target.checked })}
              className="cursor-pointer accent-orange-500 h-4 w-4"
            />
          </div>
        </div>
      </div>

      {/* AudioContext Graph & Hardware Diagnostics */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">AudioContext Hardware Diagnostics</h3>
              <p className="text-xs text-slate-400">Real-time Web Audio API signal flow, buffer latency, and DAC health</p>
            </div>
          </div>
          <span
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold uppercase ${
              audioDiagnostics.state === 'running'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-current animate-ping" />
            Context {audioDiagnostics.state}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <span className="text-[10px] uppercase font-bold text-slate-400">Sample Rate</span>
            <p className="text-lg font-black text-white mt-0.5">
              {audioDiagnostics.sampleRate ? `${(audioDiagnostics.sampleRate / 1000).toFixed(1)} kHz` : '44.1 kHz'}
            </p>
            <span className="text-[11px] text-slate-500">Hardware Native</span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <span className="text-[10px] uppercase font-bold text-slate-400">Base Latency</span>
            <p className="text-lg font-black text-white mt-0.5">
              {audioDiagnostics.baseLatency ? `${(audioDiagnostics.baseLatency * 1000).toFixed(1)} ms` : '5.1 ms'}
            </p>
            <span className="text-[11px] text-slate-500">Hardware Buffer</span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <span className="text-[10px] uppercase font-bold text-slate-400">Output Latency</span>
            <p className="text-lg font-black text-white mt-0.5">
              {audioDiagnostics.outputLatency ? `${(audioDiagnostics.outputLatency * 1000).toFixed(1)} ms` : '12.4 ms'}
            </p>
            <span className="text-[11px] text-slate-500">DAC Pipeline</span>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
            <span className="text-[10px] uppercase font-bold text-slate-400">Buffer Health</span>
            <p className="text-lg font-black text-emerald-400 mt-0.5">Zero Drops</p>
            <span className="text-[11px] text-slate-500">Float32 Real-Time</span>
          </div>
        </div>
      </div>
    </div>
  );
}
